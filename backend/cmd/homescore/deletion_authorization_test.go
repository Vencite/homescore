package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"homescore/internal/auth"
	"homescore/internal/database"
	"homescore/internal/tasks"
	"homescore/internal/web"
)

func TestCatalogueDeletionRechecksAuthorization(t *testing.T) {
	for _, test := range []struct {
		name, path, change string
		bearer             bool
		status             int
	}{
		{"revoked token", "/api/tasks/task", "DELETE FROM api_tokens", true, 401},
		{"inactive user", "/api/tasks/task", "UPDATE users SET active=0", false, 401},
		{"invalidated session", "/api/catalog/deletion/apply", "DELETE FROM sessions", false, 401},
		{"owner demotion", "/api/catalog/deletion/preview", "UPDATE users SET role='member'", false, 403},
	} {
		t.Run(test.name, func(t *testing.T) {
			db, err := database.Open(t.Context(), filepath.Join(t.TempDir(), "catalogue.sqlite"))
			if err != nil {
				t.Fatal(err)
			}
			defer db.Close()
			server := httptest.NewServer(handler(db, time.UTC, false, "", false))
			defer server.Close()
			client := browser(t)
			actor := idOf(t, request(t, client, server.URL, "POST", "/api/setup", `{"household":"Fixture","email":"a@example.test","name":"Owner","password":"owner-password"}`, 200))
			if _, err := db.Exec("INSERT INTO tasks(id,category,name,points,task_type,cadence_type,interval_days,created_by) VALUES ('task','other','Fixture',1,'normal','interval',7,?)", actor); err != nil {
				t.Fatal(err)
			}
			var preview struct{ Token string }
			if err := json.Unmarshal([]byte(request(t, client, server.URL, "POST", "/api/catalog/deletion/preview", `{"scope":"tasks"}`, 200)), &preview); err != nil {
				t.Fatal(err)
			}
			method := http.MethodPost
			if test.path == "/api/tasks/task" {
				method = http.MethodDelete
			}
			req := httptest.NewRequest(method, server.URL+test.path, strings.NewReader(`{"scope":"tasks","token":"`+preview.Token+`"}`))
			req.Header.Set("Content-Type", "application/json")
			req.Header.Set("X-HomeScore-User", actor)
			if test.bearer {
				var issued struct{ Token string }
				if err := json.Unmarshal([]byte(request(t, client, server.URL, "POST", "/api/tokens", `{"name":"Fixture","scopes":["catalog:write"]}`, 200)), &issued); err != nil {
					t.Fatal(err)
				}
				req.Header.Set("Authorization", "Bearer "+issued.Token)
			} else {
				host, _ := url.Parse(server.URL)
				for _, cookie := range client.Jar.Cookies(host) {
					req.AddCookie(cookie)
				}
			}
			session := &auth.Service{DB: db}
			interleave := func(guard func(web.Handler) http.Handler) func(web.Handler) http.Handler {
				return func(next web.Handler) http.Handler {
					return guard(func(w http.ResponseWriter, r *http.Request) (any, error) {
						// Commit the authorization change after middleware and before the deletion transaction.
						if _, err := db.ExecContext(r.Context(), test.change); err != nil {
							t.Fatal(err)
						}
						return next(w, r)
					})
				}
			}
			mux := http.NewServeMux()
			catalogue := tasks.Service{DB: db, Location: time.UTC}
			catalogue.Register(mux, interleave(session.Require))
			catalogue.RegisterBulkDeletion(mux, interleave(session.RequireOwner))
			res := httptest.NewRecorder()
			mux.ServeHTTP(res, req)
			if res.Code != test.status {
				t.Errorf("got %d, want %d: %s", res.Code, test.status, res.Body)
			}
			var deleted bool
			if err := db.QueryRow("SELECT deleted FROM tasks WHERE id='task'").Scan(&deleted); err != nil || deleted {
				t.Errorf("catalogue changed after access was removed: %v (%v)", deleted, err)
			}
		})
	}
}
