package main

import (
	"bytes"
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

func TestHouseholdReminders(t *testing.T) {
	db, err := database.Open(t.Context(), filepath.Join(t.TempDir(), "home.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	server := httptest.NewServer(handler(db, time.UTC, false, "", false))
	defer server.Close()
	owner, sender, recipient := browser(t), browser(t), browser(t)
	with := func(client *http.Client, method, path, body string, status int) string {
		return request(t, client, server.URL, method, path, body, status)
	}
	with(owner, "POST", "/api/setup", `{"household":"Fixture","email":"owner@example.test","name":"Owner","password":"owner-password"}`, 200)
	add := func(client *http.Client, name string) string {
		account := fmt.Sprintf(`{"email":"%s@example.test","password":"member-password","name":"%s"}`, name, name)
		id := idOf(t, with(owner, "POST", "/api/members", account, 200))
		with(client, "POST", "/api/login", fmt.Sprintf(`{"email":"%s@example.test","password":"member-password"}`, name), 200)
		return id
	}
	add(sender, "Sender")
	receiverID := add(recipient, "Recipient")
	for _, name := range []string{"Other", "Fifth"} {
		add(browser(t), name)
	}
	with(sender, "POST", "/api/reminders", `{"recipient":"unknown-member","kind":"text","text":"Unavailable fixture","idempotency_key":"invalid"}`, 409)
	task := idOf(t, with(owner, "POST", "/api/tasks", `{"name":"Fixture task","category":"other","points":2.5,"cadence_type":"on_demand"}`, 200))
	content := fmt.Sprintf(`{"recipient":%q,"kind":"catalogue","task":%q,"idempotency_key":"first"}`, receiverID, task)
	base := "/api/reminders"
	id := idOf(t, with(sender, "POST", base, content, 200))
	if idOf(t, with(sender, "POST", base, content, 200)) != id {
		t.Fatal("retry created another reminder")
	}
	with(sender, "POST", base, strings.Replace(content, `"idempotency_key"`, `"note":"changed","idempotency_key"`, 1), 409)
	with(owner, "GET", base+"/"+id, "", 404)
	with(sender, "POST", base+"/"+id+"/resolve", `{"outcome":"done"}`, 404)
	with(recipient, "PATCH", base+"/"+id, `{"kind":"text","text":"Cannot edit"}`, 404)
	with(recipient, "POST", base+"/"+id+"/cancel", "", 404)
	checkJSON(t, with(recipient, "GET", base, "", 200), `"pending":1`, `"status":"pending"`, `"text":"Fixture task"`)
	tomorrow := time.Now().UTC().AddDate(0, 0, 1).Format(time.DateOnly)
	actual := fmt.Sprintf(`{"task":%q,"reminder":%q,"idempotency_key":"linked"}`, task, id)
	planned := strings.Replace(actual, `"reminder"`, fmt.Sprintf(`"completed_at":%q,"reminder"`, tomorrow), 1)
	checkJSON(t, with(recipient, "POST", "/api/completions", planned, 400), `"reason":"reminder_actual_required"`)
	with(sender, "POST", "/api/completions", actual, 404)
	checkJSON(t, with(sender, "GET", "/api/completions", "", 200), "[]")
	ordinary := idOf(t, with(recipient, "POST", "/api/completions", fmt.Sprintf(`{"task":%q,"idempotency_key":"ordinary"}`, task), 200))
	checkJSON(t, with(recipient, "GET", base+"/"+id, "", 200), `"status":"pending"`)

	issueToken := func(scopes string) string {
		var token struct{ Token string }
		if err := json.Unmarshal([]byte(with(recipient, "POST", "/api/tokens", `{"name":"Fixture token","scopes":`+scopes+`}`, 200)), &token); err != nil {
			t.Fatal(err)
		}
		return token.Token
	}
	tokenCall := func(token, method, path, body string, want int) {
		req, err := http.NewRequestWithContext(t.Context(), method, server.URL+path, bytes.NewBufferString(body))
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("Authorization", "Bearer "+token)
		req.Header.Set("Content-Type", "application/json")
		response, err := server.Client().Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer response.Body.Close()
		if response.StatusCode != want {
			t.Fatalf("%s %s: %d want %d", method, path, response.StatusCode, want)
		}
	}
	tokenCall(issueToken("[]"), "GET", base, "", 403)
	tokenCall(issueToken(`["reminders:read"]`), "GET", base+"/"+id, "", 200)
	tokenCall(issueToken(`["reminders:write"]`), "POST", "/api/completions", actual, 403)
	tokenCall(issueToken(`["completions:write"]`), "POST", "/api/completions", actual, 403)
	tokenCall(issueToken(`["completions:write","reminders:write"]`), "POST", "/api/completions", actual, 200)
	completion := idOf(t, with(recipient, "POST", "/api/completions", actual, 200))
	checkJSON(t, with(sender, "GET", base+"/"+id, "", 200), `"status":"done"`, `"completion":"`+completion+`"`)
	with(sender, "POST", base+"/"+id+"/cancel", "", 409)
	with(recipient, "DELETE", "/api/completions/"+ordinary, "", 200)
	checkJSON(t, with(recipient, "GET", base+"/"+id, "", 200), `"status":"done"`)
	checkJSON(t, with(recipient, "PATCH", "/api/completions/"+completion, fmt.Sprintf(`{"completed_at":%q}`, tomorrow), 400), `"reason":"reminder_actual_required"`)
	checkJSON(t, with(recipient, "GET", "/api/completions/"+completion, "", 200), `"planned":false`, `"points_snapshot":2.5`)
	with(recipient, "PATCH", "/api/completions/"+completion, fmt.Sprintf(`{"completed_at":%q,"note":"corrected"}`, time.Now().UTC().Format(time.DateOnly)), 200)
	checkJSON(t, with(recipient, "GET", base+"/"+id, "", 200), `"completion":"`+completion+`"`)
	with(recipient, "DELETE", "/api/completions/"+completion, "", 200)
	checkJSON(t, with(sender, "GET", base+"/"+id, "", 200), `"status":"pending"`, `"completion":null`)
	with(owner, "PATCH", "/api/tasks/"+task, `{"name":"Renamed","is_active":false}`, 200)
	checkJSON(t, with(sender, "GET", base+"/"+id, "", 200), `"text":"Fixture task"`, `"taskAvailable":false`)
	archivedCompletion := strings.Replace(actual, "linked", "archived-attempt", 1)
	with(recipient, "POST", "/api/completions", archivedCompletion, 409)
	checkJSON(t, with(sender, "GET", base+"/"+id, "", 200), `"status":"pending"`, `"completion":null`)
	with(recipient, "POST", base+"/"+id+"/resolve", `{"outcome":"dismissed"}`, 200)
	checkJSON(t, with(sender, "GET", base+"?direction=sent&status=history", "", 200), `"status":"dismissed"`, `"pending":0`)
	free := idOf(t, with(sender, "POST", base, fmt.Sprintf(`{"recipient":%q,"kind":"text","text":"  Pick up parcel  ","idempotency_key":"text"}`, receiverID), 200))
	with(sender, "PATCH", base+"/"+free, `{"kind":"text","text":"Pick up parcel today"}`, 200)
	pending := idOf(t, with(sender, "POST", base, fmt.Sprintf(`{"recipient":%q,"kind":"text","text":"Other","idempotency_key":"other"}`, receiverID), 200))
	with(recipient, "POST", base+"/"+free+"/resolve", `{"outcome":"done"}`, 200)
	// Competing requests may both authenticate, but only one can change pending state.
	var senderID string
	if err := db.QueryRowContext(t.Context(), "SELECT id FROM users WHERE name='Sender'").Scan(&senderID); err != nil {
		t.Fatal(err)
	}
	raceID := idOf(t, with(sender, "POST", base, fmt.Sprintf(`{"recipient":%q,"kind":"text","text":"Race fixture","idempotency_key":"race"}`, receiverID), 200))
	start := make(chan struct{})
	statuses := make(chan int, 2)
	for _, call := range []struct {
		client              *http.Client
		actor, suffix, body string
	}{
		{sender, senderID, "/cancel", ""},
		{recipient, receiverID, "/resolve", `{"outcome":"done"}`},
	} {
		go func() {
			<-start
			req, err := http.NewRequestWithContext(t.Context(), "POST", server.URL+base+"/"+raceID+call.suffix, strings.NewReader(call.body))
			if err != nil {
				statuses <- 0
				return
			}
			req.Header.Set("X-HomeScore-User", call.actor)
			req.Header.Set("Content-Type", "application/json")
			response, err := call.client.Do(req)
			if err != nil {
				statuses <- 0
				return
			}
			response.Body.Close()
			statuses <- response.StatusCode
		}()
	}
	close(start)
	first, second := <-statuses, <-statuses
	if first+second != 609 || (first != 200 && second != 200) {
		t.Fatalf("concurrent transitions returned %d and %d", first, second)
	}
	with(owner, "DELETE", "/api/members/"+receiverID, "", 200)
	checkJSON(t, with(sender, "GET", base+"/"+pending, "", 200), `"status":"cancelled"`)
	with(sender, "POST", base, fmt.Sprintf(`{"recipient":%q,"kind":"text","text":"Another","idempotency_key":"disabled"}`, receiverID), 409)
	checkJSON(t, with(sender, "GET", "/api/completions", "", 200), "[]")
	backup, restored := filepath.Join(t.TempDir(), "backup.sqlite"), filepath.Join(t.TempDir(), "restored.sqlite")
	if err := database.Backup(t.Context(), db, backup); err != nil {
		t.Fatal(err)
	}
	if err := database.Restore(t.Context(), restored, backup); err != nil {
		t.Fatal(err)
	}
	copy, err := database.Open(t.Context(), restored)
	if err != nil {
		t.Fatal(err)
	}
	defer copy.Close()
	var status, retainedID string
	err = copy.QueryRowContext(t.Context(), `SELECT status, reminder FROM reminders JOIN reminder_requests ON reminder=id
	  WHERE request_key='other' AND id=?`, pending).Scan(&status, &retainedID)
	if err != nil || status != "cancelled" || retainedID != pending {
		t.Fatalf("restored reminder and idempotency record: %q, %q, %v", status, retainedID, err)
	}

}
