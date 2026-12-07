package main

import (
	"bytes"
	"database/sql"
	"encoding/csv"
	"encoding/json"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"homescore/internal/database"
)

func expenseFixture(t *testing.T) (*sql.DB, *httptest.Server, *http.Client, func(*http.Client, string, string, string, int) string) {
	t.Helper()
	db, err := database.Open(t.Context(), filepath.Join(t.TempDir(), "house.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	server := httptest.NewServer(handler(db, time.FixedZone("fixture", 14*3600), false, "", false))
	t.Cleanup(server.Close)
	client := browser(t)
	call := func(c *http.Client, method, path, body string, status int) string {
		return request(t, c, server.URL, method, path, body, status)
	}
	call(client, "POST", "/api/setup", `{"household":"Fixture","email":"owner@example.test","name":"Owner","password":"owner-password","expense_currency":"EUR"}`, 200)
	return db, server, client, call
}

func expenseActor(t *testing.T, client *http.Client, host string) string {
	t.Helper()
	var info struct{ User struct{ ID string } }
	if err := json.Unmarshal([]byte(request(t, client, host, "GET", "/api/session", "", 200)), &info); err != nil {
		t.Fatal(err)
	}
	return info.User.ID
}

func expenseCSV(t *testing.T, client *http.Client, host string, raw []byte, endpoint, confirmation, mapping string, status int) string {
	t.Helper()
	var buffer bytes.Buffer
	writer := multipart.NewWriter(&buffer)
	file, err := writer.CreateFormFile("file", "fixture.csv")
	if err != nil {
		t.Fatal(err)
	}
	file.Write(raw)
	writer.WriteField("mapping", mapping)
	writer.WriteField("confirmation", confirmation)
	writer.Close()
	req, err := http.NewRequestWithContext(t.Context(), "POST", host+"/api/expenses/csv/"+endpoint, &buffer)
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Content-Type", writer.FormDataContentType())
	req.Header.Set("X-HomeScore-User", expenseActor(t, client, host))
	res, err := client.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	body, err := io.ReadAll(res.Body)
	if err != nil || res.StatusCode != status {
		t.Fatalf("%s: %d %v %s", endpoint, res.StatusCode, err, body)
	}
	return string(body)
}

func confirmation(t *testing.T, body string) string {
	t.Helper()
	var report struct{ Confirmation string }
	if err := json.Unmarshal([]byte(body), &report); err != nil || report.Confirmation == "" {
		t.Fatalf("missing confirmation: %s (%v)", body, err)
	}
	return report.Confirmation
}

func TestExpensesAndCSV(t *testing.T) {
	db, server, owner, call := expenseFixture(t)
	member := browser(t)
	ownerID := expenseActor(t, owner, server.URL)
	memberID := idOf(t, call(owner, "POST", "/api/members", `{"email":"member@example.test","name":"Member","password":"member-password"}`, 200))
	call(member, "POST", "/api/login", `{"email":"member@example.test","password":"member-password"}`, 200)
	const endpoint = "/api/expenses"
	call(member, "PUT", endpoint+"/currency", `{"currency":"PLN"}`, 403)
	call(owner, "PUT", endpoint+"/currency", `{"currency":"JPY"}`, 200)
	call(owner, "PUT", endpoint+"/currency", `{"currency":"EUR"}`, 200)
	quick := `{"amount_minor":1,"idempotency_key":"quick"}`
	saved := call(member, "POST", endpoint, quick, 200)
	today := time.Now().In(time.FixedZone("fixture", 14*3600)).Format(time.DateOnly)
	checkJSON(t, saved, `"title":""`, `"amount_minor":1`, `"currency":"EUR"`, fmt.Sprintf(`"date":%q`, today), fmt.Sprintf(`"payer_id":%q`, memberID), fmt.Sprintf(`"member_id":%q`, memberID))
	id := idOf(t, saved)
	replay := call(member, "POST", endpoint, quick, 200)
	if replay != saved {
		t.Fatal("creation replay changed")
	}
	call(member, "POST", endpoint, `{"amount_minor":3,"idempotency_key":"quick"}`, 409)
	for _, amount := range []string{"0", "-1", "1.2", "1000000000001"} {
		call(owner, "POST", endpoint, `{"amount_minor":`+amount+`,"idempotency_key":"invalid"}`, 400)
	}
	call(owner, "POST", endpoint, `{"amount_minor":3,"idempotency_key":"future","date":"2100-01-01"}`, 400)
	call(owner, "PUT", endpoint+"/currency", `{"currency":"PLN"}`, 409)
	category := idOf(t, call(owner, "POST", "/api/expense-categories", `{"name":"Groceries"}`, 200))
	split := fmt.Sprintf(`{"amount_minor":10001,"equal_members":[%q,%q],"idempotency_key":"split","title":"  Shop  ","category_id":%q,"note":"'=literal"}`, ownerID, memberID, category)
	divided := call(owner, "POST", endpoint, split, 200)
	splitID := idOf(t, divided)
	first := ownerID
	if memberID < ownerID {
		first = memberID
	}
	checkJSON(t, divided, `"title":"Shop"`, fmt.Sprintf(`"member_id":%q,"amount_minor":5001`, first))
	call(member, "POST", endpoint, fmt.Sprintf(`{"amount_minor":100,"allocations":[{"member_id":%q,"amount_minor":99}],"idempotency_key":"short"}`, ownerID), 400)
	call(member, "PATCH", endpoint+"/"+splitID, fmt.Sprintf(`{"revision":1,"title":"  ","allocations":[{"member_id":%q,"amount_minor":10001}]}`, memberID), 200)
	call(owner, "PATCH", endpoint+"/"+splitID, `{"revision":1,"title":"stale"}`, 409)
	call(owner, "DELETE", endpoint+"/"+splitID, `{"revision":1}`, 409)
	checkJSON(t, call(owner, "GET", endpoint+"/summary?participant="+memberID, "", 200), `"total_minor":10002`, `"allocated_minor":10002`, `"paid_minor":10001`)
	checkJSON(t, call(owner, "GET", endpoint+"?limit=1", "", 200), `"items":[{`, `"next":"`)
	call(owner, "DELETE", "/api/expense-categories/"+category, "", 200)
	checkJSON(t, call(owner, "PATCH", endpoint+"/"+splitID, `{"revision":2,"note":"'=literal"}`, 200), fmt.Sprintf(`"category_id":%q`, category))
	call(owner, "POST", endpoint, fmt.Sprintf(`{"amount_minor":44,"category_id":%q,"idempotency_key":"archive"}`, category), 400)

	exported := []byte(call(owner, "GET", endpoint+"/csv/export", "", 200))
	rows, err := csv.NewReader(bytes.NewReader(exported)).ReadAll()
	if err != nil || len(rows) != 3 || rows[1][2] != "" || rows[1][8] != "''=literal" {
		t.Fatalf("unexpected CSV: %s (%v)", exported, err)
	}
	existing := expenseCSV(t, owner, server.URL, exported, "preview", "", "", 200)
	checkJSON(t, existing, `"duplicates":2`, `"ready":0`)
	expenseCSV(t, owner, server.URL, exported, "import", confirmation(t, existing), "", 200)
	replacement := append([]string(nil), rows[2]...)
	replacement[0] = "foreign-fixture"
	replacement[2] = "'=formula"
	replacement[8] = "''a"
	replacement[7] = "Foreign category"
	var batch bytes.Buffer
	w := csv.NewWriter(&batch)
	w.Comma = ';'
	if err := w.WriteAll([][]string{rows[0], replacement}); err != nil {
		t.Fatal(err)
	}
	raw := append([]byte("\ufeff"), bytes.ReplaceAll(batch.Bytes(), []byte("0.01"), []byte("0,01"))...)
	mapping := `{"categories":{"Foreign category":{"name":"Imported category"}}}`
	missing := expenseCSV(t, owner, server.URL, raw, "preview", "", "", 200)
	checkJSON(t, missing, `"field":"category"`)
	preview := expenseCSV(t, owner, server.URL, raw, "preview", "", mapping, 200)
	key := confirmation(t, preview)
	expenseCSV(t, owner, server.URL, raw, "import", "wrong", mapping, 409)
	checkJSON(t, expenseCSV(t, owner, server.URL, raw, "import", key, mapping, 200), `"created":1`)
	checkJSON(t, expenseCSV(t, owner, server.URL, raw, "import", key, mapping, 200), `"duplicates":1`)
	checkJSON(t, call(owner, "GET", endpoint+"?q=formula", "", 200), `"title":"=formula"`, `"note":"'a"`)
	expenseCSV(t, owner, server.URL, []byte("invalid\n"), "preview", "", "", 400)
	expenseCSV(t, owner, server.URL, bytes.Repeat([]byte("x"), (2<<20)+1), "preview", "", "", 400)
	call(owner, "DELETE", "/api/members/"+memberID, "", 200)
	call(owner, "PATCH", endpoint+"/"+id, `{"revision":1,"title":"Historical"}`, 200)
	call(owner, "POST", endpoint, fmt.Sprintf(`{"amount_minor":44,"payer_id":%q,"idempotency_key":"inactive"}`, memberID), 400)
	call(owner, "DELETE", endpoint+"/"+id, `{"revision":2}`, 200)
	call(owner, "POST", endpoint, quick, 200) // same key in a different actor namespace
	checkJSON(t, call(owner, "GET", endpoint+"/summary", "", 200), `"total_minor":10003`)
	var reset struct{ Token string }
	if err = json.Unmarshal([]byte(call(owner, "POST", "/api/catalog/deletion/preview", `{"scope":"tasks"}`, 200)), &reset); err != nil || reset.Token == "" {
		t.Fatal("missing catalogue reset token", err)
	}
	call(owner, "POST", "/api/catalog/deletion/apply", fmt.Sprintf(`{"scope":"tasks","token":%q}`, reset.Token), 200)
	checkJSON(t, call(owner, "GET", endpoint+"/summary", "", 200), `"total_minor":10003`)
	backup := filepath.Join(t.TempDir(), "backup.sqlite")
	restored := filepath.Join(t.TempDir(), "restored.sqlite")
	if err = database.Backup(t.Context(), db, backup); err != nil {
		t.Fatal(err)
	}
	if err = database.Restore(t.Context(), restored, backup); err != nil {
		t.Fatal(err)
	}
	copy, err := database.Open(t.Context(), restored)
	if err != nil {
		t.Fatal(err)
	}
	defer copy.Close()
	var total int64
	if err = copy.QueryRow("SELECT SUM(amount_minor) FROM expenses").Scan(&total); err != nil || total != 10003 {
		t.Fatal(total, err)
	}
}

func TestExpenseAuthorizationAndDeletedRetry(t *testing.T) {
	_, server, owner, call := expenseFixture(t)
	const path = "/api/expenses"
	payload := `{"amount_minor":1,"idempotency_key":"delete"}`
	id := idOf(t, call(owner, "POST", path, payload, 200))
	call(owner, "DELETE", path+"/"+id, `{"revision":1}`, 200)
	call(owner, "POST", path, payload, 404)
	call(owner, "PUT", path+"/currency", `{"currency":"PLN"}`, 409)
	call(owner, "POST", "/api/tokens", `{"name":"write only","scopes":["expenses:write"]}`, 400)
	token := func(scopes string) string {
		var result struct{ Token string }
		body := call(owner, "POST", "/api/tokens", `{"name":"fixture","scopes":`+scopes+`}`, 200)
		if err := json.Unmarshal([]byte(body), &result); err != nil || result.Token == "" {
			t.Fatal("missing token", err)
		}
		return result.Token
	}
	expect := func(method, path, body, bearer, actor string, status int) {
		req, err := http.NewRequestWithContext(t.Context(), method, server.URL+path, strings.NewReader(body))
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("Content-Type", "application/json")
		if bearer != "" {
			req.Header.Set("Authorization", "Bearer "+bearer)
		}
		if actor != "" {
			req.Header.Set("X-HomeScore-User", actor)
		}
		res, err := owner.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		if res.StatusCode != status {
			body, _ := io.ReadAll(res.Body)
			t.Fatalf("%s %s: %d != %d %s", method, path, res.StatusCode, status, body)
		}
	}
	generic, read, write := token(`[]`), token(`["expenses:read"]`), token(`["expenses:read","expenses:write"]`)
	expect("GET", path, "", generic, "", 403)
	expect("GET", path+"/csv/export", "", generic, "", 403)
	expect("POST", path, payload, read, "", 403)
	expect("GET", path, "", read, "", 200)
	expect("PUT", path+"/currency", `{"currency":"EUR"}`, write, "", 403)
	expect("POST", path, `{"amount_minor":1,"idempotency_key":"scoped"}`, write, "", 200)
	expect("POST", path, payload, "", "other-actor", 412)
}

func TestExpenseLocationLifecycleAndCSV(t *testing.T) {
	_, server, owner, call := expenseFixture(t)
	const path = "/api/expenses"
	const location = `{"place_label":"=Market","latitude":52.229712,"longitude":21.012234,"accuracy_m":32.5,"captured_at":"2026-01-01T10:00:00+01:00"}`
	payload := `{"amount_minor":4200,"idempotency_key":"position","location":` + location + `}`
	response := call(owner, "POST", path, payload, 200)
	id := idOf(t, response)
	checkJSON(t, response, `"latitude":52.2297`, `"longitude":21.0122`, `"accuracy_m":33`, `"captured_at":"2026-01-01T09:00:00Z"`)
	for _, bad := range []string{
		`{"latitude":1}`, `{"latitude":91,"longitude":30,"captured_at":"2026-01-01T10:00:00Z"}`,
		`{"latitude":1,"longitude":2,"accuracy_m":-1,"captured_at":"2026-01-01T10:00:00Z"}`,
		`{"latitude":1,"longitude":2,"captured_at":"invalid"}`, `{"provider":"other"}`,
	} {
		call(owner, "POST", path, `{"amount_minor":1,"idempotency_key":"invalid-loc","location":`+bad+`}`, 400)
	}
	checkJSON(t, call(owner, "PATCH", path+"/"+id, `{"revision":1,"note":"retains position"}`, 200), `"latitude":52.2297`)
	normal := call(owner, "GET", path+"/csv/export", "", 200)
	if strings.Contains(normal, "latitude") || strings.Contains(normal, "Market") {
		t.Fatal("default CSV exposed location")
	}
	preview := expenseCSV(t, owner, server.URL, []byte(normal), "preview", "", "", 200)
	checkJSON(t, preview, `"duplicates":1`)
	explicit := call(owner, "GET", path+"/csv/export?includeLocation=true", "", 200)
	checkJSON(t, explicit, "place_label,latitude,longitude", "'=Market,52.2297,21.0122")
	rows, err := csv.NewReader(strings.NewReader(explicit)).ReadAll()
	if err != nil {
		t.Fatal(err)
	}
	rows[1][0] = "new-location"
	var b bytes.Buffer
	writer := csv.NewWriter(&b)
	if err = writer.WriteAll(rows); err != nil {
		t.Fatal(err)
	}
	preview = expenseCSV(t, owner, server.URL, b.Bytes(), "preview", "", "", 200)
	checkJSON(t, expenseCSV(t, owner, server.URL, b.Bytes(), "import", confirmation(t, preview), "", 200), `"created":1`)
	checkJSON(t, call(owner, "GET", path, "", 200), `"place_label":"=Market"`, `"latitude":52.2297`)
	call(owner, "PATCH", path+"/"+id, `{"revision":2,"location":null}`, 200)
	for _, result := range []string{call(owner, "GET", path+"/"+id, "", 200), call(owner, "POST", path, payload, 200)} {
		if strings.Contains(result, "latitude") {
			t.Fatal("removed location leaked through API")
		}
	}
	place := call(owner, "POST", path, `{"amount_minor":1,"idempotency_key":"place","location":{"place_label":"  Shop  "}}`, 200)
	checkJSON(t, place, `"location":{"place_label":"Shop"}`)
}

func TestExpenseConcurrentRetry(t *testing.T) {
	db, _, client, call := expenseFixture(t)
	t.Run("writers", func(t *testing.T) {
		for i := range 4 {
			t.Run(fmt.Sprint(i), func(t *testing.T) {
				t.Parallel()
				call(client, "POST", "/api/expenses", `{"amount_minor":101,"idempotency_key":"concurrent"}`, 200)
			})
		}
	})
	var count, total int
	if err := db.QueryRow("SELECT COUNT(*), SUM(amount_minor) FROM expenses").Scan(&count, &total); err != nil || count != 1 || total != 101 {
		t.Fatalf("unexpected concurrent replay result: count=%d total=%d err=%v", count, total, err)
	}
}
