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
	"testing"
	"time"

	"homescore/internal/database"
)

func TestCatalogueDeletion(t *testing.T) {
	for _, scope := range []string{"tasks", "rooms", "categories", "all"} {
		t.Run(scope, func(t *testing.T) {
			ctx := t.Context()
			dir := t.TempDir()
			db, err := database.Open(ctx, filepath.Join(dir, "catalogue.sqlite"))
			if err != nil {
				t.Fatal(err)
			}
			defer db.Close()
			server := httptest.NewServer(handler(db, time.UTC, false, "", false))
			defer server.Close()
			owner, member := browser(t), browser(t)
			req := func(method, path, body string, status int) string {
				t.Helper()
				return request(t, owner, server.URL, method, path, body, status)
			}
			exec := func(statement string, args ...any) {
				t.Helper()
				if _, err := db.ExecContext(ctx, statement, args...); err != nil {
					t.Fatal(err)
				}
			}
			count := func(query string, want int) {
				t.Helper()
				var actual int
				if err := db.QueryRowContext(ctx, query).Scan(&actual); err != nil || actual != want {
					t.Fatalf("%s: got %d, want %d (%v)", query, actual, want, err)
				}
			}
			actor := idOf(t, req("POST", "/api/setup", `{"household":"Fixture","email":"a@example.test","name":"Owner","password":"owner-password"}`, 200))
			memberID := idOf(t, req("POST", "/api/members", `{"email":"b@example.test","name":"Member","password":"member-password"}`, 200))
			request(t, member, server.URL, "POST", "/api/login", `{"email":"b@example.test","password":"member-password"}`, 200)
			room := idOf(t, req("POST", "/api/rooms", `{"name":"Fixture room","icon":"mdi:sofa"}`, 200))
			req("POST", "/api/rooms", `{"name":"Disabled room","is_active":false}`, 200)
			req("POST", "/api/categories", `{"name":"Disabled custom","kind":"other","is_active":false}`, 200)
			task := idOf(t, req("POST", "/api/tasks", fmt.Sprintf(`{"name":"Fixture task","room":%q,"category":"cleaning","points":2.5,"estimated_minutes":20}`, room), 200))
			child := idOf(t, req("POST", "/api/tasks", `{"name":"Fixture child","category":"other","points":1}`, 200))
			req("POST", "/api/tasks", `{"name":"Archived","category":"other","points":1,"is_active":false}`, 200)
			req("PATCH", "/api/tasks/"+task, fmt.Sprintf(`{"covers":[%q]}`, child), 200)
			reminder := func(key string) string {
				return idOf(t, req("POST", "/api/reminders", fmt.Sprintf(`{"recipient":%q,"kind":"catalogue","task":%q,"idempotency_key":%q}`, memberID, task, key), 200))
			}
			pending, linked := reminder("pending"), reminder("linked")
			actualBody := fmt.Sprintf(`{"task":%q,"reminder":%q,"idempotency_key":"actual"}`, task, linked)
			actual := idOf(t, request(t, member, server.URL, "POST", "/api/completions", actualBody, 200))
			tomorrow := time.Now().UTC().AddDate(0, 0, 1).Format(time.DateOnly)
			planned := idOf(t, req("POST", "/api/completions", fmt.Sprintf(`{"task":%q,"idempotency_key":"planned","completed_at":%q}`, task, tomorrow), 200))
			req("PUT", "/api/household/preferences", `{"category":"cleaning"}`, 200)
			today := time.Now().UTC().Format(time.DateOnly)
			statsPath := "/api/statistics?room=" + room + "&category=cleaning&dateFrom=" + today + "&dateTo=" + today
			stats := req("GET", statsPath, "", 200)
			checkJSON(t, stats, "Fixture task", "2.5")
			csv := req("GET", "/api/tasks/csv?all=true", "", 200)

			base := "/api/catalog/deletion/"
			body := fmt.Sprintf(`{"scope":%q}`, scope)
			tokenFrom := func(value string) string {
				t.Helper()
				var preview struct{ Token string }
				if err := json.Unmarshal([]byte(value), &preview); err != nil || len(preview.Token) != 64 {
					t.Fatalf("invalid preview: %s (%v)", value, err)
				}
				return preview.Token
			}
			confirm := func(value string) string {
				return fmt.Sprintf(`{"scope":%q,"token":%q}`, scope, tokenFrom(value))
			}
			preview := req("POST", base+"preview", body, 200)
			request(t, member, server.URL, "POST", base+"preview", body, 403)
			request(t, member, server.URL, "POST", base+"apply", confirm(preview), 403)

			if scope == "all" {
				var issued struct{ Token string }
				for _, fixture := range []struct {
					scopes, token string
					status        int
				}{
					{`["read"]`, "", 403}, {`["catalog:write"]`, "", 200}, {"", strings.Repeat("x", 64), 401},
				} {
					token := fixture.token
					if token == "" {
						if err := json.Unmarshal([]byte(req("POST", "/api/tokens", `{"name":"Fixture","scopes":`+fixture.scopes+`}`, 200)), &issued); err != nil {
							t.Fatal(err)
						}
						token = issued.Token
					}
					call := func(method, path, body, user string, status int) string {
						return catalogueRequest(t, server.URL, http.DefaultClient, method, path, body, user, token, "", status)
					}
					denied := 403
					if fixture.status == 401 {
						denied = 401
					}
					call("POST", base+"preview", body, actor, denied)
					if fixture.status != 401 {
						call("POST", base+"apply", confirm(preview), actor, 403)
					}
					patch := call("PATCH", "/api/categories/pets", `{"name":"Renamed pets","icon":"mdi:cat","sort_order":9}`, actor, fixture.status)
					if fixture.status == 200 {
						checkJSON(t, patch, `"name":"Renamed pets"`, `"icon":"mdi:cat"`, `"sort_order":9`)
						checkJSON(t, call("PATCH", "/api/categories/pets", `{"kind":"cooking"}`, actor, 409), "catalogue_protected")
						checkJSON(t, call("PATCH", "/api/categories/other", `{"is_active":false}`, actor, 409), "catalogue_protected")
						checkJSON(t, call("DELETE", "/api/categories/other", "", actor, 404), "catalogue_protected")
						call("DELETE", "/api/categories/pets", "", actor, 200)
						custom := idOf(t, req("POST", "/api/categories", `{"name":"Custom","kind":"other"}`, 200))
						call("PATCH", "/api/categories/"+custom, `{"kind":"cooking"}`, actor, 200)
						call("DELETE", "/api/categories/"+custom, "", actor, 200)
						singleRoom := idOf(t, req("POST", "/api/rooms", `{"name":"Single room"}`, 200))
						singleTask := idOf(t, req("POST", "/api/tasks", fmt.Sprintf(`{"name":"Single","points":1,"category":"other","room":%q}`, singleRoom), 200))
						call("DELETE", "/api/rooms/"+singleRoom, "", memberID, 403)
						call("DELETE", "/api/rooms/"+singleRoom, "", actor, 200)
						checkJSON(t, req("GET", "/api/tasks/"+singleTask, "", 200), `"room":""`)
						call("DELETE", "/api/tasks/"+singleTask, "", actor, 200)
						call("DELETE", "/api/tasks/"+singleTask, "", actor, 404)
					}
				}
				catalogueRequest(t, server.URL, owner, "POST", base+"preview", body, memberID, "", "", 412)
				catalogueRequest(t, server.URL, owner, "POST", base+"apply", confirm(preview), actor, "", "https://other.example.test", 403)
				preview = req("POST", base+"preview", body, 200)
				checkJSON(t, req("POST", base+"apply", `{"scope":"rooms","token":"`+tokenFrom(preview)+`"}`, 409), "catalogue_preview_stale")
			}
			checkJSON(t, req("POST", base+"apply", fmt.Sprintf(`{"scope":%q,"token":"tampered"}`, scope), 409), "catalogue_preview_stale")
			req("PATCH", "/api/tasks/"+task, `{"description":"Edited after preview"}`, 200)
			checkJSON(t, req("POST", base+"apply", confirm(preview), 409), "catalogue_preview_stale")
			req("GET", "/api/tasks/"+task, "", 200)

			preview = req("POST", base+"preview", body, 200)
			if scope == "all" {
				backup := filepath.Join(dir, "before.sqlite")
				if err := database.Backup(ctx, db, backup); err != nil {
					t.Fatal(err)
				}
				restored := filepath.Join(dir, "restored.sqlite")
				if err := database.Restore(ctx, restored, backup); err != nil {
					t.Fatal(err)
				}
				restoredDB, err := database.Open(ctx, restored)
				if err != nil {
					t.Fatal(err)
				}
				defer restoredDB.Close()
				var restoredTasks int
				if err := restoredDB.QueryRowContext(ctx, "SELECT count(*) FROM tasks WHERE NOT deleted").Scan(&restoredTasks); err != nil || restoredTasks != 3 {
					t.Fatalf("restore has %d live tasks: %v", restoredTasks, err)
				}
				exec(`CREATE TRIGGER reject_reset BEFORE UPDATE OF deleted ON rooms BEGIN SELECT RAISE(ABORT,'fixture failure'); END`)
				req("POST", base+"apply", confirm(preview), 400)
				count("SELECT count(*) FROM tasks WHERE NOT deleted", 3)
				count("SELECT count(*) FROM reminders WHERE status='pending'", 1)
				count("SELECT count(*) FROM task_coverage", 1)
				exec("DROP TRIGGER reject_reset")
			}
			result := req("POST", base+"apply", confirm(preview), 200)
			req("POST", base+"apply", confirm(preview), 409)
			empty := req("POST", base+"preview", body, 200)
			checkJSON(t, empty, `"tasks":0`, `"rooms":0`, `"categories":0`)
			req("POST", base+"apply", confirm(empty), 200)
			if req("GET", statsPath, "", 200) != stats {
				t.Fatal("historical statistics changed")
			}
			count("SELECT count(*) FROM pragma_foreign_key_check", 0)
			count("SELECT count(*) FROM completions", 2)
			count("SELECT count(*) FROM completion_coverage", 2)
			count("SELECT count(*) FROM users", 2)
			checkJSON(t, req("GET", "/api/completions/"+planned, "", 200), task, `"planned":true`, "Fixture room")
			if scope == "rooms" || scope == "all" {
				req("GET", "/api/rooms/"+room+"?all=true", "", 404)
				req("POST", "/api/tasks", fmt.Sprintf(`{"name":"Invalid room","points":1,"category":"other","room":%q}`, room), 400)
				checkJSON(t, result, `"rooms":2`, `"disabled_rooms":1`)
			}
			if scope == "rooms" {
				checkJSON(t, req("GET", "/api/tasks/"+task, "", 200), `"room":""`)
				checkJSON(t, result, `"detached_tasks":1`)
			}
			if scope == "categories" || scope == "all" {
				checkJSON(t, result, `"disabled_categories":1`, `"cleared_exclusion":1`)
				req("GET", "/api/categories/cleaning?all=true", "", 404)
				req("GET", "/api/categories/other", "", 200)
			}
			if scope == "categories" {
				checkJSON(t, req("GET", "/api/tasks/"+task, "", 200), `"category":"other"`)
				checkJSON(t, result, `"recategorized_tasks":1`)
			}
			if scope == "tasks" || scope == "all" {
				checkJSON(t, result, `"tasks":3`, `"archived_tasks":1`, `"cancelled_reminders":1`, `"coverage_links":1`)
				req("GET", "/api/tasks/"+task+"?all=true", "", 404)
				req("PATCH", "/api/tasks/"+task, `{"is_active":true}`, 404)
				req("POST", "/api/completions", fmt.Sprintf(`{"task":%q,"idempotency_key":"new"}`, task), 409)
				if got := idOf(t, request(t, member, server.URL, "POST", "/api/completions", actualBody, 200)); got != actual {
					t.Fatal("old completion did not replay")
				}
				checkJSON(t, req("GET", "/api/reminders/"+pending, "", 200), "catalog_task_deleted", `"status":"cancelled"`)
				checkJSON(t, req("GET", "/api/reminders/"+linked, "", 200), `"status":"done"`)
				req("PATCH", "/api/completions/"+planned, fmt.Sprintf(`{"completed_at":%q,"note":"Preserved"}`, tomorrow), 200)
				request(t, member, server.URL, "DELETE", "/api/completions/"+actual, "", 200)
				checkJSON(t, req("GET", "/api/reminders/"+linked, "", 200), "catalog_task_deleted", `"status":"cancelled"`)
				count("SELECT count(*) FROM task_coverage", 0)
			}
			if scope == "all" {
				checkJSON(t, req("GET", "/api/tasks?all=true", "", 200), "[]")
				req("GET", "/api/recommendations", "", 200)
				req("POST", "/api/tasks", `{"name":"New after reset","points":1,"category":"other"}`, 200)
				req("POST", base+"apply", confirm(empty), 409)
				fresh := req("POST", base+"preview", body, 200)
				verifyConcurrentApply(t, owner, server.URL+base+"apply", actor, confirm(fresh))
				reimportCatalogue(t, owner, server.URL, actor, csv)
				checkJSON(t, req("GET", "/api/tasks?all=true", "", 200), "Fixture task", "Fixture room", "Archived")
				if strings.Contains(req("GET", "/api/tasks?all=true", "", 200), task) {
					t.Fatal("reimport resurrected the historical task ID")
				}
				count("SELECT count(*) FROM pragma_foreign_key_check", 0)
			}
		})
	}
}

func verifyConcurrentApply(t *testing.T, client *http.Client, url, actor, body string) {
	t.Helper()
	statuses := make(chan int, 2)
	for range 2 {
		r, err := http.NewRequestWithContext(t.Context(), "POST", url, strings.NewReader(body))
		if err != nil {
			t.Fatal(err)
		}
		r.Header.Set("Content-Type", "application/json")
		r.Header.Set("X-HomeScore-User", actor)
		go func() {
			response, err := client.Do(r)
			if err != nil {
				t.Error(err)
				statuses <- 0
				return
			}
			_ = response.Body.Close()
			statuses <- response.StatusCode
		}()
	}
	if a, b := <-statuses, <-statuses; !((a == 200 && b == 409) || (a == 409 && b == 200)) {
		t.Fatalf("concurrent confirmation statuses: %d and %d", a, b)
	}
}

func catalogueRequest(t *testing.T, host string, client *http.Client, method, path, body, actor, token, origin string, status int) string {
	t.Helper()
	r, err := http.NewRequestWithContext(t.Context(), method, host+path, strings.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	r.Header.Set("Content-Type", "application/json")
	r.Header.Set("X-HomeScore-User", actor)
	if token != "" {
		r.Header.Set("Authorization", "Bearer "+token)
	}
	if origin != "" {
		r.Header.Set("Origin", origin)
	}
	response, err := client.Do(r)
	if err != nil {
		t.Fatal(err)
	}
	defer response.Body.Close()
	content, err := io.ReadAll(response.Body)
	if err != nil || response.StatusCode != status {
		t.Fatalf("%s %s: got %d want %d: %s (%v)", method, path, response.StatusCode, status, content, err)
	}
	return string(content)
}

func reimportCatalogue(t *testing.T, client *http.Client, host, actor, csv string) {
	t.Helper()
	type plan struct {
		Confirmation string
		New          int
		Groups       []struct {
			Key, Field, Kind string
			CanCreate        bool `json:"can_create"`
		}
	}
	stage := map[string]map[string]string{}
	call := func(action, confirmation string) plan {
		t.Helper()
		var body bytes.Buffer
		form := multipart.NewWriter(&body)
		file, err := form.CreateFormFile("file", "fixture.csv")
		if err != nil {
			t.Fatal(err)
		}
		_, _ = io.WriteString(file, csv)
		options, err := json.Marshal(map[string]any{"version": 1, "stage": stage})
		if err != nil {
			t.Fatal(err)
		}
		_ = form.WriteField("reconcile", string(options))
		_ = form.WriteField("confirmation", confirmation)
		_ = form.Close()
		r, err := http.NewRequestWithContext(t.Context(), "POST", host+"/api/tasks/csv/"+action, &body)
		if err != nil {
			t.Fatal(err)
		}
		r.Header.Set("Content-Type", form.FormDataContentType())
		r.Header.Set("X-HomeScore-User", actor)
		response, err := client.Do(r)
		if err != nil {
			t.Fatal(err)
		}
		defer response.Body.Close()
		var result plan
		data, err := io.ReadAll(response.Body)
		if err != nil || response.StatusCode != 200 || json.Unmarshal(data, &result) != nil {
			t.Fatalf("reimport %s: %d %s (%v)", action, response.StatusCode, data, err)
		}
		return result
	}
	for _, group := range call("preview", "").Groups {
		if !group.CanCreate {
			t.Fatalf("cannot stage replacement: %+v", group)
		}
		stage[group.Key] = map[string]string{"kind": group.Kind}
	}
	preview := call("preview", "")
	if preview.New != 3 || preview.Confirmation == "" {
		t.Fatalf("cannot reconcile original catalogue: %+v", preview)
	}
	call("import", preview.Confirmation)
}
