package main

import (
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"homescore/internal/database"
	"homescore/internal/tasks"
)

func TestCatalogSchedule(t *testing.T) {
	location, err := time.LoadLocation("Europe/Warsaw")
	if err != nil {
		t.Fatal(err)
	}
	db, err := database.Open(t.Context(), filepath.Join(t.TempDir(), "homescore.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	server := httptest.NewServer(handler(db, location, false, ""))
	defer server.Close()
	owner, member := browser(t), browser(t)
	req := func(method, path, body string, status int) string {
		return request(t, owner, server.URL, method, path, body, status)
	}
	req("POST", "/api/setup", `{"household":"Dom","email":"a@example.com","name":"Ala","password":"owner-password"}`, 200)
	req("POST", "/api/members", `{"email":"b@example.com","name":"Bartek","password":"member-password"}`, 200)
	request(t, member, server.URL, "POST", "/api/login", `{"email":"b@example.com","password":"member-password"}`, 200)
	window := idOf(t, req("POST", "/api/tasks", `{"category":"cleaning","name":"Okna","points":10,"interval_days":60,"min_gap_days":10,"estimated_minutes":30}`, 200))
	trash := idOf(t, req("POST", "/api/tasks", `{"category":"other","name":"Śmieci","points":1,"cadence_type":"on_demand","estimated_minutes":4}`, 200))
	req("POST", "/api/tasks", `{"category":"cleaning","name":"Nieznany czas","points":2}`, 200)
	req("POST", "/api/tasks", `{"category":"cleaning","name":"Pół godziny","points":2,"estimated_minutes":30}`, 200)
	today := time.Now().In(location)
	fiveDaysAgo := today.AddDate(0, 0, -5).Format(time.DateOnly)
	request(t, member, server.URL, "POST", "/api/completions", `{"task":"`+window+`","idempotency_key":"old","completed_at":"`+fiveDaysAgo+`"}`, 200)
	catalog := req("GET", "/api/tasks", "", 200)
	checkJSON(t, catalog, `"lastCompletedBy":"Bartek"`, `"daysSinceLastDone":5`, `"nextDue":"`+today.AddDate(0, 0, 55).Format(time.DateOnly)+`"`)
	if suggestions := req("GET", "/api/recommendations", "", 200); strings.Contains(suggestions, window) || strings.Contains(suggestions, trash) {
		t.Fatalf("unexpected suggestions: %s", suggestions)
	}
	if filtered := req("GET", "/api/recommendations?minutes=5", "", 200); strings.TrimSpace(filtered) != "[]" {
		t.Fatalf("5-minute suggestions: %s", filtered)
	}
	// Mark the at-need task, then verify a planned entry leaves the current need visible.
	req("PATCH", "/api/tasks/"+trash, `{"needs_done":true}`, 200)
	tomorrow := today.AddDate(0, 0, 1).Format(time.DateOnly)
	req("POST", "/api/completions", `{"task":"`+trash+`","idempotency_key":"planned","completed_at":"`+tomorrow+`"}`, 200)
	checkJSON(t, req("GET", "/api/recommendations?minutes=5", "", 200), trash, `"lastCompletedAt":null`)
	for _, key := range []string{"trash1", "trash2", "trash3"} {
		req("POST", "/api/completions", `{"task":"`+trash+`","idempotency_key":"`+key+`"}`, 200)
	}
	if result := req("GET", "/api/recommendations?minutes=5", "", 200); strings.TrimSpace(result) != "[]" {
		t.Fatalf("need was not cleared: %s", result)
	}
	checkJSON(t, req("PATCH", "/api/tasks/"+trash, `{}`, 200), `"status":"on_demand"`, `"daysSinceLastDone":0`, `"lastCompletedBy":"Ala"`)
	repeat := `{"task":"` + window + `","idempotency_key":"earlier"}`
	req("POST", "/api/completions", repeat, 422)
	confirmed := idOf(t, req("POST", "/api/completions", strings.TrimSuffix(repeat, "}")+`,"confirm_early":true}`, 200))
	if replay := idOf(t, req("POST", "/api/completions", repeat, 200)); replay != confirmed {
		t.Fatal("confirmation replay created a second completion")
	}
}

func TestCatalogWithEarlierScheduleSchema(t *testing.T) {
	ctx := t.Context()
	file := filepath.Join(t.TempDir(), "homescore.sqlite")
	db, err := database.Open(ctx, file)
	if err != nil {
		t.Fatal(err)
	}
	_, err = db.ExecContext(ctx, `
		ALTER TABLE tasks DROP COLUMN aliases;
		ALTER TABLE tasks DROP COLUMN need_since;
		ALTER TABLE tasks ADD COLUMN needs_done INTEGER NOT NULL DEFAULT 0 CHECK(needs_done IN (0,1));
		INSERT INTO households VALUES ('home','Dom');
		INSERT INTO users (id,household,role,email,name,password_hash) VALUES ('old','home','member','old@example.test','Jan','fixture');
		INSERT INTO tasks (id,category,name,points,task_type,cadence_type,interval_days,created_by,needs_done)
		VALUES ('marked','other','Papier',1,'normal','on_demand',0,'old',1);
	`)
	if err != nil {
		t.Fatal(err)
	}
	db.Close()
	db, err = database.Open(ctx, file)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	list, err := (tasks.Service{DB: db, Location: time.UTC}).List(ctx, false, time.Now().UTC())
	if err != nil || len(list) != 1 || !list[0].NeedsDone || list[0].Aliases != "" {
		t.Fatalf("read catalog after dev upgrade: %+v, %v", list, err)
	}
}
