package updater

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"mime/multipart"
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
		h.lookup = func() *releases { return fixture }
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

// TestComposeRealUpgrade upgrades real historical revisions to the current
// source build and verifies user data survives the migration.
func TestComposeRealUpgrade(t *testing.T) {
	if os.Getenv("HOMESCORE_COMPOSE_TEST") != "1" {
		t.Skip("requires isolated Docker fixtures from ops/test-update-compose.sh")
	}
	for _, test := range []struct {
		name   string
		image  string
		locale string // household locale seeded before the upgrade, "" keeps the default
	}{
		{"legacy 9ad38f1", "homescore-test:real-legacy", ""},
		{"pre-mail 0fde0a5", "homescore-test:real-pre-mail", "en"},
		{"stable v0.3.2", "homescore-test:real-v032", "en"},
	} {
		t.Run(test.name, func(t *testing.T) {
			ctx, cancel := context.WithTimeout(t.Context(), 5*time.Minute)
			defer cancel()
			root := testRoot(t)
			if err := os.Chown(filepath.Join(root, "inbox"), 65532, 65532); err != nil {
				t.Fatal(err)
			}
			target := candidate("v0.2.0", "4")
			d := fixtureDocker{docker{root: root, project: "homescore-updater-" + filepath.Base(root), readyTimeout: 12 * time.Second}}
			d.resolveRef = func(ref string) string {
				if ref == target.ref() {
					return "homescore-test:candidate"
				}
				return ref
			}
			d.project = strings.ToLower(d.project)
			config := fmt.Sprintf(`{"services":{"homescore":{"image":%q,"ports":[{"target":8080,"host_ip":"127.0.0.1"}],"volumes":["db:/data","backups:/backups","%s/public:/updates/public:ro","%s/inbox:/updates/inbox"]}},"volumes":{"db":{},"backups":{}}}`, test.image, root, root)
			if err := os.WriteFile(filepath.Join(root, "compose.json"), []byte(config), 0600); err != nil {
				t.Fatal(err)
			}
			t.Cleanup(func() {
				cleanup, cancel := context.WithTimeout(context.Background(), 30*time.Second)
				defer cancel()
				_, _ = d.compose(cleanup, 25*time.Second, "", "down", "--volumes")
			})
			if err := d.start(ctx, test.image); err != nil {
				t.Fatal(err)
			}
			i, err := d.inspect(ctx)
			if err != nil {
				t.Fatal(err)
			}
			// Historical revisions ship the default 0.2.0-dev identity, so the
			// commit probe reports nothing and the legacy health path applies.
			old := activeImage{Version: "0.2.0-dev", ID: i.imageID, DataVolume: i.data, DataSource: i.dataSource, BackupSource: i.backups}
			if err := d.ready(ctx, old, Candidate{}); err != nil {
				t.Fatal(err)
			}

			call := func(method, path, contentType string, body []byte, cookie, actor, bearer string) (int, []byte, *http.Response) {
				t.Helper()
				i, err := d.inspect(ctx)
				if err != nil {
					t.Fatal(err)
				}
				port, err := d.run(ctx, 5*time.Second, "", "port", i.container, "8080/tcp")
				if err != nil {
					t.Fatal(err)
				}
				r, err := http.NewRequestWithContext(ctx, method, "http://"+port+"/api"+path, bytes.NewReader(body))
				if err != nil {
					t.Fatal(err)
				}
				if contentType != "" {
					r.Header.Set("Content-Type", contentType)
				}
				r.Header.Set("Cookie", cookie)
				r.Header.Set("X-HomeScore-User", actor)
				if bearer != "" {
					r.Header.Set("Authorization", "Bearer "+bearer)
				}
				response, err := http.DefaultClient.Do(r)
				if err != nil {
					t.Fatal(err)
				}
				defer response.Body.Close()
				result, err := io.ReadAll(response.Body)
				if err != nil {
					t.Fatal(err)
				}
				return response.StatusCode, result, response
			}
			do := func(method, path, body, cookie, actor string) ([]byte, *http.Response) {
				t.Helper()
				status, result, response := call(method, path, "application/json", []byte(body), cookie, actor, "")
				if status != 200 {
					t.Fatalf("%s %s: %d %s", method, path, status, result)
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
			do("POST", "/completions", `{"name":"Fixture entry","points":7.5,"idempotency_key":"fixture"}`, cookie, user.ID)
			monday := time.Now().AddDate(0, 0, -int((time.Now().Weekday()+6)%7)).Format("2006-01-02")
			do("PUT", "/weekly-goals/"+monday, `{"target_points":32}`, cookie, user.ID)
			do("PUT", "/admin/backup-settings", `{"enabled":true,"time":"03:15","daily":14,"manual":5,"preUpdate":3,"budgetMiB":1024,"reserveMiB":1}`, cookie, user.ID)
			var token struct{ Token string }
			tokenBody, _ := do("POST", "/tokens", `{"name":"Fixture token","scopes":["read"]}`, cookie, user.ID)
			if err := json.Unmarshal(tokenBody, &token); err != nil || token.Token == "" {
				t.Fatal("missing token", err)
			}
			var form bytes.Buffer
			writer := multipart.NewWriter(&form)
			if err := writer.WriteField("name", "Admin"); err != nil {
				t.Fatal(err)
			}
			file, err := writer.CreateFormFile("avatar", "avatar.png")
			if err != nil {
				t.Fatal(err)
			}
			if _, err := file.Write([]byte{0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n'}); err != nil {
				t.Fatal(err)
			}
			if err := writer.Close(); err != nil {
				t.Fatal(err)
			}
			if status, body, _ := call("PATCH", "/profile", writer.FormDataContentType(), form.Bytes(), cookie, user.ID, ""); status != 200 {
				t.Fatalf("avatar upload: %d %s", status, body)
			}
			var session struct {
				User struct{ ID, Avatar string }
			}
			sessionBody, _ := do("GET", "/session", "", cookie, user.ID)
			if err := json.Unmarshal(sessionBody, &session); err != nil || session.User.Avatar == "" {
				t.Fatal("missing avatar version", err)
			}
			if test.locale == "" {
				do("PUT", "/household/preferences", `{"category":"cooking"}`, cookie, user.ID)
			} else {
				do("PUT", "/household/preferences", `{"category":"cooking","locale":"`+test.locale+`"}`, cookie, user.ID)
			}

			h := host{root: root, deploy: d, status: Status{Protocol: Protocol}}
			if err := h.save(); err != nil {
				t.Fatal(err)
			}
			if err := write(h.public("heartbeat.json"), 0644, false, time.Now()); err != nil {
				t.Fatal(err)
			}
			// The v0.2.0 minimum exercises prerelease-aware eligibility:
			// a 0.2.0-dev build of the same base version stays upgradable.
			fixture := fixtureReleases(t, Manifest{target, 1, Image, []string{"linux/amd64"}, 1, "sqlite-backup", "v0.2.0"}, 0)
			h.lookup = func() *releases { return fixture }
			do("POST", "/admin/updates/check", "", cookie, user.ID)
			if err := h.tick(ctx); err != nil || h.status.Available == nil || *h.status.Available != target {
				t.Fatal("check failed", err, h.status)
			}
			body, _ := json.Marshal(target)
			do("POST", "/admin/updates/install", string(body), cookie, user.ID)
			if err := h.tick(ctx); err != nil {
				t.Fatal(err)
			}
			// In the production worker a separate ticker refreshes the heartbeat during deployment.
			if err := write(h.public("heartbeat.json"), 0644, false, time.Now()); err != nil {
				t.Fatal(err)
			}
			if h.status.Operation.Phase != "succeeded" {
				t.Fatalf("%+v", h.status.Operation)
			}
			current, err := d.current(ctx)
			if err != nil || current.Version != target.Version || current.Commit != target.Commit {
				t.Fatal(current, err)
			}

			contains := func(path, want string) {
				t.Helper()
				body, _ := do("GET", path, "", cookie, user.ID)
				if !strings.Contains(string(body), want) {
					t.Fatalf("%s missing %q: %s", path, want, body)
				}
			}
			contains("/session", `"id":"`+user.ID+`"`)
			wantLocale := test.locale
			if wantLocale == "" {
				wantLocale = "pl" // the locale migration defaults legacy households to Polish
			}
			contains("/session", `"locale":"`+wantLocale+`"`)
			contains("/members", "Member")
			contains("/tasks", "Fixture task")
			contains("/completions", "Fixture entry")
			contains("/weekly-goals/"+monday, `"target_points":32`)
			contains("/admin/backups", `"time":"03:15"`)
			contains("/admin/backups", `"kind":"pre-update"`)
			// Bearer tokens survive the upgrade.
			status, body, _ := call("GET", "/tasks", "", nil, "", "", token.Token)
			if status != 200 || !strings.Contains(string(body), "Fixture task") {
				t.Fatalf("token rejected after upgrade: %d %s", status, body)
			}
			// Avatar bytes survive the upgrade.
			status, body, _ = call("GET", "/avatars/"+user.ID+"/"+session.User.Avatar, "", nil, cookie, user.ID, "")
			if status != 200 || http.DetectContentType(body) != "image/png" {
				t.Fatalf("avatar lost after upgrade: %d %s", status, body)
			}
			// Mail settings work on the migrated schema (migrations 009-011).
			do("PUT", "/settings/mail", `{"enabled":true,"host":"mail.example.test","port":587,"tls":"starttls","username":"","password":"fixture-secret","from":"home@example.test","name":"Fixture","baseUrl":"https://home.example.test"}`, cookie, user.ID)
			contains("/settings/mail", `"hasPassword":true`)
		})
	}
}
