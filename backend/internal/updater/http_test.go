package updater

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/getkin/kin-openapi/openapi3"
	"homescore/internal/auth"
	"homescore/internal/database"
	"homescore/internal/web"
)

func TestOwnerUpdateContract(t *testing.T) {
	root := testRoot(t)
	db, err := database.Open(t.Context(), filepath.Join(t.TempDir(), "homescore.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	spec, err := openapi3.NewLoader().LoadFromFile("../../../docs/openapi.yaml")
	if err != nil {
		t.Fatal(err)
	}
	mux := http.NewServeMux()
	session := &auth.Service{DB: db}
	session.Register(mux)
	API{Directory: root, Version: "v1.2.0", Commit: strings.Repeat("3", 40)}.Register(mux, session)
	protect := http.NewCrossOriginProtection()
	call := func(method, path, body, cookie, user, bearer, origin string, code int) *httptest.ResponseRecorder {
		t.Helper()
		r := httptest.NewRequest(method, "https://homescore.example.test/api"+path, strings.NewReader(body))
		for k, v := range map[string]string{"Cookie": cookie, "X-HomeScore-User": user, "Authorization": bearer, "Origin": origin, "Content-Type": "application/json"} {
			if v != "" {
				r.Header.Set(k, v)
			}
		}
		w := httptest.NewRecorder()
		if protect.Check(r) != nil {
			web.WriteError(w, web.Error{Status: 403})
		} else {
			mux.ServeHTTP(w, r)
		}
		if w.Code != code {
			t.Fatalf("%s %s: %d want %d %s", method, path, w.Code, code, w.Body.String())
		}
		return w
	}
	id := func(w *httptest.ResponseRecorder) string {
		t.Helper()
		var res struct{ ID string }
		if err := json.Unmarshal(w.Body.Bytes(), &res); err != nil || res.ID == "" {
			t.Fatal("missing id", err)
		}
		return res.ID
	}
	cookie := func(w *httptest.ResponseRecorder) string { return w.Result().Cookies()[0].String() }
	ownerResult := call("POST", "/setup", `{"household":"Fixture","name":"Admin","email":"a@example.test","password":"fixture-password"}`, "", "", "", "", 200)
	owner, ownerCookie := id(ownerResult), cookie(ownerResult)
	member := id(call("POST", "/members", `{"name":"Member","email":"m@example.test","password":"fixture-member-password"}`, ownerCookie, owner, "", "", 200))
	memberCookie := cookie(call("POST", "/login", `{"email":"m@example.test","password":"fixture-member-password"}`, "", "", "", "", 200))
	issued := call("POST", "/tokens", `{"name":"Fixture","scopes":["catalog:write","completions:write","goals:write"]}`, ownerCookie, owner, "", "", 200)
	var tok struct{ Token string }
	if err := json.Unmarshal(issued.Body.Bytes(), &tok); err != nil || tok.Token == "" {
		t.Fatal("missing fixture token", err)
	}
	want := candidate("v1.10.0", "a")
	h := host{root: root, status: Status{Auto: true, Protocol: Protocol, Available: &want}, deploy: &fakeDeployment{}}
	if err := h.save(); err != nil {
		t.Fatal(err)
	}
	base := "/admin/updates"
	call("POST", base+"/check", "", ownerCookie, owner, "", "", 503)
	if err := write(h.public("heartbeat.json"), 0644, false, time.Now()); err != nil {
		t.Fatal(err)
	}
	candidateBody, _ := json.Marshal(want)
	for _, op := range []struct{ method, path, body string }{
		{"GET", base, ""}, {"POST", base + "/check", ""}, {"POST", base + "/install", string(candidateBody)}, {"PUT", base + "/settings", `{"enabled":false}`},
	} {
		call(op.method, op.path, op.body, "", "", "", "", 401)
		call(op.method, op.path, op.body, memberCookie, member, "", "", 403)
		call(op.method, op.path, op.body, ownerCookie, owner, "Bearer "+tok.Token, "", 403)
		if op.method != "GET" {
			call(op.method, op.path, op.body, ownerCookie, "", "", "", 412)
			call(op.method, op.path, op.body, ownerCookie, owner, "", "https://other.example.test", 403)
		}
	}
	call("POST", base+"/check", "{}", ownerCookie, owner, "", "", 400)
	call("PUT", base+"/settings", `{"enabled":true,"command":"sh"}`, ownerCookie, owner, "", "", 400)
	call("POST", base+"/install", `{"version":"latest","digest":"other","commit":"-"}`, ownerCookie, owner, "", "", 400)
	other, _ := json.Marshal(candidate("v1.11.0", "b"))
	call("POST", base+"/install", string(other), ownerCookie, owner, "", "", 409)

	fixture := fixtureReleases(t, Manifest{want, 1, Image, []string{"linux/amd64"}, 1, "sqlite-backup", "v1.0.0"}, 0)
	h.lookup = func(string) (*releases, error) { return fixture, nil }
	schemaCheck := func(method, path string, w *httptest.ResponseRecorder) {
		t.Helper()
		op := spec.Paths.Find("/api" + path).GetOperation(method)
		var value any
		if err := json.Unmarshal(w.Body.Bytes(), &value); err != nil {
			t.Fatal(err)
		}
		if err := op.Responses.Status(200).Value.Content["application/json"].Schema.Value.VisitJSON(value); err != nil {
			t.Fatal(err)
		}
	}
	schemaCheck("GET", base, call("GET", base, "", ownerCookie, owner, "", "", 200))
	configure := call("PUT", base+"/settings", `{"enabled":false}`, ownerCookie, owner, "", "", 200)
	schemaCheck("PUT", base+"/settings", configure)
	call("POST", base+"/check", "", ownerCookie, owner, "", "", 409)
	if err := h.tick(t.Context()); err != nil || h.status.Auto {
		t.Fatal("configuration not applied", err)
	}
	check := call("POST", base+"/check", "", ownerCookie, owner, "", "", 200)
	schemaCheck("POST", base+"/check", check)
	duplicate := call("POST", base+"/check", "", ownerCookie, owner, "", "", 200)
	if id(check) != id(duplicate) {
		t.Fatal("duplicate queued separately")
	}
	if err := h.tick(t.Context()); err != nil || h.status.Checked == nil || h.status.Available == nil || h.status.Operation.ID != id(check) {
		t.Fatal("check was not processed", err)
	}
	d := h.deploy.(*fakeDeployment)
	for _, a := range d.actions {
		if a == "pull" {
			t.Fatal("check installed an image")
		}
	}
	install := call("POST", base+"/install", string(candidateBody), ownerCookie, owner, "", "", 200)
	schemaCheck("POST", base+"/install", install)
	if err := h.tick(t.Context()); err != nil || h.status.Operation.Phase != "succeeded" || h.status.CurrentVersion != want.Version {
		t.Fatal("manual installation with auto off failed", err, h.status)
	}
}
