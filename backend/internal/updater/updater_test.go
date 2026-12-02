package updater

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"
)

func testRoot(t *testing.T) string {
	t.Helper()
	root := t.TempDir()
	for _, name := range []string{"public", "inbox"} {
		if err := os.Mkdir(filepath.Join(root, name), 0755); err != nil {
			t.Fatal(err)
		}
	}
	return root
}

func candidate(version, hex string) Candidate {
	return Candidate{version, strings.Repeat(hex, 40), "sha256:" + strings.Repeat(hex, 64)}
}

func TestReleaseContract(t *testing.T) {
	newer := candidate("v1.10.0", "a")
	for _, tc := range []struct {
		name     string
		current  string
		status   int
		platform string
		edit     func(*Manifest)
		want     string
	}{
		{name: "highest SemVer", current: "v1.2.0", want: newer.Version},
		{name: "older and equal", current: "v1.10.0"},
		{name: "anonymous access denied", status: 401, want: "publicznego dostępu"},
		{name: "rate limited", status: 429, want: "ograniczył"},
		{name: "host mismatch", platform: "linux/arm64", want: "platformy"},
		{name: "wrong digest", edit: func(m *Manifest) { m.Digest = "latest" }, want: "nieprawidłowy"},
		{name: "wrong repository", edit: func(m *Manifest) { m.Image = "other.invalid/image" }, want: "nieprawidłowy"},
		{name: "tag mismatch", edit: func(m *Manifest) { m.Commit = strings.Repeat("b", 40) }, want: "tagowi"},
		{name: "new updater required", edit: func(m *Manifest) { m.MinUpdater = 2 }, want: "nowszego updatera"},
		{name: "missing intermediate version", edit: func(m *Manifest) { m.MinAppVersion = "v1.9.0" }, want: "najpierw zainstaluj"},
		{name: "dev build of the minimum", current: "v1.10.0-dev", edit: func(m *Manifest) { m.MinAppVersion = "v1.10.0" }, want: newer.Version},
	} {
		t.Run(tc.name, func(t *testing.T) {
			manifest := Manifest{newer, 1, Image, []string{"linux/amd64"}, 1, "sqlite-backup", "v1.0.0"}
			if tc.edit != nil {
				tc.edit(&manifest)
			}
			g := fixtureReleases(t, manifest, tc.status)
			got, err := g.latest(t.Context(), choose(tc.current, "v1.2.0"), choose(tc.platform, "linux/amd64"))
			switch {
			case tc.want == "":
				if got != nil || err != nil {
					t.Fatalf("expected no candidate: %v %v", got, err)
				}
			case tc.want == newer.Version:
				if got == nil || *got != newer || err != nil {
					t.Fatalf("unexpected result: %v %v", got, err)
				}
			default:
				if got != nil || err == nil || !strings.Contains(err.Error(), tc.want) {
					t.Fatalf("unexpected result: %v %v", got, err)
				}
			}
			if tc.status == 429 && g.retryAfter < 15*time.Minute {
				t.Fatal("missing bounded backoff")
			}
		})
	}
	g := &releases{base: "http://127.0.0.1:1", client: &http.Client{Timeout: time.Second}}
	if _, err := g.latest(t.Context(), "v1.0.0", "linux/amd64"); err == nil || strings.Contains(err.Error(), g.base) {
		t.Fatal("connection error is missing or leaked request info", err)
	}
}

func choose(a, b string) string {
	if a != "" {
		return a
	}
	return b
}

func fixtureReleases(t *testing.T, m Manifest, status int) *releases {
	t.Helper()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "" {
			t.Error("public request sent credentials")
		}
		switch path := strings.TrimPrefix(r.URL.Path, "/repos/"+Repository); path {
		case "/releases":
			if status != 0 {
				w.WriteHeader(status)
				return
			}
			fmt.Fprintf(w, `[
				{"tag_name":"v9.0.0","draft":true},
				{"tag_name":"v8.0.0","prerelease":true},
				{"tag_name":"v0.0.1","assets":[{"name":"homescore-release.json","id":9}]},
				{"tag_name":%q,"assets":[{"name":"homescore-release.json","id":10}]}
			]`, m.Version)
		case "/releases/assets/10":
			if r.Header.Get("Accept") != "application/octet-stream" {
				t.Error("incorrect manifest accept")
			}
			_ = json.NewEncoder(w).Encode(m)
		case "/git/ref/tags/" + m.Version:
			fmt.Fprintf(w, `{"object":{"type":"commit","sha":%q}}`, strings.Repeat(strings.TrimPrefix(m.Digest, "sha256:")[:1], 40))
		default:
			t.Errorf("unexpected GitHub request %s", path)
			w.WriteHeader(404)
		}
	}))
	t.Cleanup(server.Close)
	return &releases{base: server.URL, client: server.Client()}
}

type fakeDeployment struct {
	actions   []string
	fail      string
	interrupt string
	cancel    context.CancelFunc
}

func (d *fakeDeployment) step(ctx context.Context, v string) error {
	d.actions = append(d.actions, v)
	if d.interrupt == v {
		d.cancel()
	}
	if d.fail == v {
		return errors.New("fixture " + v)
	}
	return ctx.Err()
}
func (d *fakeDeployment) current(ctx context.Context) (activeImage, error) {
	return activeImage{Version: "v1.2.0"}, d.step(ctx, "current")
}
func (d *fakeDeployment) pull(ctx context.Context, _ Candidate) error  { return d.step(ctx, "pull") }
func (d *fakeDeployment) space(ctx context.Context, _ Candidate) error { return d.step(ctx, "space") }
func (d *fakeDeployment) pin(_ activeImage) error                      { return d.step(context.Background(), "pin") }
func (d *fakeDeployment) quiesce(ctx context.Context, _ activeImage, fn func() error) error {
	if err := d.step(ctx, "lock"); err != nil {
		return err
	}
	return fn()
}
func (d *fakeDeployment) stop(ctx context.Context) error { return d.step(ctx, "stop") }
func (d *fakeDeployment) start(ctx context.Context, ref string) error {
	return d.step(ctx, "start "+ref)
}
func (d *fakeDeployment) ready(ctx context.Context, _ activeImage, c Candidate) error {
	return d.step(ctx, "ready "+c.Version)
}
func (d *fakeDeployment) tool(ctx context.Context, _ string, args ...string) (string, error) {
	return strings.Repeat("b", 24), d.step(ctx, strings.Join(args, " "))
}

func TestTransactionRecovery(t *testing.T) {
	old := activeImage{Ref: "old", Version: "v1.2.0"}
	next := candidate("v1.10.0", "a")
	for _, tc := range []struct {
		name, fail, interrupt, phase string
		wantRestore                  bool
	}{
		{name: "commit", phase: "succeeded"},
		{name: "no space", fail: "space", phase: "failed"},
		{name: "shared lock busy", fail: "lock", phase: "failed"},
		{name: "backup failure", fail: "maintenance backup pre-update", phase: "rolled-back"},
		{name: "health failure", fail: "ready " + next.Version, phase: "rolled-back", wantRestore: true},
		{name: "interrupted before migration", interrupt: "stop", phase: "rolled-back"},
		{name: "interrupted after migration", interrupt: "ready " + next.Version, phase: "rolled-back", wantRestore: true},
		{name: "interrupted after commit", interrupt: "maintenance unpin " + strings.Repeat("b", 24), phase: "succeeded"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			root := testRoot(t)
			ctx, cancel := context.WithCancel(t.Context())
			defer cancel()
			d := &fakeDeployment{fail: tc.fail, interrupt: tc.interrupt, cancel: cancel}
			h := host{root: root, deploy: d, status: Status{Auto: true, Protocol: Protocol}}
			err := h.install(ctx, strings.Repeat("a", 24), old, next)
			if tc.interrupt != "" {
				if !gated(root) && tc.name != "interrupted after commit" {
					t.Fatal("write gate disappeared before recovery")
				}
				d.interrupt = ""
				h = host{root: root, deploy: d, status: Status{Protocol: Protocol}}
				if err := h.tick(t.Context()); err != nil {
					t.Fatal(err)
				}
			} else if err != nil {
				t.Fatal(err)
			}
			if gated(root) || h.status.Operation.Phase != tc.phase {
				t.Fatalf("wrong state: %+v, actions %v", h.status.Operation, d.actions)
			}
			restored := strings.Contains(strings.Join(d.actions, "\n"), "maintenance rollback ")
			if restored != tc.wantRestore {
				t.Fatal(d.actions)
			}
			if tc.fail == "space" && strings.Contains(strings.Join(d.actions, " "), "stop") {
				t.Fatal("stopped the service before disk preflight")
			}
		})
	}
}

func TestQueueDoesNotFollowLinks(t *testing.T) {
	root := testRoot(t)
	inbox := filepath.Join(root, "inbox", "request.json")
	path := filepath.Join(root, "untouched")
	want := []byte(`{"id":"` + strings.Repeat("a", 24) + `","action":"check"}`)
	if err := os.WriteFile(path, want, 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(path, inbox); err != nil {
		t.Fatal(err)
	}
	d := &fakeDeployment{}
	h := host{root: root, deploy: d}
	if err := h.tick(t.Context()); err != nil {
		t.Fatal(err)
	}
	got, err := os.ReadFile(path)
	if err != nil || !reflect.DeepEqual(got, want) || len(d.actions) != 0 {
		t.Fatal("queue affected another file or invoked deployment", d.actions, err)
	}
}
