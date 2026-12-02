package updater

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

type fixtureDocker struct{ docker }

func (d fixtureDocker) pull(ctx context.Context, c Candidate) error {
	_, err := d.run(ctx, 10*time.Second, "", "image", "inspect", d.image(c.ref()))
	return err
}

func TestComposeUpdateCycle(t *testing.T) {
	if os.Getenv("HOMESCORE_COMPOSE_TEST") != "1" {
		t.Skip("requires isolated Docker fixtures from ops/test-update-compose.sh")
	}
	ctx, cancel := context.WithTimeout(t.Context(), 5*time.Minute)
	defer cancel()
	root := testRoot(t)
	if err := os.Chown(filepath.Join(root, "inbox"), 65532, 65532); err != nil {
		t.Fatal(err)
	}
	good := candidate("v9.0.2", "2")
	bad := candidate("v9.0.3", "3")
	d := fixtureDocker{docker{root: root, project: "homescore-updater-" + filepath.Base(root), readyTimeout: 12 * time.Second}}
	d.resolveRef = func(ref string) string {
		switch ref {
		case good.ref():
			return "homescore-test:good"
		case bad.ref():
			return "homescore-test:bad"
		default:
			return ref
		}
	}
	d.project = strings.ToLower(d.project)
	config := fmt.Sprintf(`{"services":{"homescore":{"image":"homescore-test:old","ports":[{"target":8080,"host_ip":"127.0.0.1"}],"volumes":["db:/data","backups:/backups","%s/public:/updates/public:ro","%s/inbox:/updates/inbox"]}},"volumes":{"db":{},"backups":{}}}`, root, root)
	if err := os.WriteFile(filepath.Join(root, "compose.json"), []byte(config), 0600); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		cleanup, cancel := context.WithTimeout(context.Background(), 30*time.Second)
		defer cancel()
		_, _ = d.compose(cleanup, 25*time.Second, "", "down", "--volumes")
	})
	if err := d.start(ctx, "homescore-test:old"); err != nil {
		t.Fatal(err)
	}
	i, err := d.inspect(ctx)
	if err != nil {
		t.Fatal(err)
	}
	old := activeImage{Version: "v9.0.1", Commit: strings.Repeat("1", 40), ID: i.imageID, DataVolume: i.data, DataSource: i.dataSource, BackupSource: i.backups}
	if err := d.ready(ctx, old, Candidate{}); err != nil {
		t.Fatal(err)
	}

	do := func(method, path, body, cookie, actor string) ([]byte, *http.Response) {
		t.Helper()
		i, err := d.inspect(ctx)
		if err != nil {
			t.Fatal(err)
		}
		port, err := d.run(ctx, 5*time.Second, "", "port", i.container, "8080/tcp")
		if err != nil {
			t.Fatal(err)
		}
		r, err := http.NewRequestWithContext(ctx, method, "http://"+port+"/api"+path, strings.NewReader(body))
		if err != nil {
			t.Fatal(err)
		}
		r.Header.Set("Content-Type", "application/json")
		r.Header.Set("Cookie", cookie)
		r.Header.Set("X-HomeScore-User", actor)
		response, err := http.DefaultClient.Do(r)
		if err != nil {
			t.Fatal(err)
		}
		defer response.Body.Close()
		var result json.RawMessage
		if err := json.NewDecoder(response.Body).Decode(&result); err != nil || response.StatusCode != 200 {
			t.Fatalf("%s %s: %d %v %s", method, path, response.StatusCode, err, result)
		}
		return result, response
	}
	setup, res := do("POST", "/setup", `{"household":"Fixture","name":"Admin","email":"a@example.test","password":"fixture-password"}`, "", "")
	cookie := res.Cookies()[0].Name + "=" + res.Cookies()[0].Value
	var user struct{ ID string }
	if err := json.Unmarshal(setup, &user); err != nil || user.ID == "" {
		t.Fatal("missing user", err)
	}
	do("POST", "/members", `{"name":"Member","email":"member@example.test","password":"fixture-member-password"}`, cookie, user.ID)
	do("POST", "/tasks", `{"name":"Fixture task","category":"other","points":5}`, cookie, user.ID)
	do("POST", "/completions", `{"name":"Fixture entry","points":5,"idempotency_key":"fixture"}`, cookie, user.ID)
	do("PUT", "/household/preferences", `{"category":"cooking"}`, cookie, user.ID)
	original := map[string]string{}
	for _, path := range []string{"/session", "/members", "/tasks", "/completions", "/scores"} {
		b, _ := do("GET", path, "", cookie, user.ID)
		original[path] = string(b)
	}
	h := host{root: root, deploy: d, status: Status{Auto: true, Protocol: Protocol}}
	if err := h.save(); err != nil {
		t.Fatal(err)
	}
	if err := write(h.public("heartbeat.json"), 0644, false, time.Now()); err != nil {
		t.Fatal(err)
	}
	update := func(target Candidate) {
		t.Helper()
		fixture := fixtureReleases(t, Manifest{target, 1, Image, []string{"linux/amd64"}, 1, "sqlite-backup", "v9.0.1"}, 0)
		h.lookup = func(string) (*releases, error) { return fixture, nil }
		do("POST", "/admin/updates/check", "", cookie, user.ID)
		if err := h.tick(ctx); err != nil || h.status.Available == nil || *h.status.Available != target {
			t.Fatal("check failed", err, h.status)
		}
		current, err := d.current(ctx)
		if err != nil || compare(current.Version, target.Version) >= 0 {
			t.Fatal("manual check installed the update", current, err)
		}
		body, _ := json.Marshal(target)
		request, _ := do("POST", "/admin/updates/install", string(body), cookie, user.ID)
		duplicate, _ := do("POST", "/admin/updates/install", string(body), cookie, user.ID)
		if string(request) != string(duplicate) {
			t.Fatal("install did not deduplicate queued requests")
		}
		if err := h.tick(ctx); err != nil {
			t.Fatal(err)
		}
		// In the production worker a separate ticker refreshes the heartbeat during deployment.
		if err := write(h.public("heartbeat.json"), 0644, false, time.Now()); err != nil {
			t.Fatal(err)
		}
	}
	do("PUT", "/admin/updates/settings", `{"enabled":false}`, cookie, user.ID)
	if err := h.tick(ctx); err != nil || h.status.Auto {
		t.Fatal("auto install was not disabled", err)
	}
	update(good)
	if h.status.Operation.Phase != "succeeded" {
		t.Fatalf("%+v", h.status.Operation)
	}
	current, err := d.current(ctx)
	if err != nil || current.Version != good.Version {
		t.Fatal(current, err)
	}
	update(bad)
	if h.status.Operation.Phase != "rolled-back" || h.blocked != bad.Digest {
		t.Fatalf("%+v", h.status.Operation)
	}
	current, err = d.current(ctx)
	if err != nil || current.Version != good.Version || current.DataVolume != old.DataVolume || current.BackupSource != old.BackupSource {
		t.Fatal(current, err)
	}
	for path, want := range original {
		body, _ := do("GET", path, "", cookie, user.ID)
		if string(body) != want {
			t.Fatalf("state changed after rollback at %s: %s vs %s", path, body, want)
		}
	}
	body, _ := do("GET", "/admin/backups", "", cookie, user.ID)
	if !strings.Contains(string(body), `"kind":"pre-update"`) {
		t.Fatal("missing pre-update backup")
	}
}
