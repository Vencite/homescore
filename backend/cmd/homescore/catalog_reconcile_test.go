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

func TestCatalogueReconciliation(t *testing.T) {
	db, err := database.Open(t.Context(), filepath.Join(t.TempDir(), "catalogue.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	srv := httptest.NewServer(handler(db, time.UTC, false, "", false))
	defer srv.Close()
	owner := browser(t)
	ui := func(method, path, body string) string { return request(t, owner, srv.URL, method, path, body, 200) }
	actor := idOf(t, ui("POST", "/api/setup", `{"household":"Fixture","email":"a@example.test","name":"A","password":"owner-password"}`))
	memberID := idOf(t, ui("POST", "/api/members", `{"email":"b@example.test","name":"B","password":"member-password"}`))
	member := browser(t)
	request(t, member, srv.URL, "POST", "/api/login", `{"email":"b@example.test","password":"member-password"}`, 200)

	type review struct {
		New, Updated, Skipped, Invalid, References int
		Confirmation                               string
		Groups                                     []struct {
			Key, Name, Reason, Kind string
			Rows                    []int
			Variants                []string
			CanCreate               bool `json:"can_create"`
		}
		Rows []struct {
			Row                      int
			Status, Target, Approval string
			Bulk                     bool
			Issues                   []struct{ Reason string }
			Changes                  []struct {
				Field            string
				Current, Desired any
			}
		}
	}
	type choice struct {
		Action   string `json:"action"`
		Approval string `json:"approval"`
	}
	type draft struct {
		Version int                          `json:"version"`
		Map     map[string]string            `json:"map,omitempty"`
		Stage   map[string]map[string]string `json:"stage,omitempty"`
		Choices map[int]choice               `json:"choices,omitempty"`
		Exclude []int                        `json:"exclude,omitempty"`
	}
	call := func(client *http.Client, user, bearer, origin, action, file, confirmation string, options draft, want int) string {
		t.Helper()
		var body bytes.Buffer
		form := multipart.NewWriter(&body)
		upload, err := form.CreateFormFile("file", "fixture.csv")
		if err != nil {
			t.Fatal(err)
		}
		_, _ = io.WriteString(upload, file)
		encoded, err := json.Marshal(options)
		if err != nil {
			t.Fatal(err)
		}
		_ = form.WriteField("reconcile", string(encoded))
		_ = form.WriteField("confirmation", confirmation)
		_ = form.Close()
		r, err := http.NewRequest("POST", srv.URL+"/api/tasks/csv/"+action, &body)
		if err != nil {
			t.Fatal(err)
		}
		r.Header.Set("Content-Type", form.FormDataContentType())
		r.Header.Set("X-HomeScore-User", user)
		if bearer != "" {
			r.Header.Set("Authorization", "Bearer "+bearer)
		}
		if origin != "" {
			r.Header.Set("Origin", origin)
		}
		response, err := client.Do(r)
		if err != nil {
			t.Fatal(err)
		}
		defer response.Body.Close()
		result, err := io.ReadAll(response.Body)
		if err != nil || response.StatusCode != want {
			t.Fatalf("%s: got %d want %d, %s (%v)", action, response.StatusCode, want, result, err)
		}
		return string(result)
	}
	preview := func(file string, options draft) review {
		t.Helper()
		var result review
		if err := json.Unmarshal([]byte(call(owner, actor, "", "", "preview", file, "", options, 200)), &result); err != nil {
			t.Fatal(err)
		}
		return result
	}
	commit := func(file string, options draft, confirmation string, status int) string {
		t.Helper()
		return call(owner, actor, "", "", "import", file, confirmation, options, status)
	}
	exec := func(statement string, args ...any) {
		t.Helper()
		if _, err := db.Exec(statement, args...); err != nil {
			t.Fatal(err)
		}
	}
	count := func(tasks, rooms, categories int) {
		t.Helper()
		var a, b, c int
		err := db.QueryRow("SELECT (SELECT count(*) FROM tasks),(SELECT count(*) FROM rooms),(SELECT count(*) FROM categories)").Scan(&a, &b, &c)
		if err != nil || a != tasks || b != rooms || c != categories {
			t.Fatalf("got %d tasks, %d rooms, %d categories (%v)", a, b, c, err)
		}
	}
	taskA := idOf(t, ui("POST", "/api/tasks", `{"name":"Existing A","category":"other","points":1.5,"description":"Preserve","aliases":"A","cadence_type":"on_demand","needs_done":true,"is_active":false}`))
	taskB := idOf(t, ui("POST", "/api/tasks", `{"name":"Existing B","category":"other","points":2,"counts_toward_weekly_goal":true}`))
	completed := idOf(t, ui("POST", "/api/completions", fmt.Sprintf(`{"task":%q,"idempotency_key":"reconcile-fixture","confirm_early":true}`, taskB)))
	history := ui("GET", "/api/completions/"+completed, "")
	sparse := "name,category,room,points,counts_toward_weekly_goal\n"
	var csv strings.Builder
	csv.WriteString(sparse)
	for i := range 50 {
		fmt.Fprintf(&csv, "New %d,Inne,,2.5,\n", i)
	}
	for i, room := range []string{"Hall", "  HALL ", "Whole home", "Balcony"} {
		for j := range []int{1, 1, 17, 2}[i] {
			fmt.Fprintf(&csv, "Missing %d-%d,Other,%s,3,\n", i, j, room)
		}
	}
	csv.WriteString(" existing  A ,Other,,2.75,\nExisting B,Other,,2,false\n")
	file := csv.String()
	state := draft{Version: 1, Stage: map[string]map[string]string{}, Choices: map[int]choice{}}
	initial := preview(file, state)
	if initial.New != 50 || initial.Invalid != 23 || len(initial.Groups) != 3 || len(initial.Rows) != 73 ||
		len(initial.Groups[0].Rows) != 2 || len(initial.Groups[0].Variants) != 2 ||
		len(initial.Groups[1].Rows) != 17 || len(initial.Groups[2].Rows) != 2 {
		t.Fatalf("unexpected initial counts: %+v", initial.Groups)
	}
	for _, group := range initial.Groups {
		if !group.CanCreate {
			t.Fatalf("cannot stage %+v", group)
		}
		state.Stage[group.Key] = map[string]string{"icon": "mdi:bird"}
	}
	staged := preview(file, state)
	count(2, 0, 4)
	if staged.New != 71 || staged.Invalid != 2 || staged.References != 3 {
		t.Fatalf("incorrect staged counts: %d %d %d", staged.New, staged.Invalid, staged.References)
	}
	a, b := staged.Rows[71], staged.Rows[72]
	if a.Target != taskA || !a.Bulk || len(a.Changes) != 1 || a.Changes[0].Desired != 2.75 ||
		b.Target != taskB || b.Bulk || b.Changes[0].Field != "counts_toward_weekly_goal" {
		t.Fatalf("incorrect diffs: %+v, %+v", a, b)
	}
	state.Choices[a.Row] = choice{"update", a.Approval}
	state.Choices[b.Row] = choice{"skip", b.Approval}
	skip := preview(file, state)
	if skip.Confirmation == "" || skip.Updated != 1 || skip.Skipped != 1 {
		t.Fatal("skipping a conflict should unblock the plan")
	}
	state.Choices[b.Row] = choice{"update", b.Approval}
	ready := preview(file, state)
	if ready.Confirmation == "" || ready.Updated != 2 {
		t.Fatal("missing confirmation for reviewed changes")
	}
	count(2, 0, 4)
	commit(file, state, strings.Repeat("a", 64), 409)
	commit(file, state, skip.Confirmation, 409)
	call(member, memberID, "", "", "import", file, ready.Confirmation, state, 409)
	call(owner, memberID, "", "", "import", file, ready.Confirmation, state, 412)
	call(owner, actor, "", "https://foreign.example.test", "import", file, ready.Confirmation, state, 403)

	exec("UPDATE tasks SET archived_at='fixture-archive', need_since='2099-01-01T00:00:00Z' WHERE id=?", taskA)
	exec("UPDATE tasks SET description='Concurrent edit' WHERE id=?", taskB)
	commit(file, state, ready.Confirmation, 409)
	stale := preview(file, state)
	if stale.Invalid != 2 {
		t.Fatal("concurrent changes did not invalidate approvals")
	}
	for _, row := range stale.Rows[71:] {
		state.Choices[row.Row] = choice{"update", row.Approval}
	}
	ready = preview(file, state)
	exec("CREATE TRIGGER reject_update BEFORE UPDATE ON tasks WHEN NEW.id=OLD.id AND NEW.name='Existing B' BEGIN SELECT RAISE(ABORT,'fixture'); END")
	commit(file, state, ready.Confirmation, 400)
	count(2, 0, 4)
	exec("DROP TRIGGER reject_update")
	result := commit(file, state, ready.Confirmation, 200)
	if !strings.Contains(result, `"created":71,"updated":2,"skipped":0,"references":3`) {
		t.Fatal(result)
	}
	count(73, 3, 4)
	var roomID, newID string
	if err := db.QueryRow("SELECT t.room,t.id FROM tasks t JOIN rooms r ON r.id=t.room WHERE r.name='Hall' LIMIT 1").Scan(&roomID, &newID); err != nil {
		t.Fatal(err)
	}
	checkJSON(t, ui("GET", "/api/rooms/"+roomID, ""), `"icon":"mdi:bird"`)
	log := idOf(t, ui("POST", "/api/completions", fmt.Sprintf(`{"task":%q,"idempotency_key":"mdi-history"}`, newID)))
	ui("PATCH", "/api/rooms/"+roomID, `{"icon":"mdi:sofa"}`)
	checkJSON(t, ui("GET", "/api/completions/"+log, ""), `"icon":"mdi:bird"`)
	commit(file, state, ready.Confirmation, 409)
	retry := preview(file, state)
	if retry.Skipped != 73 || retry.New != 0 || retry.Updated != 0 || retry.References != 0 || retry.Confirmation != "" {
		t.Fatal("retry should be a no-op")
	}
	var description, aliases, need, archive, createdBy string
	if err := db.QueryRow("SELECT description,aliases,need_since,archived_at,created_by FROM tasks WHERE id=?", taskA).
		Scan(&description, &aliases, &need, &archive, &createdBy); err != nil || description != "Preserve" || aliases != "A" ||
		need != "2099-01-01T00:00:00Z" || archive != "fixture-archive" || createdBy != actor {
		t.Fatalf("sparse update did not preserve original state: %q %q %q %q %q (%v)", description, aliases, need, archive, createdBy, err)
	}
	if got := ui("GET", "/api/completions/"+completed, ""); got != history {
		t.Fatal("completion snapshot changed")
	}
	full := ui("GET", "/api/tasks/csv?all=true", "")
	if roundTrip := preview(full, draft{Version: 1}); roundTrip.Skipped != 73 || roundTrip.Invalid != 0 || roundTrip.Groups == nil {
		t.Fatal("full export failed to round-trip")
	}

	t.Run("changed identities and lifecycle", func(t *testing.T) {
		room := idOf(t, ui("POST", "/api/rooms", `{"name":"Pantry"}`))
		createCSV := "name,category,room,points\nConcurrent,Other,Pantry,3\n"
		options := draft{Version: 1}
		beforeRename := preview(createCSV, options)
		ui("PATCH", "/api/rooms/"+room, `{"name":"Renamed pantry"}`)
		commit(createCSV, options, beforeRename.Confirmation, 409)
		createCSV = strings.ReplaceAll(createCSV, "Pantry", "Renamed pantry")
		beforeCreate := preview(createCSV, options)
		id := idOf(t, ui("POST", "/api/tasks", fmt.Sprintf(`{"name":"Concurrent","category":"other","room":%q,"points":3}`, room)))
		commit(createCSV, options, beforeCreate.Confirmation, 409)
		if current := preview(createCSV, options); current.Skipped != 1 {
			t.Fatal("concurrent equivalent task should skip")
		}
		sparseWithoutRoom := "name,category,points\nConcurrent,Other,4\n"
		if current := preview(sparseWithoutRoom, options); current.Invalid != 1 || current.Rows[0].Issues[0].Reason != "room_required" {
			t.Fatal("a sparse file without room must identify the roomed task explicitly")
		}
		lifecycle := "name,category,room,points,cadence_type,is_active,needs_done\nConcurrent,Other,Renamed pantry,3,on_demand,false,true\n"
		conflict := preview(lifecycle, options).Rows[0]
		if conflict.Bulk || len(conflict.Changes) != 4 {
			t.Fatalf("lifecycle changes need individual approval: %+v", conflict)
		}
		options.Choices = map[int]choice{conflict.Row: {"update", conflict.Approval}}
		ready := preview(lifecycle, options)
		ui("PATCH", "/api/tasks/"+id, `{"is_active":false}`)
		commit(lifecycle, options, ready.Confirmation, 409)
		conflict = preview(lifecycle, options).Rows[0]
		options.Choices[conflict.Row] = choice{"update", conflict.Approval}
		ready = preview(lifecycle, options)
		commit(lifecycle, options, ready.Confirmation, 200)
		task := ui("GET", "/api/tasks/"+id+"?all=true", "")
		for _, field := range []string{`"is_active":false`, `"needs_done":true`, `"cadence_type":"on_demand"`, `"interval_days":0`} {
			if !strings.Contains(task, field) {
				t.Fatalf("missing %s: %s", field, task)
			}
		}
		exec("DELETE FROM tasks WHERE id=?", id)
		exec("DELETE FROM rooms WHERE id=?", room)
	})

	t.Run("references and exclusions", func(t *testing.T) {
		hall := idOf(t, ui("POST", "/api/rooms", `{"name":"Attic"}`))
		ui("PATCH", "/api/rooms/"+hall, `{"is_active":false}`)
		ui("POST", "/api/categories", `{"name":"Other","kind":"pets"}`)
		ui("POST", "/api/tasks", `{"name":"Ambiguous","category":"other","points":2}`)
		ui("POST", "/api/tasks", `{"name":"ambiguous","category":"other","points":2}`)
		file := "name,category,points,room,category_builtin_kind\n" +
			"Bad,New category,no,Attic,\nBuilt-in,Other,2,,other\n" +
			"Ambiguous,Other,3,,other\nClash,Other,1,,other\nclash,Other,2,,other\n" +
			"Named, New category ,2,,named\nUnknown,Other,2,,\n"
		state := draft{Version: 1}
		longRoom := "name,category,room,points\nLong name,Cleaning," + strings.Repeat("ą", 121) + ",2\n"
		longReport := preview(longRoom, state)
		if len(longReport.Groups) != 1 || longReport.Groups[0].CanCreate || longReport.Groups[0].Reason != "reference_name" {
			t.Fatal("a reference name over the limit must be mapped or excluded")
		}
		report := preview(file, state)
		if report.New != 1 || report.Invalid != 6 || len(report.Groups) != 4 ||
			report.Rows[0].Issues[0].Reason != "invalid" || report.Rows[2].Issues[0].Reason != "duplicate_ambiguous" ||
			report.Rows[3].Issues[0].Reason != "file_conflict" || report.Rows[4].Issues[0].Reason != "file_conflict" {
			t.Fatalf("incorrect grouped audit: %+v", report)
		}
		state.Exclude = []int{2, 4, 5, 6, 8}
		report = preview(file, state)
		if len(report.Groups) != 1 || report.Groups[0].Kind != "named" {
			t.Fatal("expected a separate named category group")
		}
		key := report.Groups[0].Key
		state.Stage = map[string]map[string]string{key: {}}
		if invalid := preview(file, state); invalid.Confirmation != "" || invalid.Groups[0].Reason != "invalid_stage" {
			t.Fatal("category kind must be explicit")
		}
		state.Stage[key]["kind"] = "pets"
		state.Stage[key]["icon"] = "mdi:paw"
		report = preview(file, state)
		if report.New != 2 || report.Skipped != 5 || report.References != 1 || report.Confirmation == "" {
			t.Fatal("failed explicit exclusions/category stage")
		}
		read := func(body string) string {
			var token struct{ Token string }
			if err := json.Unmarshal([]byte(ui("POST", "/api/tokens", body)), &token); err != nil {
				t.Fatal(err)
			}
			return token.Token
		}
		call(http.DefaultClient, "", read(`{"name":"Read"}`), "", "preview", file, "", state, 403)
		writer := read(`{"name":"Catalogue writer","scopes":["catalog:write"]}`)
		call(http.DefaultClient, "", writer, "", "import", file, report.Confirmation, state, 200)
		count(77, 4, 6)
		checkJSON(t, ui("GET", "/api/categories", ""), `"icon":"mdi:paw"`)
	})
}
