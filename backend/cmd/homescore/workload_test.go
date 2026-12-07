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

func TestWorkloadScheduling(t *testing.T) {
	db, err := database.Open(t.Context(), filepath.Join(t.TempDir(), "workload.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	server := httptest.NewServer(handler(db, time.UTC, false, "", false))
	defer server.Close()
	owner, member := browser(t), browser(t)
	call := func(client *http.Client, method, path, body string, status int) string {
		t.Helper()
		return request(t, client, server.URL, method, path, body, status)
	}
	setup := call(owner, "POST", "/api/setup", `{"household":"Fixture","email":"a@example.test","name":"A","password":"owner-password"}`, 200)
	ownerID := idOf(t, setup)
	memberID := idOf(t, call(owner, "POST", "/api/members", `{"email":"b@example.test","name":"B","password":"member-password"}`, 200))
	call(member, "POST", "/api/login", `{"email":"b@example.test","password":"member-password"}`, 200)
	task := func(fields string) string {
		t.Helper()
		return "/api/tasks/" + idOf(t, call(owner, "POST", "/api/tasks", "{\"category\":\"other\","+fields+"}", 200))
	}
	personal := task(`"name":"Personal fixture","points":1.5,"scope":"personal","estimated_minutes":10,"interval_days":7,"min_gap_days":2`)
	shared := task(`"name":"Shared fixture","points":5,"estimated_minutes":30,"interval_days":14`)
	task(`"name":"Unscored","points":6,"estimated_minutes":20,"counts_toward_weekly_goal":false`)
	workload := call(member, "GET", "/api/catalog/workload?week=2026-01-05", "", 200)
	checkJSON(t, workload, `"members":2`, `"household_target":40`, `"recurring":{"goal_tasks":2,"goal_unknown":0,"tasks":3,"unknown":0,"minutes":55,"points":5.5,"goal_minutes":35}`)
	call(member, "GET", "/api/catalog/workload?week=2026-01-06", "", 400)
	call(owner, "PUT", "/api/weekly-goals/2026-01-05", `{"target_points":0}`, 200)
	checkJSON(t, call(member, "GET", "/api/catalog/workload?week=2026-01-05", "", 200), `"target_percent":0`, `"difference":5.5`)
	save := func(client *http.Client, path, key, extra string, status int) string {
		t.Helper()
		return call(client, "POST", "/api/completions", fmt.Sprintf(`{"task":%q,"idempotency_key":%q%s}`,
			strings.TrimPrefix(path, "/api/tasks/"), key, extra), status)
	}
	history := save(owner, personal, "personal-a", "", 200)
	checkJSON(t, call(owner, "GET", personal, "", 200), `"subject":"`+ownerID+`"`, `"status":"ok"`)
	checkJSON(t, call(member, "GET", personal, "", 200), `"subject":"`+memberID+`"`, `"status":"no_history"`)
	save(member, personal, "personal-b", "", 200)
	save(owner, personal, "same-person", "", 422)
	save(owner, shared, "shared-a", "", 200)
	checkJSON(t, call(member, "GET", shared, "", 200), `"status":"ok"`)

	preview := func(selection string) string {
		t.Helper()
		body := call(owner, "POST", "/api/catalog/scoring/preview", selection, 200)
		var report struct{ Confirmation string }
		if err := json.Unmarshal([]byte(body), &report); err != nil || report.Confirmation == "" {
			t.Fatalf("no calibration token: %s (%v)", body, err)
		}
		return report.Confirmation
	}
	selection := fmt.Sprintf(`{"minutes_per_point_hundredths":600,"selected":[%q]}`, strings.TrimPrefix(personal, "/api/tasks/"))
	calibration := preview(selection)
	call(member, "POST", "/api/catalog/scoring/preview", selection, 403)
	call(owner, "PATCH", personal, `{"estimated_minutes":20}`, 200)
	apply := func(confirmation string, status int) string {
		t.Helper()
		return call(owner, "POST", "/api/catalog/scoring/apply", strings.TrimSuffix(selection, "}")+fmt.Sprintf(`,"confirmation":%q}`, confirmation), status)
	}
	checkJSON(t, apply(calibration, 409), `"code":"calibration_changed"`)
	calibration = preview(selection)
	if _, err := db.Exec(`CREATE TRIGGER reject_points BEFORE UPDATE OF points ON tasks WHEN NEW.name='Personal fixture' BEGIN SELECT RAISE(ABORT,'fixture'); END`); err != nil {
		t.Fatal(err)
	}
	apply(calibration, 400)
	checkJSON(t, call(owner, "GET", personal, "", 200), `"points":1.5`)
	if _, err := db.Exec("DROP TRIGGER reject_points"); err != nil {
		t.Fatal(err)
	}
	checkJSON(t, apply(calibration, 200), `"updated":1`)
	checkJSON(t, call(owner, "GET", personal, "", 200), `"points":3.25`)
	checkJSON(t, call(owner, "GET", "/api/completions/"+idOf(t, history), "", 200), `"points_snapshot":1.5`)
	apply(calibration, 409)

	need := task(`"name":"Personal need","points":2,"scope":"personal","cadence_type":"on_demand"`)
	call(owner, "PATCH", need, `{"needs_done":true}`, 200)
	checkJSON(t, call(owner, "GET", need, "", 200), `"needs_done":true`)
	checkJSON(t, call(member, "GET", need, "", 200), `"needs_done":false`)
	checkJSON(t, call(owner, "PATCH", need, `{"scope":"shared"}`, 409), `"code":"scope_confirmation_required"`)
	checkJSON(t, call(owner, "PATCH", need, `{"scope":"shared","confirm_scope_change":true}`, 200), `"needs_done":false`, `"scope":"shared"`)
	off := int(time.Now().UTC().Month())%12 + 1
	outside := task(fmt.Sprintf(`"name":"Off season","points":3,"active_months":[%d]`, off))
	checkJSON(t, call(owner, "GET", outside, "", 200), `"status":"outside_season"`)
	if strings.Contains(call(owner, "GET", "/api/recommendations", "", 200), "Off season") {
		t.Fatal("off-season task was recommended")
	}
	save(owner, outside, "off-season", "", 200)

	child := task(`"name":"Mirror","points":2,"scope":"personal"`)
	sibling := task(`"name":"Sink","points":1,"scope":"personal"`)
	childID, siblingID := strings.TrimPrefix(child, "/api/tasks/"), strings.TrimPrefix(sibling, "/api/tasks/")
	parent := task(fmt.Sprintf(`"name":"Bathroom","points":4,"scope":"personal","covers":[%q,%q]`, childID, siblingID))
	parentID := strings.TrimPrefix(parent, "/api/tasks/")
	call(owner, "PATCH", child, fmt.Sprintf(`{"covers":[%q]}`, parentID), 400)
	call(owner, "PATCH", child, `{"is_active":false}`, 400)
	call(owner, "PATCH", child, `{"active_months":[11]}`, 400)
	call(owner, "PATCH", child, `{"scope":"shared","confirm_scope_change":true}`, 400)
	save(owner, parent, "bad-subset", `,"covered_tasks":["unknown"]`, 409)
	saved := save(owner, parent, "bathroom", fmt.Sprintf(`,"covered_tasks":[%q]`, childID), 200)
	logID := idOf(t, saved)
	if retry := idOf(t, save(owner, parent, "bathroom", fmt.Sprintf(`,"covered_tasks":[%q]`, childID), 200)); retry != logID {
		t.Fatal("retry wrote twice")
	}
	checkJSON(t, call(owner, "GET", child, "", 200), `"coveredBy":"Bathroom"`)
	checkJSON(t, call(owner, "GET", sibling, "", 200), `"status":"no_history"`)
	checkJSON(t, call(member, "GET", child, "", 200), `"status":"no_history"`)
	checkJSON(t, save(owner, child, "child-extra", "", 422), `"reason":"already_covered"`)
	checkJSON(t, call(owner, "GET", "/api/completions?task="+childID, "", 200), "[]")
	call(owner, "PATCH", parent, `{"covers":[]}`, 200)
	checkJSON(t, call(owner, "GET", child, "", 200), `"coveredBy":"Bathroom"`)
	future := time.Now().UTC().AddDate(0, 0, 1).Format(time.DateOnly)
	call(owner, "PATCH", "/api/completions/"+logID, fmt.Sprintf(`{"completed_at":%q}`, future), 200)
	checkJSON(t, call(owner, "GET", child, "", 200), `"status":"no_history"`)
	yesterday := time.Now().UTC().AddDate(0, 0, -1).Format(time.DateOnly)
	call(owner, "PATCH", "/api/completions/"+logID, fmt.Sprintf(`{"completed_at":%q}`, yesterday), 200)
	checkJSON(t, call(owner, "GET", child, "", 200), `"coveredBy":"Bathroom"`, yesterday)
	call(owner, "DELETE", "/api/completions/"+logID, "", 200)
	checkJSON(t, call(owner, "GET", child, "", 200), `"status":"no_history"`)
	call(owner, "PATCH", parent, fmt.Sprintf(`{"covers":[%q,%q]}`, childID, siblingID), 200)

	file := call(owner, "GET", "/api/tasks/csv", "", 200)
	checkJSON(t, file, "homescore_csv_v2", "active_months,task_ref,covers", "Bathroom", "personal")
	csvCall := func(client *http.Client, host, actor, action, file, token string, expected int) string {
		t.Helper()
		var body bytes.Buffer
		form := multipart.NewWriter(&body)
		part, err := form.CreateFormFile("file", "workload.csv")
		if err != nil {
			t.Fatal(err)
		}
		_, _ = io.WriteString(part, file)
		_ = form.WriteField("confirmation", token)
		_ = form.Close()
		req, err := http.NewRequestWithContext(t.Context(), "POST", host+"/api/tasks/csv/"+action, &body)
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("Content-Type", form.FormDataContentType())
		req.Header.Set("X-HomeScore-User", actor)
		response, err := client.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer response.Body.Close()
		raw, err := io.ReadAll(response.Body)
		if err != nil || response.StatusCode != expected {
			t.Fatalf("csv %s: %d / %s (%v)", action, response.StatusCode, raw, err)
		}
		return string(raw)
	}
	checkJSON(t, csvCall(owner, server.URL, ownerID, "preview", file, "", 200), `"new":0`, `"invalid":0`)
	t.Run("transfer v2 to new household", func(t *testing.T) {
		target, err := database.Open(t.Context(), filepath.Join(t.TempDir(), "target.sqlite"))
		if err != nil {
			t.Fatal(err)
		}
		defer target.Close()
		host := httptest.NewServer(handler(target, time.UTC, false, "", false))
		defer host.Close()
		targetOwner := browser(t)
		actor := idOf(t, request(t, targetOwner, host.URL, "POST", "/api/setup", setupFixture, 200))
		type report struct {
			New, Invalid int
			Confirmation string
		}
		var result report
		raw := csvCall(targetOwner, host.URL, actor, "preview", file, "", 200)
		if err := json.Unmarshal([]byte(raw), &result); err != nil || result.Invalid != 0 || result.New < 1 || result.Confirmation == "" {
			t.Fatalf("preview %s (%v)", raw, err)
		}
		csvCall(targetOwner, host.URL, actor, "import", file, result.Confirmation, 200)
		csvCall(targetOwner, host.URL, actor, "import", file, result.Confirmation, 409)
		got := request(t, targetOwner, host.URL, "GET", "/api/tasks/csv", "", 200)
		if got != file {
			t.Fatalf("v2 round trip changed:\n%s\n%s", file, got)
		}
	})
}

const setupFixture = `{"household":"New fixture","email":"owner@example.test","name":"Owner","password":"only-fixture-password"}`
