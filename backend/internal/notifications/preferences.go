// Package notifications decides which household events reach a member's devices.
package notifications

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"time"

	"homescore/internal/auth"
	"homescore/internal/push"
	"homescore/internal/recommendations"
	"homescore/internal/web"
)

type Service struct {
	DB          *sql.DB
	Location    *time.Location
	Push        *push.Service
	Suggestions recommendations.Service
}

type Preferences struct {
	ReminderDone    bool `json:"reminderDone"`
	GoalReached     bool `json:"goalReached"`
	Progress        bool `json:"progress"`
	Behind          bool `json:"behind"`
	Activity        bool `json:"activity"`
	Suggestions     bool `json:"suggestions"`
	SuggestionsHour int  `json:"suggestionsHour"`
	GoalClose       bool `json:"goalClose"`
	WeeklySummary   bool `json:"weeklySummary"`
}

func (s Service) Register(mux web.Router, session *auth.Service) {
	mux.Handle("GET /api/push/preferences", session.RequireSession(func(_ http.ResponseWriter, r *http.Request) (any, error) {
		return read(r.Context(), s.DB, auth.Current(r).ID)
	}))
	mux.Handle("PATCH /api/push/preferences", session.RequireSession(s.save))
}

type reader interface {
	QueryRowContext(context.Context, string, ...any) *sql.Row
}

func read(ctx context.Context, db reader, user string) (Preferences, error) {
	preferences := Preferences{ReminderDone: true, GoalReached: true, SuggestionsHour: 17}
	var document []byte
	err := db.QueryRowContext(ctx, "SELECT document FROM notification_preferences WHERE user_id=?", user).Scan(&document)
	if errors.Is(err, sql.ErrNoRows) {
		return preferences, nil
	}
	if err != nil {
		return preferences, err
	}
	return preferences, json.Unmarshal(document, &preferences)
}

func (s Service) save(w http.ResponseWriter, r *http.Request) (any, error) {
	ctx, user := r.Context(), auth.Current(r).ID
	var patch json.RawMessage
	if err := web.Decode(w, r, &patch); err != nil {
		return nil, err
	}
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	preferences, err := read(ctx, tx, user)
	if err != nil {
		return nil, err
	}
	if err := apply(patch, &preferences); err != nil {
		return nil, web.BadRequest("Nieprawidłowe ustawienia powiadomień.")
	}
	document, err := json.Marshal(preferences)
	if err != nil {
		return nil, err
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO notification_preferences VALUES (?,?)
 ON CONFLICT(user_id) DO UPDATE SET document=excluded.document`, user, string(document)); err != nil {
		return nil, err
	}
	return preferences, tx.Commit()
}
