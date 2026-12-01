package web

import (
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"mime"
	"net/http"
	"strings"

	"modernc.org/sqlite"
)

type Error struct {
	Status  int
	Message string
}

func (e Error) Error() string { return e.Message }

func BadRequest(message string) Error { return Error{http.StatusBadRequest, message} }

func Decode(w http.ResponseWriter, r *http.Request, destination any) error {
	mediaType, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if mediaType != "application/json" {
		return Error{http.StatusUnsupportedMediaType, "Oczekiwano danych JSON."}
	}
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64<<10))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(destination); err != nil || decoder.Decode(new(any)) != io.EOF {
		return BadRequest("Nieprawidłowe dane.")
	}
	return nil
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
			failure = Error{http.StatusNotFound, "Nie znaleziono wpisu."}
		case errors.As(err, &sqliteError) && sqliteError.Code()&255 == 19:
			failure = BadRequest("Dane naruszają ograniczenia formularza.")
		default:
			slog.Error("request failed", "method", r.Method, "path", r.URL.Path, "error", err)
			failure = Error{http.StatusInternalServerError, "Nie udało się wykonać operacji."}
		}
		writeJSON(w, failure.Status, map[string]string{"message": failure.Message})
		return
	}
	writeJSON(w, http.StatusOK, value)
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(value); err != nil {
		slog.Error("write JSON", "error", err)
	}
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
