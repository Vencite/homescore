package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"homescore/internal/database"
)

func TestUIPreferencesAccessAndRevision(t *testing.T) {
	db, err := database.Open(t.Context(), filepath.Join(t.TempDir(), "house.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	server := httptest.NewServer(handler(db, time.UTC, false, "", false))
	defer server.Close()
	owner, otherDevice, member := browser(t), browser(t), browser(t)
	run := func(client *http.Client, method, path, body string, status int) string {
		return request(t, client, server.URL, method, path, body, status)
	}
	const path = "/api/profile/ui-preferences"
	const ownerLogin = `{"email":"owner@example.test","password":"owner-password"}`
	run(owner, "POST", "/api/setup", `{"household":"Fixture","name":"Owner","email":"owner@example.test","password":"owner-password"}`, 200)
	run(otherDevice, "POST", "/api/login", ownerLogin, 200)
	memberID := idOf(t, run(owner, "POST", "/api/members", `{"name":"Member","email":"member@example.test","password":"member-password"}`, 200))
	run(member, "POST", "/api/login", `{"email":"member@example.test","password":"member-password"}`, 200)
	ownerID := expenseActor(t, owner, server.URL)
	initial := run(owner, "GET", path, "", 200)
	checkJSON(t, initial, `"version":1`, `"revision":0`, `"navigation":["home","tasks","week","statistics","history"]`, `"widgets":["weekly","reminders","suggestions","activity"]`)
	var count int
	if err = db.QueryRow("SELECT COUNT(*) FROM user_ui_preferences").Scan(&count); err != nil || count != 0 {
		t.Fatal("GET wrote defaults", count, err)
	}

	const custom = `{"version":1,"revision":0,"mobile":{"navigation":["expenses","tasks","home"],"showLabels":false,"quickActions":["reminder"],"startRoute":"history"},"desktop":{"navigation":[],"showLabels":true,"quickActions":[],"startRoute":"expenses"},"dashboard":{"widgets":["expenses","weekly"]}}`
	for _, invalid := range []string{
		strings.Replace(custom, `"expenses","tasks","home"`, `"expenses","home","home"`, 1),
		strings.Replace(custom, `"expenses","tasks","home"`, `"expenses","home"`, 1),
		strings.Replace(custom, `"expenses","tasks","home"`, `"expenses","tasks","home","week","statistics","history"`, 1),
		strings.Replace(custom, `"history"`, `"https://example.test/"`, 1),
		strings.Replace(custom, `"reminder"`, `"unknown"`, 1),
		strings.Replace(custom, `"weekly"`, `"expenses"`, 1),
		strings.Replace(custom, `"showLabels":false,`, "", 1),
		strings.Replace(custom, `"revision":0,`, "", 1),
		strings.Replace(custom, `"revision":0`, `"revision":-1`, 1),
		strings.Replace(custom, `"version":1`, `"version":2`, 1),
		strings.Replace(custom, `"version":1`, `"version":1,"user_id":"victim"`, 1),
	} {
		run(owner, "PUT", path, invalid, 400)
	}
	saved := run(owner, "PUT", path, custom, 200)
	checkJSON(t, saved, `"revision":1`, `"showLabels":false`, `"quickActions":["reminder"]`)
	checkJSON(t, run(otherDevice, "GET", path, "", 200), `"revision":1`, `"startRoute":"expenses"`)
	checkJSON(t, run(otherDevice, "PUT", path, custom, 409), `"code":"ui_preferences_stale"`)
	checkJSON(t, run(member, "GET", path, "", 200), `"revision":0`)
	run(member, "PUT", path, custom, 200)
	var token struct{ Token string }
	if err = json.Unmarshal([]byte(run(owner, "POST", "/api/tokens", `{"name":"Fixture"}`, 200)), &token); err != nil || token.Token == "" {
		t.Fatal(err)
	}
	for _, test := range []struct {
		method, actor, bearer string
		status                int
	}{
		{"GET", memberID, "", 412}, {"PUT", memberID, "", 412}, {"GET", ownerID, token.Token, 403}, {"PUT", ownerID, token.Token, 403},
	} {
		r, err := http.NewRequestWithContext(t.Context(), test.method, server.URL+path, strings.NewReader(custom))
		if err != nil {
			t.Fatal(err)
		}
		r.Header.Set("X-HomeScore-User", test.actor)
		if test.bearer != "" {
			r.Header.Set("Authorization", "Bearer "+test.bearer)
		}
		r.Header.Set("Content-Type", "application/json")
		response, err := owner.Do(r)
		if err != nil {
			t.Fatal(err)
		}
		response.Body.Close()
		if response.StatusCode != test.status {
			t.Fatalf("%s: got %d, want %d", test.method, response.StatusCode, test.status)
		}
	}
	stale := strings.ReplaceAll(custom, `"expenses","tasks","home"`, `"expenses","old","expenses"`)
	stale = strings.Replace(stale, `"startRoute":"history"`, `"startRoute":"old"`, 1)
	stale = strings.Replace(stale, `"expenses","weekly"`, `"expenses","old","expenses","weekly"`, 1)
	if _, err = db.Exec("UPDATE user_ui_preferences SET document=? WHERE user_id=?", stale, ownerID); err != nil {
		t.Fatal(err)
	}
	normalized := run(owner, "GET", path, "", 200)
	checkJSON(t, normalized, `"navigation":["expenses","home","tasks"]`, `"startRoute":"home"`, `"widgets":["expenses","weekly"]`)
	var raw string
	if err = db.QueryRow("SELECT document FROM user_ui_preferences WHERE user_id=?", ownerID).Scan(&raw); err != nil || raw != stale {
		t.Fatal("normalization wrote storage", err)
	}
	reset := strings.Replace(initial, `"revision":0`, `"revision":1`, 1)
	checkJSON(t, run(owner, "PUT", path, reset, 200), `"revision":2`, `"startRoute":"home"`)
	checkJSON(t, run(member, "GET", path, "", 200), `"revision":1`, `"startRoute":"expenses"`)
}

func TestUIManifestParity(t *testing.T) {
	backend, err := os.ReadFile("../../internal/auth/ui_manifest.json")
	if err != nil {
		t.Fatal(err)
	}
	frontend, err := os.ReadFile("../../../frontend/src/features/appearance/uiManifest.json")
	if err != nil {
		t.Fatal(err)
	}
	if string(frontend) != string(backend) {
		t.Fatal("UI preference manifests differ")
	}
}
