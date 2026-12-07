package main

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"homescore/internal/database"
)

func TestHomeScore(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "homescore.sqlite")
	web := filepath.Join(dir, "web")
	if err := os.Mkdir(web, 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(web, "index.html"), []byte("HomeScore SPA"), 0600); err != nil {
		t.Fatal(err)
	}
	start := func(file string) (*httptest.Server, func()) {
		t.Helper()
		db, err := database.Open(t.Context(), file)
		if err != nil {
			t.Fatal(err)
		}
		server := httptest.NewServer(handler(db, time.UTC, false, web, false))
		close := func() { server.Close(); db.Close() }
		t.Cleanup(close)
		return server, close
	}

	server, stop := start(path)
	owner, other, guest := browser(t), browser(t), http.DefaultClient
	request(t, guest, server.URL, "GET", "/api/tasks", "", 401)
	request(t, guest, server.URL, "GET", "/api/missing", "", 404)
	if got := request(t, guest, server.URL, "GET", "/ustawienia/zadania", "", 200); got != "HomeScore SPA" {
		t.Fatalf("SPA fallback returned %q", got)
	}
	checkJSON(t, request(t, guest, server.URL, "GET", "/api/session", "", 200), `"needsSetup":true`)
	setup := `{"household":"Dom","email":"owner@example.com","name":"Admin","password":"owner-password"}`
	request(t, owner, server.URL, "POST", "/api/setup", setup, 200)
	request(t, guest, server.URL, "POST", "/api/setup", setup, 409)
	checkJSON(t, request(t, owner, server.URL, "GET", "/api/session", "", 200), `"role":"owner"`)

	member := `{"email":"second@example.com","name":"Domownik","password":"second-password"}`
	request(t, guest, server.URL, "POST", "/api/members", member, 401)
	request(t, owner, server.URL, "POST", "/api/members", member, 200)
	request(t, owner, server.URL, "POST", "/api/members", strings.Replace(member, "second@example.com", "third@example.com", 1), 200)
	login := `{"email":"second@example.com","password":"second-password","remember":true}`
	request(t, other, server.URL, "POST", "/api/login", login, 200)
	request(t, other, server.URL, "POST", "/api/members", member, 403)

	room := idOf(t, request(t, owner, server.URL, "POST", "/api/rooms", `{"name":"Kuchnia","icon":"sparkles"}`, 200))
	task := idOf(t, request(t, owner, server.URL, "POST", "/api/tasks", `{"name":"Stół","room":"`+room+`","category":"cleaning","points":2.5,"task_type":"quick","interval_days":7}`, 200))
	checkJSON(t, request(t, other, server.URL, "GET", "/api/tasks", "", 200), `"name":"Stół"`)
	checkJSON(t, request(t, owner, server.URL, "GET", "/api/recommendations", "", 200), `"brak historii"`)
	request(t, other, server.URL, "POST", "/api/completions", `{"task":"`+task+`","user":"fake","points_snapshot":100}`, 400)
	log := request(t, other, server.URL, "POST", "/api/completions", `{"task":"`+task+`","idempotency_key":"first"}`, 200)
	checkJSON(t, log, `"points_snapshot":2.5`, `"is_today":true`, `"is_mine":true`)
	logID := idOf(t, log)

	retry := request(t, other, server.URL, "POST", "/api/completions", `{"task":"`+task+`","idempotency_key":"first"}`, 200)
	if idOf(t, retry) != logID {
		t.Fatal("duplicate completion on retry")
	}
	for _, key := range []string{"repeat2", "repeat3"} {
		saved := request(t, other, server.URL, "POST", "/api/completions", `{"task":"`+task+`","idempotency_key":"`+key+`"}`, 200)
		if idOf(t, saved) == logID {
			t.Fatal("intentional repeat reused an id")
		}
	}
	checkJSON(t, request(t, owner, server.URL, "GET", "/api/scores", "", 200), `"tasksCount":3`)
	for _, key := range []string{"repeat2", "repeat3"} {
		saved := request(t, other, server.URL, "POST", "/api/completions", `{"task":"`+task+`","idempotency_key":"`+key+`"}`, 200)
		request(t, other, server.URL, "DELETE", "/api/completions/"+idOf(t, saved), "", 200)
		request(t, other, server.URL, "POST", "/api/completions", `{"task":"`+task+`","idempotency_key":"`+key+`"}`, 404)
	}
	once := request(t, owner, server.URL, "POST", "/api/completions", `{"name":"Upieczenie tortu","points":1.5,"category":"cooking","completed_at":"2024-12-29","week_start":"2024-12-30","idempotency_key":"tort"}`, 200)
	checkJSON(t, once, `"task":null`, `"completed_at":"2024-12-29"`, `"week_start":"2024-12-30"`)
	checkJSON(t, request(t, owner, server.URL, "GET", "/api/scores?week=2024-12-30", "", 200), `"week":{"points":1.5,"goalPoints":1.5,"withoutCooking":0,"tasksCount":1}`)
	request(t, other, server.URL, "PATCH", "/api/completions/"+idOf(t, once), `{"completed_at":"2024-12-30"}`, 404)
	checkJSON(t, request(t, owner, server.URL, "PATCH", "/api/completions/"+idOf(t, once), `{"name":"Tort","points":2.25,"completed_at":"2024-12-30"}`, 200), `"points_snapshot":2.25`)
	future := request(t, other, server.URL, "POST", "/api/completions", `{"task":"`+task+`","idempotency_key":"future","completed_at":"2099-12-31","week_start":"2024-12-30"}`, 200)
	checkJSON(t, future, `"planned":true`)
	checkJSON(t, request(t, owner, server.URL, "GET", "/api/scores?week=2024-12-30", "", 200), `"week":{"points":2.25,"goalPoints":2.25,"withoutCooking":0,"tasksCount":1}`)
	catalog := request(t, owner, server.URL, "GET", "/api/tasks", "", 200)
	if strings.Contains(catalog, "2099-12-31") {
		t.Fatal("future entry changed actual task status")
	}
	request(t, other, server.URL, "DELETE", "/api/completions/"+idOf(t, future), "", 200)
	stale, err := http.NewRequestWithContext(t.Context(), "DELETE", server.URL+"/api/completions/"+logID, nil)
	if err != nil {
		t.Fatal(err)
	}
	stale.Header.Set("X-HomeScore-User", "previous-account")
	staleResponse, err := other.Do(stale)
	if err != nil {
		t.Fatal(err)
	}
	staleResponse.Body.Close()
	if staleResponse.StatusCode != 412 {
		t.Fatalf("stale account response: %d", staleResponse.StatusCode)
	}

	request(t, owner, server.URL, "PATCH", "/api/tasks/"+task, `{"name":"Nowa nazwa","points":9,"category":"cooking","counts_toward_weekly_goal":false}`, 200)
	checkJSON(t, request(t, owner, server.URL, "GET", "/api/completions?room="+room, "", 200),
		`"task_name_snapshot":"Stół"`, `"points_snapshot":2.5`, `"kind":"cleaning"`, `"counts_toward_goal":true`, `"is_mine":false`)
	excluded := request(t, owner, server.URL, "POST", "/api/completions", `{"task":"`+task+`","idempotency_key":"excluded"}`, 200)
	checkJSON(t, excluded, `"counts_toward_goal":false`, `"kind":"cooking"`)
	checkJSON(t, request(t, owner, server.URL, "GET", "/api/scores", "", 200), `"week":{"points":11.5,"goalPoints":2.5,"withoutCooking":2.5,"tasksCount":2}`)
	request(t, owner, server.URL, "DELETE", "/api/completions/"+idOf(t, excluded), "", 200)

	request(t, owner, server.URL, "DELETE", "/api/completions/"+logID, "", 404)
	request(t, owner, server.URL, "PATCH", "/api/tasks/"+task, `{"is_active":false}`, 200)
	request(t, owner, server.URL, "POST", "/api/completions", `{"task":"`+task+`","idempotency_key":"archived"}`, 409)
	checkJSON(t, request(t, owner, server.URL, "GET", "/api/scores", "", 200), `"week":{"points":2.5,"goalPoints":2.5,"withoutCooking":2.5,"tasksCount":1}`)

	var calendar struct{ WeekStart string }
	if err := json.Unmarshal([]byte(request(t, owner, server.URL, "GET", "/api/scores", "", 200)), &calendar); err != nil {
		t.Fatal(err)
	}
	request(t, other, server.URL, "PUT", "/api/weekly-goals/"+calendar.WeekStart, `{"target_points":20000}`, 200)
	checkJSON(t, request(t, owner, server.URL, "GET", "/api/scores", "", 200), `"target":20000`)

	snapshot := filepath.Join(dir, "backup.sqlite")
	if err := database.BackupFile(t.Context(), path, snapshot); err != nil {
		t.Fatal(err)
	}
	if err := database.BackupFile(t.Context(), path, snapshot); err == nil {
		t.Fatal("backup overwrote existing snapshot")
	}
	stop()
	server, _ = start(path)
	checkJSON(t, request(t, owner, server.URL, "GET", "/api/session", "", 200), `"role":"owner"`)
	checkJSON(t, request(t, owner, server.URL, "GET", "/api/completions", "", 200), `"task_name_snapshot":"Stół"`)
	if err := database.Restore(t.Context(), path, snapshot); err == nil {
		t.Fatal("restore overwrote an existing database")
	}

	restored := filepath.Join(dir, "restored", "homescore.sqlite")
	if err := database.Restore(t.Context(), restored, snapshot); err != nil {
		t.Fatal(err)
	}
	server, _ = start(restored)
	request(t, other, server.URL, "GET", "/api/completions", "", 401)
	request(t, other, server.URL, "POST", "/api/login", login, 200)
	checkJSON(t, request(t, other, server.URL, "GET", "/api/completions", "", 200), `"task_name_snapshot":"Stół"`)
	request(t, other, server.URL, "DELETE", "/api/completions/"+logID, "", 200)
	request(t, other, server.URL, "POST", "/api/logout", "", 200)
	request(t, other, server.URL, "GET", "/api/completions", "", 401)
}

func browser(t *testing.T) *http.Client {
	t.Helper()
	jar, err := cookiejar.New(nil)
	if err != nil {
		t.Fatal(err)
	}
	return &http.Client{Jar: jar}
}

func request(t *testing.T, client *http.Client, host, method, path, body string, status int) string {
	t.Helper()
	req, err := http.NewRequestWithContext(t.Context(), method, host+path, bytes.NewBufferString(body))
	if err != nil {
		t.Fatal(err)
	}
	if body != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	if method != "GET" && path != "/api/setup" && path != "/api/login" {
		var session struct{ User struct{ ID string } }
		if err := json.Unmarshal([]byte(request(t, client, host, "GET", "/api/session", "", 200)), &session); err != nil {
			t.Fatal(err)
		}
		req.Header.Set("X-HomeScore-User", session.User.ID)
	}
	res, err := client.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	content, err := io.ReadAll(res.Body)
	if err != nil {
		t.Fatal(err)
	}
	if res.StatusCode != status {
		t.Fatalf("%s %s: got %d, want %d: %s", method, path, res.StatusCode, status, content)
	}
	return string(content)
}

func checkJSON(t *testing.T, body string, fields ...string) {
	t.Helper()
	for _, field := range fields {
		if !strings.Contains(body, field) {
			t.Fatalf("missing %s in %s", field, body)
		}
	}
}

func idOf(t *testing.T, body string) string {
	t.Helper()
	var value struct{ ID string }
	if err := json.Unmarshal([]byte(body), &value); err != nil || value.ID == "" {
		t.Fatalf("missing id in %s: %v", body, err)
	}
	return value.ID
}

func TestLoginWithTextPasswordHash(t *testing.T) {
	db, err := database.Open(t.Context(), filepath.Join(t.TempDir(), "homescore.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	server := httptest.NewServer(handler(db, time.UTC, false, "", false))
	defer server.Close()
	const credentials = `{"email":"owner@example.test","password":"fixture-password"}`
	request(t, browser(t), server.URL, "POST", "/api/setup",
		`{"household":"Fixture","name":"Owner","email":"owner@example.test","password":"fixture-password"}`, 200)
	if _, err := db.Exec("UPDATE users SET password_hash=CAST(password_hash AS TEXT) WHERE role='owner'"); err != nil {
		t.Fatal(err)
	}
	client := browser(t)
	request(t, client, server.URL, "POST", "/api/login", credentials, 200)
	checkJSON(t, request(t, client, server.URL, "GET", "/api/session", "", 200), `"role":"owner"`)
}
