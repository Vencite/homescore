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

func TestCompletionFilterSnapshots(t *testing.T) {
	db, err := database.Open(t.Context(), filepath.Join(t.TempDir(), "history.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	server := httptest.NewServer(handler(db, time.UTC, false, "", false))
	defer server.Close()
	client := browser(t)
	req := func(method, path, body string, status int) string {
		t.Helper()
		return request(t, client, server.URL, method, path, body, status)
	}
	actor := idOf(t, req("POST", "/api/setup", `{"household":"Fixture","email":"a@example.test","name":"Owner","password":"owner-password"}`, 200))
	const filterPath = "/api/completions/filters"
	checkJSON(t, req("GET", filterPath, "", 200), `"rooms":[]`, `"categories":[]`)
	room := idOf(t, req("POST", "/api/rooms", `{"name":"Old room","icon":"sofa"}`, 200))
	category := idOf(t, req("POST", "/api/categories", `{"name":"Old category","kind":"other"}`, 200))
	log := func(key string) string {
		return idOf(t, req("POST", "/api/completions", fmt.Sprintf(`{"name":"One-off","points":2,"room":%q,"category":%q,"idempotency_key":%q}`, room, category, key), 200))
	}
	first := log("old")
	req("PATCH", "/api/rooms/"+room, `{"name":"Renamed room","icon":"mdi:sofa"}`, 200)
	req("PATCH", "/api/categories/"+category, `{"name":"Renamed category","kind":"cooking"}`, 200)
	log("renamed")
	req("DELETE", "/api/rooms/"+room, "", 200)
	req("DELETE", "/api/categories/"+category, "", 200)
	newRoom := idOf(t, req("POST", "/api/rooms", `{"name":"Renamed room"}`, 200))
	newCategory := idOf(t, req("POST", "/api/categories", `{"name":"Renamed category","kind":"other"}`, 200))
	req("POST", "/api/completions", `{"name":"Newer journal row","points":2,"idempotency_key":"newer"}`, 200)
	if strings.Contains(req("GET", "/api/completions?limit=1", "", 200), room) {
		t.Fatal("snapshot fixture still appears on the first journal page")
	}
	filters := req("GET", filterPath, "", 200)
	checkJSON(t, filters, room, category, `"name":"Renamed room"`, `"name":"Renamed category"`, `"icon":"mdi:sofa"`, `"kind":"cooking"`)
	if strings.Contains(filters, newRoom) || strings.Contains(filters, newCategory) {
		t.Fatal("unlogged replacement leaked into snapshot options")
	}
	checkJSON(t, req("GET", "/api/completions?room="+room+"&category="+category, "", 200), first, `"name":"Old room"`, `"name":"Old category"`)
	if strings.Contains(req("GET", "/api/rooms?all=true", "", 200), room) || strings.Contains(req("GET", "/api/categories?all=true", "", 200), category) {
		t.Fatal("deleted reference returned as a live option")
	}
	var issued struct{ Token string }
	if err := json.Unmarshal([]byte(req("POST", "/api/tokens", `{"name":"Fixture","scopes":["read"]}`, 200)), &issued); err != nil {
		t.Fatal(err)
	}
	catalogueRequest(t, server.URL, http.DefaultClient, "GET", filterPath, "", actor, issued.Token, "", 403)
}
