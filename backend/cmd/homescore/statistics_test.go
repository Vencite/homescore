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

func TestCompletionStatisticsAndHistoryPages(t *testing.T) {
	db, err := database.Open(t.Context(), filepath.Join(t.TempDir(), "homescore.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	server := httptest.NewServer(handler(db, time.UTC, false, "", false))
	defer server.Close()
	owner := browser(t)
	admin := func(method, path, body string, status int) string {
		return request(t, owner, server.URL, method, path, body, status)
	}
	admin("POST", "/api/setup", `{"household":"Fixture","email":"a@example.test","name":"Owner","password":"owner-password"}`, 200)
	today := time.Now().UTC()
	date := today.Format(time.DateOnly)
	tomorrow := today.AddDate(0, 0, 1).Format(time.DateOnly)
	path := "/api/statistics?dateFrom=" + date + "&dateTo=" + tomorrow
	admin("GET", "/api/statistics?dateFrom="+tomorrow+"&dateTo="+date, "", 400)
	request(t, browser(t), server.URL, "GET", path, "", 401)
	category := idOf(t, admin("POST", "/api/categories", `{"name":"Kwiaty","kind":"other"}`, 200))
	for i := 1; i < 5; i++ {
		email := fmt.Sprintf("member%d@example.test", i)
		admin("POST", "/api/members", fmt.Sprintf(`{"email":%q,"name":"Member %d","password":"member-password"}`, email, i), 200)
		member := browser(t)
		request(t, member, server.URL, "POST", "/api/login", fmt.Sprintf(`{"email":%q,"password":"member-password"}`, email), 200)
		request(t, member, server.URL, "POST", "/api/completions",
			fmt.Sprintf(`{"name":"  Podlej  Kwiaty ","points":1.25,"category":%q,"idempotency_key":"member"}`, category), 200)
		request(t, member, server.URL, "GET", path, "", 200)
	}
	admin("POST", "/api/completions", fmt.Sprintf(`{"name":"podlej kwiaty","points":2.5,"category":%q,"idempotency_key":"owner"}`, category), 200)
	admin("POST", "/api/completions", fmt.Sprintf(`{"name":"Planned","points":10,"completed_at":%q,"idempotency_key":"planned"}`, tomorrow), 200)
	admin("DELETE", "/api/categories/"+category, "", 200)
	response := admin("GET", path+"&category="+category, "", 200)
	checkJSON(t, response, `"kind":"category"`, `"label":"Kwiaty"`, `"id":"one-off:podlej kwiaty"`, `"count":5`, `"points":7.5`)
	if strings.Count(response, `"kind":"member"`) != 5 || strings.Contains(response, "Planned") || strings.Contains(response, "@example.test") {
		t.Fatal("unexpected member aggregation or extra fields:", response)
	}
	if got := strings.TrimSpace(admin("GET", path+"&excludeCategory="+category+"&rank=points", "", 200)); got != "[]" {
		t.Fatalf("excluded category remained in aggregates: %s", got)
	}
	admin("GET", path+"&rank=unknown", "", 400)
	var token struct{ Token string }
	if err := json.Unmarshal([]byte(admin("POST", "/api/tokens", `{"name":"Read"}`, 200)), &token); err != nil || token.Token == "" {
		t.Fatal("expected read token", err)
	}
	req, err := http.NewRequest("GET", server.URL+path, nil)
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Authorization", "Bearer "+token.Token)
	denied, err := server.Client().Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer denied.Body.Close()
	if denied.StatusCode != 403 {
		t.Fatalf("read token received %d, want 403", denied.StatusCode)
	}

	list := func(path string) []struct{ ID string } {
		var result []struct{ ID string }
		if err := json.Unmarshal([]byte(admin("GET", path, "", 200)), &result); err != nil {
			t.Fatal(err)
		}
		return result
	}
	full := list("/api/completions")
	first := list("/api/completions?limit=2")
	second := list("/api/completions?limit=2&before=" + first[1].ID)
	if len(full) != 6 || len(first) != 2 || len(second) != 2 || second[0].ID != full[2].ID || second[1].ID != full[3].ID {
		t.Fatalf("pagination diverged from full list: %v %v %v", full, first, second)
	}
	admin("GET", "/api/completions?limit=101", "", 400)
	admin("GET", "/api/completions?before="+first[1].ID, "", 400)
	// Give more than a page of chores two completions each, but only one point
	// total. The higher-point existing one-off must still rank before them.
	_, err = db.ExecContext(t.Context(), `
		WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<202)
		INSERT INTO completions (id,user_id,completed_at,week_start,counts_toward_goal,points,task_name,room_name,room_icon,category,category_name,category_kind)
		SELECT 'rank-'||i,user_id,completed_at,week_start,1,0.5,'rank fixture '||((i-1)/2),'','','other','Other','other'
		FROM n CROSS JOIN (SELECT user_id,completed_at,week_start FROM completions WHERE completed_at=? LIMIT 1)`, date)
	if err != nil {
		t.Fatal(err)
	}
	// The larger set includes one-off names of a single hit worth more than
	// every two-hit entry. A count-first cap must not exclude that group.
	_, err = db.ExecContext(t.Context(), `
		INSERT INTO completions (id,user_id,completed_at,week_start,counts_toward_goal,points,task_name,room_name,room_icon,category,category_name,category_kind)
		SELECT 'rank-heavy',user_id,completed_at,week_start,1,90,'High value fixture','','','other','Other','other'
		FROM completions WHERE completed_at=? LIMIT 1`, date)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(admin("GET", path, "", 200), "High value fixture") {
		t.Fatal("default count ranking changed")
	}
	checkJSON(t, admin("GET", path+"&rank=points", "", 200), "High value fixture")

}
