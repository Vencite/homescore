package maintenance

import (
	"context"
	"errors"
	"io"
	"net/http"
	"path/filepath"
	"slices"
	"time"

	"homescore/internal/auth"
	"homescore/internal/web"
)

func (s *Service) Register(mux *http.ServeMux, session *auth.Service) {
	mux.Handle("GET /api/admin/backups", session.RequireOwner(func(_ http.ResponseWriter, _ *http.Request) (any, error) {
		status, err := s.Status()
		return status, httpError(err)
	}))
	mux.Handle("PUT /api/admin/backup-settings", session.RequireOwner(func(w http.ResponseWriter, r *http.Request) (any, error) {
		var input struct {
			Config
			Enabled *bool `json:"enabled"`
		}
		if err := web.Decode(w, r, &input); err != nil {
			return nil, err
		}
		if input.Enabled == nil {
			return nil, httpError(ErrInvalid)
		}
		input.Config.Enabled = *input.Enabled
		if err := s.Configure(input.Config); err != nil {
			return nil, httpError(err)
		}
		return input.Config, nil
	}))
	mux.Handle("POST /api/admin/backups", session.RequireOwner(func(_ http.ResponseWriter, r *http.Request) (any, error) {
		if r.ContentLength != 0 {
			return nil, web.BadRequest("Żądanie utworzenia kopii nie przyjmuje danych.")
		}
		backup, err := s.Create(r.Context(), Manual, false)
		return backup, httpError(err)
	}))
	mux.Handle("GET /api/admin/backups/{id}/zip", session.RequireOwner(s.download))
	mux.Handle("GET /api/admin/diagnostics", session.RequireOwner(func(_ http.ResponseWriter, _ *http.Request) (any, error) {
		events, err := s.journal(nil)
		slices.Reverse(events)
		return events, httpError(err)
	}))
	mux.Handle("GET /api/admin/diagnostics/download", session.RequireOwner(func(w http.ResponseWriter, _ *http.Request) (any, error) {
		events, err := s.journal(nil)
		if err == nil {
			w.Header().Set("Content-Disposition", `attachment; filename="homescore-diagnostyka.json"`)
		}
		return events, httpError(err)
	}))
}

func httpError(err error) error {
	switch {
	case err == nil:
		return nil
	case errors.Is(err, ErrBusy):
		return web.Error{Status: 409, Message: Message(err), Code: "maintenance_busy"}
	case errors.Is(err, ErrBudget):
		return web.Error{Status: 409, Message: Message(err), Code: "backup_budget_exceeded"}
	case errors.Is(err, ErrSpace):
		return web.Error{Status: 507, Message: Message(err), Code: "insufficient_storage"}
	case errors.Is(err, ErrNotFound):
		return web.Error{Status: 404, Message: Message(err)}
	case errors.Is(err, ErrInvalid):
		return web.BadRequest(Message(err))
	default:
		return web.Error{Status: 500, Message: Message(err)}
	}
}

func (s *Service) download(w http.ResponseWriter, r *http.Request) (any, error) {
	if r.Method != http.MethodGet {
		w.Header().Set("Allow", "GET")
		return nil, web.Error{Status: 405, Message: "Użyj metody GET."}
	}
	id := r.PathValue("id")
	if !idPattern.MatchString(id) {
		return nil, httpError(ErrNotFound)
	}
	if err := s.prepare(); err != nil {
		return nil, httpError(err)
	}
	download, err := flock(filepath.Join(s.Directory, ".homescore-download.lock"), false, true)
	if err != nil {
		return nil, httpError(err)
	}
	defer download.Close()
	lock, err := s.lock(true, false)
	if err != nil {
		return nil, httpError(err)
	}
	defer lock.Close()
	backups, err := s.catalog()
	if err != nil {
		return nil, httpError(err)
	}
	for _, backup := range backups {
		if backup.ID != id {
			continue
		}
		ctx, cancel := context.WithTimeout(r.Context(), 30*time.Minute)
		defer cancel()
		if err := setTransferDeadline(w, 2*time.Minute); err != nil {
			return nil, httpError(err)
		}
		check, stopCheck := context.WithTimeout(ctx, 2*time.Minute)
		file, err := s.verifiedFile(check, backup)
		stopCheck()
		if err != nil {
			if r.Context().Err() == nil {
				s.Record("error", "backup", id, "Kopia nie przeszła weryfikacji przed pobraniem.")
			}
			return nil, httpError(err)
		}
		defer file.Close()
		w.Header().Set("Content-Type", "application/zip")
		w.Header().Set("Content-Disposition", `attachment; filename="homescore-backup-`+backup.Created.UTC().Format("20060102-150405")+`.zip"`)
		writer := zipResponse{w, ctx}
		if err := writeZIP(writer, filepath.Join(s.Directory, id), file); err != nil {
			if r.Context().Err() == nil {
				s.Record("error", "backup", id, "Przerwano przesyłanie kopii.")
			}
			panic(http.ErrAbortHandler)
		}
		return web.Sent, nil
	}
	return nil, httpError(ErrNotFound)
}

type zipResponse struct {
	http.ResponseWriter
	context.Context
}

func (w zipResponse) Write(data []byte) (int, error) {
	if err := w.Err(); err != nil {
		return 0, err
	}
	// Bound stalls without placing the entire archive under the normal HTTP timeout.
	if err := setTransferDeadline(w.ResponseWriter, 30*time.Second); err != nil {
		return 0, err
	}
	return w.ResponseWriter.Write(data)
}

func setTransferDeadline(w http.ResponseWriter, timeout time.Duration) error {
	err := http.NewResponseController(w).SetWriteDeadline(time.Now().Add(timeout))
	if errors.Is(err, http.ErrNotSupported) {
		return nil
	}
	return err
}

type contextReader struct {
	context.Context
	io.Reader
}

func (r contextReader) Read(data []byte) (int, error) {
	if err := r.Err(); err != nil {
		return 0, err
	}
	return r.Reader.Read(data)
}
