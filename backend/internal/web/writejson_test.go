package web

import (
	"net/http/httptest"
	"strings"
	"testing"
)

func TestWriteJSONEncodeFailure(t *testing.T) {
	recorder := httptest.NewRecorder()
	writeJSON(recorder, 200, map[string]any{"unencodable": make(chan int)})
	if recorder.Code != 500 || !strings.Contains(recorder.Body.String(), `"code":"internal_error"`) {
		t.Fatalf("failed encoding produced %d %s", recorder.Code, recorder.Body.String())
	}
}
