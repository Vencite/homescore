package web

import (
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"strings"

	"modernc.org/sqlite"
)

type Error struct {
	Status  int
	Message string
	Code    string
	Reason  string
}

func (e Error) Error() string { return e.Message }

func BadRequest(message string) Error { return Error{Status: http.StatusBadRequest, Message: message} }

func Decode(w http.ResponseWriter, r *http.Request, destination any) error {
	mediaType, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if mediaType != "application/json" {
		return Error{Status: http.StatusUnsupportedMediaType, Message: "Oczekiwano danych JSON."}
	}
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64<<10))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(destination); err != nil || decoder.Decode(new(any)) != io.EOF {
		return BadRequest("Nieprawidłowe dane.")
	}
	return nil
}

type sentResponse struct{}

var Sent sentResponse

type Router interface {
	Handle(string, http.Handler)
	HandleFunc(string, func(http.ResponseWriter, *http.Request))
}

type Handler func(http.ResponseWriter, *http.Request) (any, error)

func (handler Handler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	value, err := handler(w, r)
	if err != nil {
		var failure Error
		var sqliteError *sqlite.Error
		switch {
		case errors.As(err, &failure):
		case errors.Is(err, sql.ErrNoRows):
			failure = Error{Status: http.StatusNotFound, Message: "Nie znaleziono wpisu."}
		case errors.As(err, &sqliteError) && sqliteError.Code()&255 == 19:
			failure = BadRequest("Dane naruszają ograniczenia formularza.")
		default:
			if sqliteError != nil {
				noteFailure(r, "SQLite", sqliteError.Code())
			}
			failure = Error{Status: http.StatusInternalServerError, Message: "Nie udało się wykonać operacji."}
		}
		WriteError(w, failure)
		return
	}
	if value != Sent {
		writeJSON(w, http.StatusOK, value)
	}
}

var statusCodes = map[int]string{
	400: "invalid_request", 401: "unauthenticated", 403: "forbidden", 404: "not_found", 405: "method_not_allowed",
	409: "conflict", 412: "session_changed", 415: "unsupported_media_type", 422: "early_confirmation_required", 429: "rate_limited", 500: "internal_error",
}

func WriteError(w http.ResponseWriter, failure Error) {
	if failure.Code == "" {
		failure.Code = statusCodes[failure.Status]
	}
	w.Header().Set("Cache-Control", "no-store")
	body := map[string]string{"message": failure.Message, "code": failure.Code}
	if failure.Reason != "" {
		body["reason"] = failure.Reason
	}
	writeJSON(w, failure.Status, body)
}

// ServeAPI preserves the router's Allow header when its method check fails.
func ServeAPI(mux *http.ServeMux, w http.ResponseWriter, r *http.Request) {
	_, pattern := mux.Handler(r)
	if pattern != "" {
		mux.ServeHTTP(w, r)
		return
	}
	mux.ServeHTTP(&apiFallback{ResponseWriter: w}, r)
}

type apiFallback struct {
	http.ResponseWriter
	handled bool
}

func (w *apiFallback) WriteHeader(status int) {
	switch status {
	case 404, 405:
		w.handled = true
		w.Header().Del("Content-Type")
		WriteError(w.ResponseWriter, Error{Status: status, Message: http.StatusText(status)})
	default:
		w.ResponseWriter.WriteHeader(status)
	}
}
func (w *apiFallback) Write(p []byte) (int, error) {
	if w.handled {
		return len(p), nil
	}
	return w.ResponseWriter.Write(p)
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	body, err := json.Marshal(value)
	if err != nil {
		// shortcut: never emit a truncated 2xx body when encoding fails
		status = http.StatusInternalServerError
		body, _ = json.Marshal(map[string]string{"message": "Nie udało się wykonać operacji.", "code": "internal_error"})
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_, _ = w.Write(append(body, '\n'))
}

// Read projection shared by DB-backed API endpoints returning rows as JSON.
func List(rows *sql.Rows, err error) ([]json.RawMessage, error) {
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	values := []json.RawMessage{}
	for rows.Next() {
		var value string
		if err := rows.Scan(&value); err != nil {
			return nil, err
		}
		values = append(values, json.RawMessage(value))
	}
	return values, rows.Err()
}

func One(row *sql.Row) (json.RawMessage, error) {
	var value string
	err := row.Scan(&value)
	return json.RawMessage(value), err
}

func Text(value string, maxLength int) bool {
	return strings.TrimSpace(value) != "" && len([]rune(value)) <= maxLength
}
