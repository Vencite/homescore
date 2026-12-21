package main

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
	"time"

	"homescore/internal/auth"
	"homescore/internal/database"
	"homescore/internal/push"
	"homescore/internal/tasks"
)

func TestHouseholdNotifications(t *testing.T) {
	db, err := database.Open(t.Context(), filepath.Join(t.TempDir(), "home.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	network := &pushNetwork{deliveries: make(chan pushDelivery, 10), status: map[string]int{}}
	devices := &push.Service{DB: db, Transport: network}
	events := householdEvents(db, time.UTC, devices)
	mux, session := http.NewServeMux(), &auth.Service{DB: db}
	session.Register(mux)
	devices.Register(mux, session)
	events.Register(mux, session)
	tasks.Service{DB: db, Location: time.UTC}.Register(mux, session.Require)
	server := httptest.NewServer(mux)
	defer server.Close()
	ada, bob := browser(t), browser(t)
	with := func(client *http.Client, method, path, body string, status int) string {
		t.Helper()
		return request(t, client, server.URL, method, path, body, status)
	}
	adaID := idOf(t, with(ada, "POST", "/api/setup", `{"household":"Fixture","email":"ada@example.test","name":"Ada","password":"owner-password"}`, 200))
	bobID := idOf(t, with(ada, "POST", "/api/members", `{"email":"bob@example.test","password":"member-password","name":"Bob"}`, 200))
	with(bob, "POST", "/api/login", `{"email":"bob@example.test","password":"member-password"}`, 200)
	phone := newPushDevice(t)
	with(bob, "PUT", "/api/push/subscription", phone.subscription("https://web.push.apple.com/bob", false), 200)

	const preferences = "/api/push/preferences"
	checkJSON(t, with(bob, "GET", preferences, "", 200), `"reminderDone":true`, `"goalReached":true`, `"activity":false`, `"suggestionsHour":17`)
	for _, invalid := range []string{`{"suggestionsHour":3}`, `{"unknown":true}`, `null`, `[]`, `{"activity":"yes"}`} {
		with(bob, "PATCH", preferences, invalid, 400)
	}
	set := func(patch string) { t.Helper(); with(bob, "PATCH", preferences, patch, 200) }

	// Wednesday noon in the week of 21 December.
	noon := time.Date(2026, 12, 23, 12, 0, 0, 0, time.UTC)
	exec := func(query string, args ...any) {
		t.Helper()
		if _, err := db.Exec(query, args...); err != nil {
			t.Fatal(err)
		}
	}
	serial := 0
	log := func(user, name string, points float64, at time.Time) string {
		t.Helper()
		serial++
		id := fmt.Sprint("c", serial)
		exec(`INSERT INTO completions(id,user_id,completed_at,week_start,counts_toward_goal,created,points,task_name,room_name,room_icon,category,category_name,category_kind)
 SELECT ?,?,?,date(?,'-6 days','weekday 1'),1,?,?,?,'','',id,name,'other' FROM categories WHERE id='other'`,
			id, user, at.Format(time.DateOnly), at.Format(time.DateOnly), at.UTC().Format("2006-01-02T15:04:05.000Z"), points, name)
		return id
	}
	check := func(at time.Time) {
		t.Helper()
		if err := events.Check(t.Context(), at); err != nil {
			t.Fatal(err)
		}
	}
	expect := func(at time.Time, title, body string) {
		t.Helper()
		check(at)
		if len(network.deliveries) != 1 {
			t.Fatalf("want one notification, got %d", len(network.deliveries))
		}
		if got := phone.open(t, network.next(t).body); got.Title != title || got.Body != body {
			t.Fatalf("got %q / %q", got.Title, got.Body)
		}
	}
	silent := func(at time.Time) {
		t.Helper()
		check(at)
		if len(network.deliveries) != 0 {
			t.Fatalf("unexpected %+v", phone.open(t, network.next(t).body))
		}
	}

	// Default preferences ignore ordinary activity and partial progress.
	log(adaID, "Laundry", 10, noon)
	silent(noon.Add(time.Hour))

	set(`{"progress":true,"activity":true}`)
	silent(noon.Add(time.Hour))
	log(adaID, "Dishes", 2.5, noon.Add(2*time.Hour))
	log(adaID, "Bins", 1, noon.Add(2*time.Hour+5*time.Minute))
	silent(noon.Add(2*time.Hour + 6*time.Minute))
	expect(noon.Add(2*time.Hour+15*time.Minute), "Ada: +3,5 pkt", "Dishes, Bins")
	silent(noon.Add(2*time.Hour + 16*time.Minute))
	// Own work is never announced.
	log(bobID, "Windows", 3, noon.Add(3*time.Hour))
	silent(noon.Add(4 * time.Hour))

	set(`{"activity":false}`)
	log(adaID, "Garden", 2, noon.Add(5*time.Hour))
	expect(noon.Add(5*time.Hour), "Postępy domowników", "Ada ma już 75% celu (15,5/20 pkt)")

	// Events at night wait for the morning and arrive as one notification.
	set(`{"behind":true}`)
	removed := log(adaID, "Attic", 5, noon.Add(11*time.Hour))
	silent(noon.Add(11 * time.Hour))
	expect(noon.Add(20*time.Hour), "HomeScore", "Cel zdobyty 🎉: Ada ma komplet punktów w tym tygodniu: 20,5/20\nZostajesz w tyle! Ada prowadzi o 17,5 pkt")
	exec("DELETE FROM completions WHERE id=?", removed)
	silent(noon.Add(21 * time.Hour))
	log(adaID, "Attic", 5, noon.Add(21*time.Hour))
	silent(noon.Add(22 * time.Hour))

	set(`{"progress":false,"behind":false}`)
	exec(`INSERT INTO reminders(id,household,sender,recipient,sender_name,recipient_name,kind,text,note,due,status,resolved)
 VALUES ('r1','home',?,?,'Bob','Ada','text','Buy milk','','','done',?)`, bobID, adaID, noon.Add(23*time.Hour).Format("2006-01-02T15:04:05.000Z"))
	expect(noon.Add(23*time.Hour), "Przypomnienie wykonane", "Ada · Buy milk")

	// Bob needs 3 points on Sunday afternoon.
	set(`{"goalClose":true,"weeklySummary":true}`)
	log(bobID, "Cooking", 14, noon.Add(24*time.Hour))
	sunday := time.Date(2026, 12, 27, 15, 0, 0, 0, time.UTC)
	silent(sunday)
	expect(sunday.Add(time.Hour), "Cel już blisko", "Brakuje Ci 3 pkt")
	silent(sunday.Add(2 * time.Hour))
	expect(sunday.Add(17*time.Hour), "Podsumowanie tygodnia", "Ada 20,5 pkt · Ty 17 pkt")
	silent(sunday.Add(18 * time.Hour))

	set(`{"suggestions":true,"suggestionsHour":18}`)
	with(bob, "POST", "/api/tasks", `{"name":"Fridge","category":"other","points":2,"cadence_type":"on_demand","needs_done":true}`, 200)
	tuesday := time.Date(2026, 12, 29, 17, 0, 0, 0, time.UTC)
	silent(tuesday)
	expect(tuesday.Add(time.Hour), "Do zrobienia", "Fridge")
	silent(tuesday.Add(time.Hour + time.Minute))
}
