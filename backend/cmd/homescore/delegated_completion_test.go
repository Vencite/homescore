package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"homescore/internal/database"
)

func TestDelegatedCatalogueCompletion(t *testing.T) {
	db, err := database.Open(t.Context(), filepath.Join(t.TempDir(), "home.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	server := httptest.NewServer(handler(db, time.UTC, false, "", false))
	defer server.Close()
	owner, logger, recipient := browser(t), browser(t), browser(t)
	call := func(client *http.Client, method, path, body string, status int) string {
		return request(t, client, server.URL, method, path, body, status)
	}
	call(owner, "POST", "/api/setup", `{"household":"Fixture","email":"owner@example.test","name":"Owner","password":"owner-password"}`, 200)
	login := func(client *http.Client, name string) string {
		account := fmt.Sprintf(`{"email":"%s@example.test","name":%q,"password":"member-password"}`, name, name)
		id := idOf(t, call(owner, "POST", "/api/members", account, 200))
		call(client, "POST", "/api/login", fmt.Sprintf(`{"email":"%s@example.test","password":"member-password"}`, name), 200)
		return id
	}
	actor := login(logger, "logger")
	member := login(recipient, "recipient")
	makeTask := func(name string) string {
		return idOf(t, call(owner, "POST", "/api/tasks", fmt.Sprintf(`{"name":%q,"category":"other","points":2,"scope":"personal","min_gap_days":1}`, name), 200))
	}
	parent, child := makeTask("Kitchen"), makeTask("Sink")
	call(owner, "PATCH", "/api/tasks/"+parent, fmt.Sprintf(`{"covers":[%q]}`, child), 200)
	base := "/api/completions"
	payload := func(task, key, member string) string {
		return fmt.Sprintf(`{"task":%q,"idempotency_key":%q,"recipient":%q}`, task, key, member)
	}
	noRecipient := fmt.Sprintf(`{"task":%q,"idempotency_key":"self"}`, parent)
	self := idOf(t, call(logger, "POST", base, noRecipient, 200))
	delegated := payload(parent, "delegated", member)
	checkJSON(t, call(logger, "POST", base, payload(parent, "bad", "unknown"), 404), `"code":"completion_recipient_unavailable"`)
	checkJSON(t, call(logger, "POST", base, fmt.Sprintf(`{"name":"Other","points":2,"recipient":%q,"idempotency_key":"one-off"}`, member), 400), `"code":"completion_recipient_catalogue"`)
	checkJSON(t, call(logger, "POST", base, strings.Replace(delegated, "{", `{"reminder":"unavailable",`, 1), 400), `"code":"completion_recipient_catalogue"`)
	saved := call(logger, "POST", base, delegated, 200)
	checkJSON(t, saved, fmt.Sprintf(`"user":%q`, member), fmt.Sprintf(`"created_by":%q`, actor), `"is_mine":false`)
	id := idOf(t, saved)
	if id == self || idOf(t, call(logger, "POST", base, delegated, 200)) != id {
		t.Fatal("expected a separate, idempotent delegated completion")
	}
	checkJSON(t, call(logger, "POST", base, payload(parent, "delegated", actor), 409), `"code":"idempotency_conflict"`)
	call(logger, "POST", base, payload(parent, "early", member), 422)
	checkJSON(t, call(logger, "POST", base, payload(child, "covered", member), 422), `"reason":"already_covered"`)
	confirmed := strings.Replace(payload(child, "covered", member), "{", `{"confirm_early":true,`, 1)
	covered := idOf(t, call(logger, "POST", base, confirmed, 200))
	now := time.Now().UTC().Format(time.DateOnly)
	statistics := call(owner, "GET", "/api/statistics?dateFrom="+now+"&dateTo="+now+"&user="+member, "", 200)
	checkJSON(t, statistics, fmt.Sprintf(`"id":%q`, member), `"points":4`)
	call(owner, "DELETE", base+"/"+id, "", 404)
	call(logger, "PATCH", base+"/"+id, fmt.Sprintf(`{"completed_at":%q}`, now), 404)
	call(recipient, "PATCH", base+"/"+id, fmt.Sprintf(`{"completed_at":%q,"note":"recipient correction"}`, now), 200)

	var token struct{ Token string }
	if err := json.Unmarshal([]byte(call(logger, "POST", "/api/tokens", `{"name":"Fixture","scopes":["completions:write"]}`, 200)), &token); err != nil || token.Token == "" {
		t.Fatal("missing completion token", err)
	}
	expect := func(method, path, body, bearer, header string, status int) {
		t.Helper()
		req, err := http.NewRequestWithContext(t.Context(), method, server.URL+path, strings.NewReader(body))
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("Content-Type", "application/json")
		if bearer != "" {
			req.Header.Set("Authorization", "Bearer "+bearer)
		}
		if header != "" {
			req.Header.Set("X-HomeScore-User", header)
		}
		res, err := logger.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		if res.StatusCode != status {
			t.Fatalf("%s %s: got %d, want %d", method, path, res.StatusCode, status)
		}
	}
	expect("POST", base, delegated, token.Token, "", 403)
	expect("DELETE", base+"/"+id, "", token.Token, "", 404)
	expect("POST", base, payload(child, "wrong-actor", member), "", member, 412)
	call(logger, "DELETE", base+"/"+id, "", 200)
	call(logger, "POST", base, delegated, 404)
	call(recipient, "DELETE", base+"/"+covered, "", 200)
	call(owner, "DELETE", "/api/members/"+member, "", 200)
	call(logger, "POST", base, payload(child, "inactive", member), 404)
}
