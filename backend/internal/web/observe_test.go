package web

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestObserveRecoversWithoutLeakingRequestOrPanic(t *testing.T) {
	const private = "private fixture"
	var logEvent string
	handler := Observe(http.HandlerFunc(func(_ http.ResponseWriter, _ *http.Request) {
		panic(private)
	}), func(level, module, id, message string) {
		logEvent = strings.Join([]string{level, module, id, message}, " ")
	})
	req := httptest.NewRequest(http.MethodPost, "/api/failure?private=secret", strings.NewReader(private))
	req.Header.Set("Authorization", "Bearer "+private)
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, req)
	id := response.Header().Get("X-Request-ID")
	if response.Code != 500 || id == "" || !strings.Contains(logEvent, id) ||
		!strings.Contains(response.Body.String(), "internal_error") || response.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("unexpected recovered response: %d %q", response.Code, response.Body.String())
	}
	for _, secret := range []string{private, "secret", "Authorization"} {
		if strings.Contains(logEvent, secret) || strings.Contains(response.Body.String(), secret) {
			t.Fatal("request or panic data escaped recovery")
		}
	}
}
