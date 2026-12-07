package main

import (
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"homescore/internal/database"
)

func TestLanguagePreferences(t *testing.T) {
	db, err := database.Open(t.Context(), filepath.Join(t.TempDir(), "home.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	server := httptest.NewServer(handler(db, time.UTC, false, "", false))
	defer server.Close()
	guest, member, owner := browser(t), browser(t), browser(t)
	setup := `{"household":"Home","email":"a@example.test","name":"Ada","password":"owner-password","locale":"LANG"}`
	checkJSON(t, request(t, guest, server.URL, "POST", "/api/setup", strings.Replace(setup, "LANG", "fr", 1), 400), `"reason":"invalid_locale"`)
	checkJSON(t, request(t, guest, server.URL, "GET", "/api/session", "", 200), `"needsSetup":true`)
	admin := func(method, path, body string, status int) string {
		return request(t, owner, server.URL, method, path, body, status)
	}
	other := func(method, path, body string, status int) string {
		return request(t, member, server.URL, method, path, body, status)
	}
	admin("POST", "/api/setup", strings.Replace(setup, "LANG", "en", 1), 200)
	checkJSON(t, admin("GET", "/api/session", "", 200), `"household":{"id":"home","locale":"en","name":"Home"}`)
	checkJSON(t, admin("GET", "/api/categories/other", "", 200), `"id":"other"`, `"name":"Other"`, `"system_name":true`)
	if session := request(t, guest, server.URL, "GET", "/api/session", "", 200); strings.Contains(session, "locale") {
		t.Fatalf("anonymous session returned language: %s", session)
	}
	admin("POST", "/api/members", `{"email":"b@example.test","name":"Ola","password":"member-password"}`, 200)
	login := `{"email":"b@example.test","password":"member-password"}`
	other("POST", "/api/login", login, 200)
	other("PUT", "/api/household/preferences", `{"locale":"pl"}`, 403)
	request(t, guest, server.URL, "PUT", "/api/profile/locale", `{"locale":"pl"}`, 401)
	other("PUT", "/api/profile/locale", `{"locale":"fr"}`, 400)
	admin("POST", "/api/tasks", `{"name":"Sample task","category":"other","points":2.5,"estimated_minutes":5}`, 200)
	scores := other("GET", "/api/scores", "", 200)
	ranking := other("GET", "/api/recommendations?minutes=5", "", 200)

	other("PUT", "/api/profile/locale", `{"locale":"en"}`, 200)
	admin("PUT", "/api/household/preferences", `{"category":"missing","locale":"pl"}`, 400)
	admin("PUT", "/api/household/preferences", `{"category":"","locale":null}`, 400)
	checkJSON(t, other("GET", "/api/session", "", 200), `"household":{"id":"home","locale":"en","name":"Home"}`)
	admin("PUT", "/api/household/preferences", `{"locale":"pl"}`, 200)
	if changed := other("GET", "/api/scores", "", 200); changed != scores {
		t.Fatal("locale changed scores or calendar fields")
	}
	if changed := other("GET", "/api/recommendations?minutes=5", "", 200); changed != ranking {
		t.Fatal("locale changed recommendation ranking")
	}

	other("POST", "/api/logout", "", 200)
	other("POST", "/api/login", login, 200)
	checkJSON(t, other("GET", "/api/session", "", 200), `"household":{"id":"home","locale":"pl","name":"Home"}`, `"role":"member","locale":"en"`)
	checkJSON(t, admin("PATCH", "/api/categories/other", `{"icon":"leaf"}`, 200), `"system_name":true`)
	admin("POST", "/api/completions", `{"name":"Mixed-language task","points":2,"idempotency_key":"old-name"}`, 200)
	checkJSON(t, admin("PATCH", "/api/categories/other", `{"name":"Inne"}`, 200), `"system_name":false`)
	checkJSON(t, admin("GET", "/api/completions", "", 200), `"name":"Other"`, `"points_snapshot":2`)
	backup := filepath.Join(t.TempDir(), "backup.sqlite")
	if err := database.Backup(t.Context(), db, backup); err != nil {
		t.Fatal(err)
	}
	destination := filepath.Join(t.TempDir(), "restored.sqlite")
	if err := database.Restore(t.Context(), destination, backup); err != nil {
		t.Fatal(err)
	}
	restored, err := database.Open(t.Context(), destination)
	if err != nil {
		t.Fatal(err)
	}
	defer restored.Close()
	var locale string
	if err := restored.QueryRow("SELECT locale FROM users WHERE email='b@example.test'").Scan(&locale); err != nil || locale != "en" {
		t.Fatalf("restore personal language = %q, err=%v", locale, err)
	}
	if err := restored.QueryRow("SELECT locale FROM household_preferences WHERE id=1").Scan(&locale); err != nil || locale != "pl" {
		t.Fatalf("restore household language = %q, err=%v", locale, err)
	}

	other("PUT", "/api/profile/locale", `{"locale":""}`, 200)
	if session := other("GET", "/api/session", "", 200); strings.Count(session, `"locale"`) != 1 {
		t.Fatalf("cleared override still present: %s", session)
	}
}
