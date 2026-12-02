package updater

import (
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"time"

	"homescore/internal/auth"
	"homescore/internal/maintenance"
	"homescore/internal/web"
)

type API struct {
	Directory string
	Version   string
	Commit    string
}

func (a API) status() (Status, error) {
	var s Status
	err := read(filepath.Join(a.Directory, "public", "status.json"), &s)
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return s, err
	}
	var heartbeat time.Time
	s.Online = err == nil && s.Protocol == Protocol &&
		read(filepath.Join(a.Directory, "public", "heartbeat.json"), &heartbeat) == nil &&
		time.Since(heartbeat) < 20*time.Second
	s.CurrentVersion, s.CurrentCommit = a.Version, a.Commit
	return s, nil
}

func (a API) Register(mux interface{ Handle(string, http.Handler) }, session *auth.Service) {
	mux.Handle("GET /api/admin/updates", session.RequireOwner(func(_ http.ResponseWriter, _ *http.Request) (any, error) {
		s, err := a.status()
		if err == nil && !s.busy() {
			var queued Request
			if read(filepath.Join(a.Directory, "inbox", "request.json"), &queued) == nil && queued.valid() &&
				(s.Operation == nil || s.Operation.ID != queued.ID) {
				s.Operation = &Operation{ID: queued.ID, Phase: "queued"}
			}
		}
		return s, err
	}))
	for method, action := range map[string]string{
		"PUT /api/admin/updates/settings": "configure",
		"POST /api/admin/updates/check":   "check",
		"POST /api/admin/updates/install": "install",
	} {
		mux.Handle(method, session.RequireOwner(func(w http.ResponseWriter, r *http.Request) (any, error) {
			req := Request{ID: maintenance.NewID(), Action: action}
			switch action {
			case "configure":
				var input struct {
					Enabled *bool `json:"enabled"`
				}
				if err := web.Decode(w, r, &input); err != nil {
					return nil, err
				}
				req.Enabled = input.Enabled
			case "install":
				req.Candidate = new(Candidate)
				if err := web.Decode(w, r, req.Candidate); err != nil {
					return nil, err
				}
			case "check":
				if r.ContentLength != 0 {
					return nil, web.BadRequest("Sprawdzenie nie przyjmuje danych.")
				}
			}
			if !req.valid() {
				return nil, web.BadRequest("Nieprawidłowe żądanie aktualizacji.")
			}
			s, err := a.status()
			if err != nil {
				return nil, err
			}
			if !s.Online {
				return nil, web.Error{Status: 503, Code: "updater_unavailable", Message: "Updater na hoście jest niedostępny."}
			}
			if s.busy() {
				return nil, web.Error{Status: 409, Code: "update_busy", Message: "Trwa inna operacja aktualizacji."}
			}
			if req.Candidate != nil && (s.Available == nil || *s.Available != *req.Candidate) {
				return nil, web.Error{Status: 409, Code: "update_changed", Message: "Wydanie się zmieniło. Sprawdź aktualizacje ponownie."}
			}
			path := filepath.Join(a.Directory, "inbox", "request.json")
			if err := write(path, 0600, true, req); err != nil {
				if errors.Is(err, os.ErrExist) {
					var queued Request
					if read(path, &queued) == nil && queued.valid() && queued.Action == action &&
						(action == "check" || action == "install" && *queued.Candidate == *req.Candidate || action == "configure" && *queued.Enabled == *req.Enabled) {
						return Operation{ID: queued.ID, Phase: "queued"}, nil
					}
					return nil, web.Error{Status: 409, Code: "update_busy", Message: "Updater ma już oczekujące żądanie."}
				}
				return nil, err
			}
			return Operation{ID: req.ID, Phase: "queued"}, nil
		}))
	}
}
