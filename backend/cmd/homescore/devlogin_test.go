package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
	"time"

	"homescore/internal/database"
)

func TestDevLoginSignsInTheOwnerFromLoopbackOnly(t *testing.T) {
	db, err := database.Open(t.Context(), filepath.Join(t.TempDir(), "homescore.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	server := httptest.NewServer(handler(db, time.UTC, false, "", true))
	defer server.Close()
	client := browser(t)
	// Before the household exists the guest still gets the first-run response, not a session.
	checkJSON(t, request(t, client, server.URL, "GET", "/api/session", "", 200), `"needsSetup":true`)
	request(t, client, server.URL, "POST", "/api/setup",
		`{"household":"Fixture","name":"Owner","email":"owner@example.test","password":"fixture-password"}`, 200)
	request(t, client, server.URL, "POST", "/api/logout", "", 200)

	// A fresh browser without the logout marker signs in as the owner.
	fresh := browser(t)
	checkJSON(t, request(t, fresh, server.URL, "GET", "/api/session", "", 200), `"role":"owner"`)
	checkJSON(t, request(t, fresh, server.URL, "GET", "/api/completions", "", 200), `[]`)

	// The browser that logged out stays signed out until it logs in again.
	checkJSON(t, request(t, client, server.URL, "GET", "/api/session", "", 200), `"needsSetup":false`)
	request(t, client, server.URL, "GET", "/api/completions", "", 401)

	// A forwarded request is not a direct loopback client, so it cannot use dev login.
	anon := http.DefaultClient
	forwarded, err := http.NewRequestWithContext(t.Context(), "GET", server.URL+"/api/session", nil)
	if err != nil {
		t.Fatal(err)
	}
	forwarded.Header.Set("X-Forwarded-For", "203.0.113.9")
	response, err := anon.Do(forwarded)
	if err != nil {
		t.Fatal(err)
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		t.Fatalf("session response: %d", response.StatusCode)
	}
	var body struct {
		User *struct{ Role string } `json:"user"`
	}
	if err := json.NewDecoder(response.Body).Decode(&body); err != nil {
		t.Fatal(err)
	}
	if body.User != nil {
		t.Fatal("dev login accepted a forwarded request")
	}

	// A loopback address reached through another hostname (DNS rebinding) is not local.
	rebound, err := http.NewRequestWithContext(t.Context(), "GET", server.URL+"/api/session", nil)
	if err != nil {
		t.Fatal(err)
	}
	rebound.Host = "attacker.example.test:8080"
	reboundResponse, err := anon.Do(rebound)
	if err != nil {
		t.Fatal(err)
	}
	defer reboundResponse.Body.Close()
	var reboundBody struct {
		User *struct{ Role string } `json:"user"`
	}
	if err := json.NewDecoder(reboundResponse.Body).Decode(&reboundBody); err != nil {
		t.Fatal(err)
	}
	if reboundBody.User != nil {
		t.Fatal("dev login accepted a rebound hostname")
	}
}

func TestDevLoginDoesNotReplaceAnExistingSession(t *testing.T) {
	db, err := database.Open(t.Context(), filepath.Join(t.TempDir(), "homescore.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	server := httptest.NewServer(handler(db, time.UTC, false, "", true))
	defer server.Close()
	owner := browser(t)
	request(t, owner, server.URL, "POST", "/api/setup",
		`{"household":"Fixture","name":"Owner","email":"owner@example.test","password":"fixture-password"}`, 200)
	request(t, owner, server.URL, "POST", "/api/members",
		`{"email":"member@example.test","name":"Member","password":"member-password"}`, 200)
	member := browser(t)
	request(t, member, server.URL, "POST", "/api/login",
		`{"email":"member@example.test","password":"member-password"}`, 200)
	checkJSON(t, request(t, member, server.URL, "GET", "/api/session", "", 200), `"role":"member"`)
}
