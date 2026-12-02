package web

import (
	"context"
	"crypto/rand"
	"fmt"
	"log/slog"
	"net/http"
)

type requestKey struct{}

type response struct {
	http.ResponseWriter
	status int
	detail string
}

func (w *response) Unwrap() http.ResponseWriter { return w.ResponseWriter }

func (w *response) WriteHeader(status int) {
	if w.status == 0 {
		w.status = status
		w.ResponseWriter.WriteHeader(status)
	}
}

func (w *response) Write(data []byte) (int, error) {
	if w.status == 0 {
		w.WriteHeader(http.StatusOK)
	}
	return w.ResponseWriter.Write(data)
}

func noteFailure(r *http.Request, subsystem string, code int) {
	if writer, ok := r.Context().Value(requestKey{}).(*response); ok {
		writer.detail = fmt.Sprintf(" %s (%d).", subsystem, code)
	}
}

func Observe(next http.Handler, record func(level, module, id, message string)) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		id := rand.Text()
		w.Header().Set("X-Request-ID", id)
		writer := &response{ResponseWriter: w}
		r = r.WithContext(context.WithValue(r.Context(), requestKey{}, writer))
		report := func(message string) {
			if record == nil {
				slog.Error(message, "module", "http", "request_id", id)
				return
			}
			record("error", "http", id, message)
		}
		defer func() {
			if failure := recover(); failure != nil {
				if failure == http.ErrAbortHandler {
					panic(failure)
				}
				report("Przerwano obsługę żądania. HTTP 500.")
				if writer.status != 0 {
					panic(http.ErrAbortHandler)
				}
				w.Header().Del("Content-Disposition")
				WriteError(writer, Error{Status: 500, Message: "Nie udało się wykonać operacji."})
				return
			}
			if writer.status >= 500 {
				report(fmt.Sprintf("Błąd obsługi żądania. HTTP %d.%s", writer.status, writer.detail))
			}
		}()
		next.ServeHTTP(writer, r)
	})
}
