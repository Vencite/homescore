package auth

import (
	"database/sql"
	_ "embed"
	"encoding/json"
	"errors"
	"net/http"
	"slices"

	"homescore/internal/web"
)

//go:embed ui_manifest.json
var uiManifestJSON []byte

type uiLayout struct {
	Navigation   []string `json:"navigation"`
	ShowLabels   *bool    `json:"showLabels"`
	QuickActions []string `json:"quickActions"`
	StartRoute   string   `json:"startRoute"`
}

type uiDashboard struct {
	Widgets []string `json:"widgets"`
}

type uiPreferences struct {
	Version   int         `json:"version"`
	Revision  *int64      `json:"revision"`
	Mobile    uiLayout    `json:"mobile"`
	Desktop   uiLayout    `json:"desktop"`
	Dashboard uiDashboard `json:"dashboard"`
}

var uiManifest = func() (manifest struct {
	Destinations []string
	Actions      []string
	Widgets      []string
	MobileMin    int
	MobileMax    int
	Defaults     uiPreferences
}) {
	if err := json.Unmarshal(uiManifestJSON, &manifest); err != nil {
		panic(err)
	}
	return
}()

const maxUIRevision = 9007199254740991

func validateUIList(ids, allowed []string, min, max int) bool {
	if ids == nil || len(ids) < min || len(ids) > max {
		return false
	}
	seen := make(map[string]bool, len(ids))
	for _, id := range ids {
		if seen[id] || !slices.Contains(allowed, id) {
			return false
		}
		seen[id] = true
	}
	return true
}

func validUI(p uiPreferences) bool {
	if p.Version != uiManifest.Defaults.Version || p.Revision == nil || *p.Revision < 0 || *p.Revision >= maxUIRevision {
		return false
	}
	for i, layout := range []uiLayout{p.Mobile, p.Desktop} {
		min, max := 0, len(uiManifest.Destinations)
		if i == 0 {
			min, max = uiManifest.MobileMin, uiManifest.MobileMax
		}
		if layout.ShowLabels == nil || !slices.Contains(uiManifest.Destinations, layout.StartRoute) ||
			!validateUIList(layout.Navigation, uiManifest.Destinations, min, max) ||
			!validateUIList(layout.QuickActions, uiManifest.Actions, 0, len(uiManifest.Actions)) {
			return false
		}
	}
	return validateUIList(p.Dashboard.Widgets, uiManifest.Widgets, 0, len(uiManifest.Widgets))
}

func normalizeUIList(ids, allowed []string, max int) []string {
	known := make([]string, 0, min(len(ids), max))
	for _, id := range ids {
		if len(known) == max {
			break
		}
		if slices.Contains(allowed, id) && !slices.Contains(known, id) {
			known = append(known, id)
		}
	}
	return known
}

func normalizeUILayout(layout, fallback uiLayout, min, max int) uiLayout {
	if layout.ShowLabels == nil {
		layout.ShowLabels = fallback.ShowLabels
	}
	if !slices.Contains(uiManifest.Destinations, layout.StartRoute) {
		layout.StartRoute = fallback.StartRoute
	}
	if layout.Navigation == nil {
		layout.Navigation = fallback.Navigation
	}
	layout.Navigation = normalizeUIList(layout.Navigation, uiManifest.Destinations, max)
	for _, id := range append(slices.Clone(fallback.Navigation), uiManifest.Destinations...) {
		if len(layout.Navigation) >= min {
			break
		}
		if slices.Contains(uiManifest.Destinations, id) && !slices.Contains(layout.Navigation, id) {
			layout.Navigation = append(layout.Navigation, id)
		}
	}
	if layout.QuickActions == nil {
		layout.QuickActions = fallback.QuickActions
	}
	layout.QuickActions = normalizeUIList(layout.QuickActions, uiManifest.Actions, len(uiManifest.Actions))
	return layout
}

func normalizeUI(p uiPreferences, revision int64) uiPreferences {
	defaults := uiManifest.Defaults
	if p.Version != defaults.Version {
		p = defaults
	}
	p.Revision = &revision
	p.Mobile = normalizeUILayout(p.Mobile, defaults.Mobile, uiManifest.MobileMin, uiManifest.MobileMax)
	p.Desktop = normalizeUILayout(p.Desktop, defaults.Desktop, 0, len(uiManifest.Destinations))
	if p.Dashboard.Widgets == nil {
		p.Dashboard = defaults.Dashboard
	}
	p.Dashboard.Widgets = normalizeUIList(p.Dashboard.Widgets, uiManifest.Widgets, len(uiManifest.Widgets))
	return p
}

func (s *Service) uiPreferences(w http.ResponseWriter, r *http.Request) (any, error) {
	ctx, id := r.Context(), Current(r).ID
	if r.Method == http.MethodGet || r.Method == http.MethodHead {
		var raw []byte
		var revision int64
		err := s.DB.QueryRowContext(ctx, `SELECT document,revision FROM user_ui_preferences WHERE user_id=?`, id).Scan(&raw, &revision)
		if errors.Is(err, sql.ErrNoRows) {
			return uiManifest.Defaults, nil
		}
		if err != nil {
			return nil, err
		}
		var stored uiPreferences
		_ = json.Unmarshal(raw, &stored)
		return normalizeUI(stored, revision), nil
	}
	var input uiPreferences
	if err := web.Decode(w, r, &input); err != nil {
		return nil, err
	}
	if !validUI(input) {
		return nil, web.Error{Status: 400, Code: "invalid_ui_preferences", Message: "Nieprawidłowe ustawienia wyglądu."}
	}
	revision := *input.Revision + 1
	input.Revision = nil
	raw, err := json.Marshal(input)
	if err != nil {
		return nil, err
	}
	// A conditional insert or update keeps revision checks atomic across clients.
	result, err := s.DB.ExecContext(ctx, `INSERT INTO user_ui_preferences(user_id,revision,document)
 SELECT id,?,? FROM users WHERE id=? AND active
 AND (?=0 OR EXISTS(SELECT 1 FROM user_ui_preferences WHERE user_id=users.id))
 ON CONFLICT(user_id) DO UPDATE SET revision=excluded.revision,document=excluded.document
 WHERE user_ui_preferences.revision=?`, revision, raw, id, revision-1, revision-1)
	if err != nil {
		return nil, err
	}
	changed, err := result.RowsAffected()
	if err != nil {
		return nil, err
	}
	if changed == 0 {
		return nil, web.Error{Status: 409, Code: "ui_preferences_stale", Reason: "ui_preferences_stale", Message: "Ustawienia zmieniły się na innym urządzeniu."}
	}
	input.Revision = &revision
	return input, nil
}
