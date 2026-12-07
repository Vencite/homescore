package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"homescore/internal/database"
)

func TestHermesJournal(t *testing.T) {
	db, err := database.Open(t.Context(), filepath.Join(t.TempDir(), "house.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	srv := httptest.NewServer(handler(db, time.UTC, false, "", false))
	defer srv.Close()
	owner := browser(t)
	ui := func(m, p, b string, code int) string { return request(t, owner, srv.URL, m, p, b, code) }
	ownerID := idOf(t, ui("POST", "/api/setup", `{"household":"Dom","email":"a@example.test","name":"A","password":"owner-password"}`, 200))
	memberID := idOf(t, ui("POST", "/api/members", `{"email":"b@example.test","name":"B","password":"member-password"}`, 200))
	member := browser(t)
	request(t, member, srv.URL, "POST", "/api/login", `{"email":"b@example.test","password":"member-password"}`, 200)
	foreign := idOf(t, request(t, member, srv.URL, "POST", "/api/completions", `{"name":"Cudzy wpis","points":2,"idempotency_key":"member-one"}`, 200))
	var issued struct{ ID, Token string }
	if err = json.Unmarshal([]byte(ui("POST", "/api/tokens", `{"name":"Hermes","scopes":["completions:write"]}`, 200)), &issued); err != nil || len(issued.Token) != 64 {
		t.Fatal("issuance failed")
	}
	token := issued.Token
	call := func(method, path, body, actor string, code int) string {
		t.Helper()
		r, err := http.NewRequest(method, srv.URL+path, strings.NewReader(body))
		if err != nil {
			t.Fatal(err)
		}
		r.Header.Set("Authorization", "Bearer "+token)
		r.Header.Set("Content-Type", "application/json")
		if actor != "" {
			r.Header.Set("X-HomeScore-User", actor)
		}
		res, err := http.DefaultClient.Do(r)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		data, err := io.ReadAll(res.Body)
		if err != nil || res.StatusCode != code {
			t.Fatalf("%s %s: %d", method, path, res.StatusCode)
		}
		return string(data)
	}
	for i, name := range []string{"Wyrzucić śmieci", "Zrobić obiad"} {
		id := idOf(t, ui("POST", "/api/tasks", `{"name":"`+name+`","category":"other","points":1,"cadence_type":"on_demand"}`, 200))
		checkJSON(t, call("GET", "/api/tasks?q="+url.QueryEscape(strings.ToUpper(name)), "", "", 200), id)
		checkJSON(t, call("GET", "/api/tasks/"+id, "", "", 200), id)
		input := `{"task":"` + id + `","idempotency_key":"` + name + `"}`
		saved := idOf(t, call("POST", "/api/completions", input, "", 200))
		if idOf(t, call("POST", "/api/completions", input, "", 200)) != saved {
			t.Fatal("duplicate retry")
		}
		if i == 0 {
			call("DELETE", "/api/completions/"+saved, "", "", 200)
			call("POST", "/api/completions", strings.Replace(input, name, "intent-two", 1), "", 200)
		}
	}
	painted := idOf(t, call("POST", "/api/completions", `{"name":"Pomalowałem drzwi","points":3,"idempotency_key":"paint"}`, "", 200))
	var date string
	if err := db.QueryRow("SELECT completed_at FROM completions WHERE id=?", painted).Scan(&date); err != nil {
		t.Fatal(err)
	}
	call("PATCH", "/api/completions/"+painted, `{"completed_at":"`+date+`","note":"Sprawdzono"}`, "", 200)
	checkJSON(t, call("GET", "/api/scores", "", "", 200), ownerID, `"points":5`)
	call("GET", "/api/recommendations?minutes=15", "", "", 200)
	logs := call("GET", "/api/completions?category=other", "", "", 200)
	if strings.Contains(logs, "@example.test") {
		t.Fatal("integration received private email addresses")
	}
	call("GET", "/api/completions/"+foreign, "", "", 200)
	call("PATCH", "/api/completions/"+foreign, `{"completed_at":"2026-01-01"}`, "", 404)
	checkJSON(t, call("POST", "/api/completions", `{"name":"Inny","points":7,"idempotency_key":"paint"}`, "", 409), `"code":"idempotency_conflict"`)
	call("DELETE", "/api/completions/"+foreign, "", "", 404)
	// One-off points share the catalogue upper bound of 100.
	call("POST", "/api/completions", `{"name":"Setka","points":100,"idempotency_key":"hundred"}`, "", 200)
	checkJSON(t, call("POST", "/api/completions", `{"name":"Za dużo","points":100.01,"idempotency_key":"over"}`, "", 400), `"code":"invalid_request"`)
	checkJSON(t, call("POST", "/api/completions", `{"name":"Ogromna","points":1e308,"idempotency_key":"huge"}`, "", 400), `"code":"invalid_request"`)
	checkJSON(t, call("PATCH", "/api/completions/"+painted, `{"completed_at":"`+date+`","name":"Pomalowałem drzwi","points":101}`, "", 400), `"code":"invalid_request"`)
	call("PATCH", "/api/completions/"+painted, `{"completed_at":"`+date+`","name":"Pomalowałem drzwi","points":2.5}`, "", 200)
	call("POST", "/api/tasks", "{}", "", 403)
	call("POST", "/api/tokens", "{}", "", 403)
	call("PUT", "/api/profile/locale", `{"locale":"en"}`, "", 403)
	call("PUT", "/api/household/preferences", `{"locale":"en"}`, "", 403)
	if body := call("GET", "/api/session", "", "", 200); strings.Contains(body, `"locale"`) {
		t.Fatal("Bearer session returned language preferences")
	}

	call("GET", "/api/tasks", "", memberID, 403)
	ui("DELETE", "/api/tokens/"+issued.ID, "", 200)
	call("GET", "/api/tasks", "", "", 401)
	var read, editor struct{ ID, Token string }
	if err := json.Unmarshal([]byte(ui("POST", "/api/tokens", `{"name":"Odczyt"}`, 200)), &read); err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal([]byte(ui("POST", "/api/tokens", `{"name":"Edycja","scopes":["catalog:write","goals:write"],"expires":"2099-12-01T10:00:00Z"}`, 200)), &editor); err != nil {
		t.Fatal(err)
	}
	listed := ui("GET", "/api/tokens", "", 200)
	if strings.Contains(listed, read.Token) || strings.Contains(listed, editor.Token) {
		t.Fatal("secret leaked in list")
	}
	checkJSON(t, listed, read.ID, editor.ID)
	token = read.Token
	checkJSON(t, call("GET", "/api/session", "", "", 200), ownerID)
	call("GET", "/api/weekly-goals/2026-11-30", "", "", 200)
	call("POST", "/api/completions", "{}", "", 403)
	call("PUT", "/api/weekly-goals/2026-11-30", "{}", "", 403)
	token = editor.Token
	category := idOf(t, call("POST", "/api/categories", `{"name":"Kwiaty","kind":"other"}`, "", 200))
	call("PATCH", "/api/categories/"+category, `{"icon":"leaf"}`, "", 200)
	call("GET", "/api/categories/"+category, "", "", 200)
	room := idOf(t, call("POST", "/api/rooms", `{"name":"Ogród"}`, "", 200))
	call("PATCH", "/api/rooms/"+room, `{"icon":"leaf"}`, "", 200)
	call("GET", "/api/rooms/"+room, "", "", 200)
	task := idOf(t, call("POST", "/api/tasks", `{"name":"Podlać","category":"`+category+`","room":"`+room+`","points":1}`, "", 200))
	call("PATCH", "/api/tasks/"+task, `{"is_active":false}`, "", 200)
	call("GET", "/api/tasks/"+task, "", "", 404)
	call("GET", "/api/tasks/"+task+"?all=true", "", "", 200)
	call("DELETE", "/api/categories/"+category, "", "", 200)
	call("PUT", "/api/weekly-goals/2026-11-30", `{"target_points":32}`, "", 200)
	call("POST", "/api/completions", "{}", "", 403)
	if _, err := db.Exec("UPDATE api_tokens SET expires='2000-01-01T00:00:00Z' WHERE id=?", editor.ID); err != nil {
		t.Fatal(err)
	}
	call("GET", "/api/scores", "", "", 401)
	token = strings.Repeat("a", 64)
	call("GET", "/api/tasks", "", "", 401)
	r, _ := http.NewRequest("GET", srv.URL+"/api/tasks", nil)
	r.Header.Set("Authorization", "Bearer "+token)
	res, err := owner.Do(r)
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	if res.StatusCode != 401 {
		t.Fatal("invalid Bearer fell back to session")
	}
	r, _ = http.NewRequest("PUT", srv.URL+"/api/tasks", nil)
	res, err = http.DefaultClient.Do(r)
	if err != nil {
		t.Fatal(err)
	}
	data, _ := io.ReadAll(res.Body)
	res.Body.Close()
	if res.StatusCode != 405 || !strings.Contains(res.Header.Get("Allow"), "POST") {
		t.Fatal("missing method contract")
	}
	checkJSON(t, string(data), `"code":"method_not_allowed"`)
	checkJSON(t, call("GET", "/api/unknown", "", "", 404), `"code":"not_found"`)
}
