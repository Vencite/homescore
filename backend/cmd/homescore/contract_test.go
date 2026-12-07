package main

import (
	"fmt"
	"maps"
	"net/http"
	"os"
	"regexp"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/getkin/kin-openapi/openapi3"
	"homescore/internal/maintenance"
)

type routeIndex map[string]bool

func (m routeIndex) Handle(pattern string, _ http.Handler) {
	m[pattern] = true
}
func (m routeIndex) HandleFunc(pattern string, f func(http.ResponseWriter, *http.Request)) {
	m.Handle(pattern, http.HandlerFunc(f))
}

func loadContract(t *testing.T) *openapi3.T {
	t.Helper()
	doc, err := openapi3.NewLoader().LoadFromFile("../../../docs/openapi.yaml")
	if err != nil {
		t.Fatal(err)
	}
	if err := doc.Validate(t.Context()); err != nil {
		t.Fatal(err)
	}
	return doc
}

func compareRoutes(want, got routeIndex) error {
	var differences []string
	for k := range want {
		if !got[k] {
			differences = append(differences, "brak "+k)
		}
	}
	for k := range got {
		if !want[k] {
			differences = append(differences, "nadmiar "+k)
		}
	}
	if len(differences) == 0 {
		return nil
	}
	slices.Sort(differences)
	return fmt.Errorf("%s", strings.Join(differences, ", "))
}

func TestAPIContract(t *testing.T) {
	doc := loadContract(t)
	registered := routeIndex{}
	registerRoutes(registered, nil, time.UTC, false, false, &maintenance.Service{})
	spec := routeIndex{}
	for path, item := range doc.Paths.Map() {
		for method := range item.Operations() {
			spec[method+" "+path] = true
		}
	}
	if err := compareRoutes(registered, spec); err != nil {
		t.Fatal("OpenAPI: ", err)
	}
	data, err := os.ReadFile("../../../docs/API.md")
	if err != nil {
		t.Fatal(err)
	}
	rows := regexp.MustCompile("(?m)^\\| `((?:GET|POST|PUT|PATCH|DELETE) /api[^`?]+)(?:\\?[^\x60]*)?`")
	human := routeIndex{}
	for _, match := range rows.FindAllStringSubmatch(string(data), -1) {
		human[match[1]] = true
	}
	if err := compareRoutes(registered, human); err != nil {
		t.Fatal("API.md: ", err)
	}

	t.Run("detects missing operation", func(t *testing.T) {
		missing := maps.Clone(spec)
		delete(missing, "GET /api/admin/updates")
		if err := compareRoutes(registered, missing); err == nil {
			t.Fatal("missing route accepted")
		}
	})
	t.Run("rejects malformed candidate", func(t *testing.T) {
		if err := doc.Components.Schemas["Candidate"].Value.VisitJSON(map[string]any{"version": "latest", "commit": "-", "digest": "-"}); err == nil {
			t.Fatal("invalid update candidate accepted")
		}
	})
}
