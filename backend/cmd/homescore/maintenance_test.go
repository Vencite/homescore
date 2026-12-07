package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"homescore/internal/database"
	"homescore/internal/maintenance"
)

func TestManagedBackupHTTPAndRestore(t *testing.T) {
	root := t.TempDir()
	start := func(name string) (*httptest.Server, *maintenance.Service) {
		dir := filepath.Join(root, name)
		if err := os.MkdirAll(dir, 0700); err != nil {
			t.Fatal(err)
		}
		s := &maintenance.Service{Database: filepath.Join(dir, "homescore.sqlite"), Directory: dir + "-backups", Location: time.UTC, Version: version}
		db, err := database.Open(t.Context(), s.Database)
		if err != nil {
			t.Fatal(err)
		}
		s.DB = db
		server := httptest.NewServer(handler(db, time.UTC, false, "", false, s))
		t.Cleanup(func() { server.Close(); db.Close() })
		return server, s
	}
	server, source := start("data")
	owner, other := browser(t), browser(t)
	admin := func(method, path, body string, status int) string {
		return request(t, owner, server.URL, method, path, body, status)
	}
	ownerID := idOf(t, admin("POST", "/api/setup", `{"household":"Dom","email":"a@example.test","name":"Admin","password":"owner-password"}`, 200))
	admin("POST", "/api/members", `{"email":"b@example.test","name":"Domownik","password":"member-password"}`, 200)
	request(t, other, server.URL, "POST", "/api/login", `{"email":"b@example.test","password":"member-password"}`, 200)
	admin("PUT", "/api/household/preferences", `{"category":"cooking"}`, 200)
	task := idOf(t, admin("POST", "/api/tasks", `{"name":"Katalog","category":"other","points":2}`, 200))
	admin("POST", "/api/completions", `{"task":"`+task+`","idempotency_key":"one"}`, 200)
	var token struct{ Token string }
	if err := json.Unmarshal([]byte(admin("POST", "/api/tokens", `{"name":"Hermes","scopes":["completions:write","catalog:write","goals:write"]}`, 200)), &token); err != nil || token.Token == "" {
		t.Fatal("token issuance failed")
	}
	admin("PUT", "/api/admin/backup-settings", `{"enabled":false,"time":"03:00","daily":14,"manual":5,"preUpdate":3,"budgetMiB":1024,"reserveMiB":1}`, 200)
	backup := idOf(t, admin("POST", "/api/admin/backups", "", 200))
	checkJSON(t, admin("GET", "/api/admin/backups", "", 200), backup, `"verification":"ok"`, `"enabled":false`)
	zipPath := "/api/admin/backups/" + backup + "/zip"
	for _, endpoint := range []string{zipPath, "/api/admin/backups", "/api/admin/diagnostics", "/api/admin/diagnostics/download"} {
		request(t, other, server.URL, "GET", endpoint, "", 403)
		request(t, http.DefaultClient, server.URL, "GET", endpoint, "", 401)
	}
	request(t, other, server.URL, "PUT", "/api/admin/backup-settings", "{}", 403)
	request(t, other, server.URL, "POST", "/api/admin/backups", "", 403)
	for _, endpoint := range []string{zipPath, "/api/admin/diagnostics/download", "/api/admin/backup-settings", "/api/admin/backups"} {
		method := "GET"
		if strings.HasSuffix(endpoint, "settings") {
			method = "PUT"
		}
		if endpoint == "/api/admin/backups" {
			method = "POST"
		}
		req, err := http.NewRequest(method, server.URL+endpoint, nil)
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("Authorization", "Bearer "+token.Token)
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		if res.StatusCode != 403 {
			t.Fatalf("owner token: %s returned %d", endpoint, res.StatusCode)
		}
	}
	for _, test := range []struct {
		method, path, body, origin, actor, media, code string
		status                                         int
	}{
		{"POST", "/api/admin/backups", "", "https://other.invalid", ownerID, "", "forbidden", 403},
		{"PUT", "/api/admin/backup-settings", "{}", "https://other.invalid", ownerID, "application/json", "forbidden", 403},
		{"POST", "/api/admin/backups", "", "", "previous-user", "", "session_changed", 412},
		{"PUT", "/api/admin/backup-settings", "{}", "", "", "application/json", "session_changed", 412},
		{"PUT", "/api/admin/backup-settings", "{}", "", ownerID, "text/plain", "unsupported_media_type", 415},
		{"PUT", "/api/admin/backup-settings", "{", "", ownerID, "application/json", "invalid_request", 400},
		{"PUT", "/api/admin/backup-settings", "{}", "", ownerID, "application/json", "invalid_request", 400},
		{"PUT", "/api/admin/backup-settings", `{"time":"03:00","daily":14,"manual":5,"preUpdate":3,"budgetMiB":1024,"reserveMiB":64}`, "", ownerID, "application/json", "invalid_request", 400},
		{"POST", "/api/admin/backups", "{}", "", ownerID, "application/json", "invalid_request", 400},
		{"GET", "/api/admin/backups/%2e%2e%2fother/zip", "", "", "", "", "not_found", 404},
	} {
		req, err := http.NewRequest(test.method, server.URL+test.path, strings.NewReader(test.body))
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("Origin", test.origin)
		req.Header.Set("X-HomeScore-User", test.actor)
		req.Header.Set("Content-Type", test.media)
		response, err := owner.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		var payload struct{ Code, Message string }
		err = json.NewDecoder(response.Body).Decode(&payload)
		response.Body.Close()
		if err != nil || response.StatusCode != test.status || payload.Code != test.code || payload.Message == "" ||
			response.Header.Get("Cache-Control") != "no-store" {
			t.Fatalf("%s %s: got %s %+v, want %d %s (decode: %v)", test.method, test.path, response.Status, payload, test.status, test.code, err)
		}
	}

	res, err := owner.Get(server.URL + zipPath)
	if err != nil {
		t.Fatal(err)
	}
	data, err := io.ReadAll(res.Body)
	res.Body.Close()
	if err != nil || res.StatusCode != 200 || res.Header.Get("Content-Type") != "application/zip" ||
		res.Header.Get("Cache-Control") != "no-store" || !strings.Contains(res.Header.Get("Content-Disposition"), "homescore-backup-") {
		t.Fatalf("bad ZIP response: %s %v", res.Status, err)
	}
	archive := filepath.Join(root, "download.zip")
	if err := os.WriteFile(archive, data, 0600); err != nil {
		t.Fatal(err)
	}
	originalStatus, err := source.Status()
	if err != nil || len(originalStatus.Backups) != 1 {
		t.Fatalf("download created an extra backup: %v", err)
	}
	if err := source.Restore(t.Context(), archive); err == nil {
		t.Fatal("restore accepted the source database directory")
	}
	log, err := owner.Get(server.URL + "/api/admin/diagnostics/download")
	if err != nil {
		t.Fatal(err)
	}
	logData, err := io.ReadAll(log.Body)
	log.Body.Close()
	if err != nil || log.StatusCode != 200 || log.Header.Get("Content-Type") != "application/json" || log.Header.Get("Cache-Control") != "no-store" ||
		log.Header.Get("Content-Disposition") != `attachment; filename="homescore-diagnostyka.json"` {
		t.Fatalf("bad diagnostic export: %s %v", log.Status, err)
	}
	checkJSON(t, string(logData), "backup", "restore")
	for _, secret := range []string{"owner-password", "a@example.test", token.Token, source.Database} {
		if strings.Contains(string(logData), secret) {
			t.Fatal("diagnostics include private data")
		}
	}
	target := &maintenance.Service{Database: filepath.Join(root, "restored", "homescore.sqlite")}
	if err := target.Restore(t.Context(), archive); err != nil {
		t.Fatal(err)
	}
	targetServer, restored := start("restored")
	for _, table := range []string{"sessions", "api_tokens"} {
		var n int
		if err := restored.DB.QueryRow("SELECT count(*) FROM " + table).Scan(&n); err != nil || n != 0 {
			t.Fatalf("%s was not invalidated", table)
		}
	}
	request(t, owner, targetServer.URL, "GET", "/api/tasks", "", 401)
	request(t, owner, targetServer.URL, "POST", "/api/login", `{"email":"a@example.test","password":"owner-password"}`, 200)
	checkJSON(t, request(t, owner, targetServer.URL, "GET", "/api/tasks", "", 200), task, "Katalog")
	checkJSON(t, request(t, owner, targetServer.URL, "GET", "/api/completions", "", 200), `"points_snapshot":2`)
	checkJSON(t, request(t, owner, targetServer.URL, "GET", "/api/scores", "", 200), `"points":2`, `"excludedCategory":"cooking"`)
	checkJSON(t, request(t, owner, targetServer.URL, "GET", "/api/members", "", 200), "Domownik")
	var migrations int
	if err := restored.DB.QueryRow("SELECT count(*) FROM schema_migrations").Scan(&migrations); err != nil || migrations < 8 {
		t.Fatalf("migrations missing after restore: %d, %v", migrations, err)
	}

}
