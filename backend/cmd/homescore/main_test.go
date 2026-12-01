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
		server := httptest.NewServer(handler(db, time.UTC, false, web))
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
	request(t, owner, server.URL, "POST", "/api/members", strings.Replace(member, "second@example.com", "third@example.com", 1), 400)
	login := `{"email":"second@example.com","password":"second-password","remember":true}`
	request(t, other, server.URL, "POST", "/api/login", login, 200)
	request(t, other, server.URL, "POST", "/api/members", member, 403)

	room := idOf(t, request(t, owner, server.URL, "POST", "/api/rooms", `{"name":"Kuchnia","icon":"sparkles"}`, 200))
	task := idOf(t, request(t, owner, server.URL, "POST", "/api/tasks", `{"name":"Stół","room":"`+room+`","category":"cleaning","points":2.5,"task_type":"quick","interval_days":7}`, 200))
	checkJSON(t, request(t, other, server.URL, "GET", "/api/tasks", "", 200), `"name":"Stół"`)
	checkJSON(t, request(t, owner, server.URL, "GET", "/api/recommendations", "", 200), `"brak historii"`)
	request(t, other, server.URL, "POST", "/api/completions", `{"task":"`+task+`","user":"fake","points_snapshot":100}`, 400)
	log := request(t, other, server.URL, "POST", "/api/completions", `{"task":"`+task+`"}`, 200)
	checkJSON(t, log, `"points_snapshot":2.5`, `"is_today":true`, `"is_mine":true`)
	logID := idOf(t, log)

	request(t, owner, server.URL, "PATCH", "/api/tasks/"+task, `{"name":"Nowa nazwa","points":9}`, 200)
	checkJSON(t, request(t, owner, server.URL, "GET", "/api/completions?room="+room, "", 200),
		`"task_name_snapshot":"Stół"`, `"points_snapshot":2.5`, `"is_mine":false`)
	request(t, owner, server.URL, "DELETE", "/api/completions/"+logID, "", 404)
	request(t, owner, server.URL, "PATCH", "/api/tasks/"+task, `{"is_active":false}`, 200)
	request(t, owner, server.URL, "POST", "/api/completions", `{"task":"`+task+`"}`, 409)
	checkJSON(t, request(t, owner, server.URL, "GET", "/api/scores", "", 200), `"week":{"points":2.5,"tasksCount":1}`)

	var calendar struct{ WeekStart string }
	if err := json.Unmarshal([]byte(request(t, owner, server.URL, "GET", "/api/scores", "", 200)), &calendar); err != nil {
		t.Fatal(err)
	}
	request(t, other, server.URL, "PUT", "/api/weekly-goals/"+calendar.WeekStart, `{"target_points":20}`, 200)
	checkJSON(t, request(t, owner, server.URL, "GET", "/api/scores", "", 200), `"target":20`)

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
