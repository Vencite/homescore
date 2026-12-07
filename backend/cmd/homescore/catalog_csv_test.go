package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"homescore/internal/database"
)

func TestCatalogueCSV(t *testing.T) {
	db, err := database.Open(t.Context(), filepath.Join(t.TempDir(), "catalogue.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	srv := httptest.NewServer(handler(db, time.UTC, false, "", false))
	defer srv.Close()
	owner := browser(t)
	ui := func(m, p, b string, code int) string { return request(t, owner, srv.URL, m, p, b, code) }
	actor := idOf(t, ui("POST", "/api/setup", `{"household":"Fixture","email":"a@example.test","name":"A","password":"owner-password"}`, 200))
	member := browser(t)
	memberID := idOf(t, ui("POST", "/api/members", `{"email":"b@example.test","name":"B","password":"member-password"}`, 200))
	request(t, member, srv.URL, "POST", "/api/login", `{"email":"b@example.test","password":"member-password"}`, 200)
	token := func(body string) string {
		var result struct{ Token string }
		if err := json.Unmarshal([]byte(ui("POST", "/api/tokens", body, 200)), &result); err != nil {
			t.Fatal(err)
		}
		return result.Token
	}
	read := token(`{"name":"read"}`)
	writer := token(`{"name":"writer","scopes":["catalog:write"]}`)
	base := "/api/tasks/csv"
	targetURL := srv.URL
	call := func(client *http.Client, path, file, confirmation, mapping, user, bearer, origin string) (int, string, error) {
		method, contentType := "GET", ""
		var data bytes.Buffer
		if file != "" {
			method = "POST"
			w := multipart.NewWriter(&data)
			contentType = w.FormDataContentType()
			f, err := w.CreateFormFile("file", "private-fixture.csv")
			if err != nil {
				return 0, "", err
			}
			_, _ = io.WriteString(f, file)
			_ = w.WriteField("mapping", mapping)
			_ = w.WriteField("confirmation", confirmation)
			_ = w.Close()
		}
		r, err := http.NewRequest(method, targetURL+base+path, &data)
		if err != nil {
			return 0, "", err
		}
		r.Header.Set("Content-Type", contentType)
		r.Header.Set("X-HomeScore-User", user)
		if bearer != "" {
			r.Header.Set("Authorization", "Bearer "+bearer)
		}
		if origin != "" {
			r.Header.Set("Origin", origin)
		}
		res, err := client.Do(r)
		if err != nil {
			return 0, "", err
		}
		defer res.Body.Close()
		body, err := io.ReadAll(res.Body)
		return res.StatusCode, string(body), err
	}
	check := func(client *http.Client, path, file, confirmation, mapping, user, bearer, origin string, status int, want ...string) string {
		t.Helper()
		code, body, err := call(client, path, file, confirmation, mapping, user, bearer, origin)
		if err != nil || code != status {
			t.Fatalf("%s: %d != %d, %v\n%s", path, code, status, err, body)
		}
		for _, value := range want {
			if !strings.Contains(body, value) {
				t.Fatalf("%s missing %q in %s", path, value, body)
			}
		}
		return body
	}
	preview := func(file, mapping string, want ...string) string {
		t.Helper()
		body := check(member, "/preview", file, "", mapping, memberID, "", "", 200, want...)
		var result struct{ Confirmation string }
		if err := json.Unmarshal([]byte(body), &result); err != nil {
			t.Fatal(err)
		}
		return result.Confirmation
	}
	count := func(want int) {
		t.Helper()
		var got int
		if err := db.QueryRow("SELECT count(*) FROM tasks").Scan(&got); err != nil || got != want {
			t.Fatalf("tasks=%d want %d: %v", got, want, err)
		}
	}

	template := check(member, "?template=true", "", "", "", "", "", "", 200, "\ufeffhomescore_csv_v1", "Water plants")
	check(http.DefaultClient, "", "", "", "", "", "", "", 401)
	check(http.DefaultClient, "", "", "", "", "", read, "", 200, "\ufeff")
	check(http.DefaultClient, "", "", "", "", "", writer, "", 200)
	check(http.DefaultClient, "/preview", template, "", "", "", read, "", 403)
	check(http.DefaultClient, "/preview", template, "", "", memberID, writer, "", 403)
	check(member, "/preview", template, "", "", actor, "", "", 412)
	check(member, "/import", template, "", "", memberID, "", "https://example.invalid", 403)
	check(http.DefaultClient, "/preview", template, "", "", "", writer, "", 200, `"new":1`)
	count(0)
	check(member, "/import", template, "", "", memberID, "", "", 409, "csv_changed")
	count(0)

	ref := idOf(t, ui("POST", "/api/rooms", `{"name":"=Warsztat"}`, 200))
	category := idOf(t, ui("POST", "/api/categories", `{"name":"Sprzątanie","kind":"cleaning"}`, 200))
	archived := idOf(t, ui("POST", "/api/tasks", fmt.Sprintf(`{"name":"'Żółć","category":%q,"room":%q,"points":2.75,"description":"=opis\n\"cytat\", ś","aliases":"@alias","task_type":"seasonal","cadence_type":"on_demand","needs_done":true,"priority":8,"min_gap_days":5,"estimated_minutes":15,"counts_toward_weekly_goal":false,"is_active":false}`, category, ref), 200))
	log := idOf(t, ui("POST", "/api/completions", `{"name":"Synthetic snapshot","points":2,"idempotency_key":"csv-test"}`, 200))
	snapshot := ui("GET", "/api/completions/"+log, "", 200)
	active := check(member, "", "", "", "", "", "", "", 200, "homescore_csv_v1")
	if strings.Contains(active, "Żółć") {
		t.Fatal("default export included archived task")
	}
	exported := check(member, "?all=true", "", "", "", "", "", "", 200, "''Żółć", "'=Warsztat", "'=opis", "'@alias", "2.75", ",named")
	if got := preview(exported, "", `"skipped":1`, `"invalid":0`); got == "" {
		t.Fatal("archived custom task did not round-trip")
	}
	count(1)

	pl := "\ufeffname;category;room;points;description\r\nMycie;Sprzątanie;Nie ma;2,25;\"linia 1; \"\"cytat\"\"\r\nlinia 2\"\r\nMycie;Sprzątanie;Nie ma;2,25;\"linia 1; \"\"cytat\"\"\r\nlinia 2\""
	preview(pl, "", "reference_ambiguous", "reference_missing")
	mapping := fmt.Sprintf(`{"category":{"Sprzątanie":%q},"room":{"Nie ma":%q}}`, category, ref)
	confirm := preview(pl, mapping, `"new":1`, `"skipped":1`, `"invalid":0`)
	count(1)
	check(member, "/import", pl+"\n", confirm, mapping, memberID, "", "", 409, "csv_changed")
	count(1)

	var wg sync.WaitGroup
	results := make(chan string, 2)
	for range 2 {
		wg.Go(func() {
			code, body, err := call(member, "/import", pl, confirm, mapping, memberID, "", "")
			results <- fmt.Sprintf("%d:%s:%v", code, strings.TrimSpace(body), err)
		})
	}
	wg.Wait()
	close(results)
	got := map[string]bool{}
	for result := range results {
		got[result] = true
	}
	if !got[`200:{"created":1,"skipped":1}:<nil>`] || !got[`200:{"created":0,"skipped":2}:<nil>`] {
		t.Fatal(got)
	}
	count(2)

	preview("name,category,points\nMycie,Other,5\n\"bad", "", "malformed")
	preview("name,category,points,points\nAny,Other,1,1", "", "header")
	check(member, "/preview", "name,category,points\n"+strings.Repeat("x", 2<<20), "", "", memberID, "", "", 413, "csv_size")
	conflict := "name,category,room,points\nMycie,Sprzątanie,=Warsztat,3"
	conflictMap := fmt.Sprintf(`{"category":{"Sprzątanie":%q}}`, category)
	preview(conflict, conflictMap, "duplicate_conflict")
	check(member, "/import", conflict, confirm, conflictMap, memberID, "", "", 409, "csv_invalid")
	ui("POST", "/api/tasks", fmt.Sprintf(`{"name":"mycie","category":%q,"room":%q,"points":2.25}`, category, ref), 200)
	preview(pl, mapping, "duplicate_ambiguous")
	ui("PATCH", "/api/rooms/"+ref, `{"is_active":false}`, 200)
	preview(pl, mapping, "reference_inactive")
	count(3)

	file := "name,category,points\nOne,Other,1\nTwo,Other,2"
	confirm = preview(file, "", `"new":2`)
	if _, err := db.Exec(`CREATE TRIGGER reject_csv_fixture BEFORE INSERT ON tasks WHEN NEW.name='Two' BEGIN SELECT RAISE(ABORT,'fixture'); END`); err != nil {
		t.Fatal(err)
	}
	check(member, "/import", file, confirm, "", memberID, "", "", 400)
	count(3)
	if after := ui("GET", "/api/completions/"+log, "", 200); after != snapshot {
		t.Fatal("history changed")
	}
	checkJSON(t, ui("GET", "/api/tasks/"+archived+"?all=true", "", 200), "'Żółć", `"points":2.75`)

	targetDB, err := database.Open(t.Context(), filepath.Join(t.TempDir(), "target.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer targetDB.Close()
	target := httptest.NewServer(handler(targetDB, time.UTC, false, "", false))
	defer target.Close()
	targetURL = target.URL
	destination := browser(t)
	destActor := idOf(t, request(t, destination, target.URL, "POST", "/api/setup",
		`{"household":"New house","email":"new@example.test","name":"New owner","password":"owner-password"}`, 200))
	request(t, destination, target.URL, "POST", "/api/rooms", `{"name":"=Warsztat"}`, 200)
	request(t, destination, target.URL, "POST", "/api/categories", `{"name":"Sprzątanie","kind":"cleaning"}`, 200)
	var portable struct{ Confirmation string }
	body := check(destination, "/preview", exported, "", "", destActor, "", "", 200, `"new":1`)
	if err := json.Unmarshal([]byte(body), &portable); err != nil {
		t.Fatal(err)
	}
	check(destination, "/import", exported, portable.Confirmation, "", destActor, "", "", 200, `"created":1`)
	if got := check(destination, "?all=true", "", "", "", "", "", "", 200); got != exported {
		t.Fatalf("CSV changed when moved to a new household:\n%s\n%s", exported, got)
	}
}
