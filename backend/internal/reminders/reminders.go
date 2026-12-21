package reminders

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"

	"homescore/internal/auth"
	"homescore/internal/push"
	"homescore/internal/web"
)

type Service struct {
	DB       *sql.DB
	Location *time.Location
	Push     *push.Service
	// Now replaces the local clock in tests.
	Now func() time.Time
}

func (s Service) Register(mux web.Router, require func(web.Handler) http.Handler) {
	mux.Handle("GET /api/reminders", require(s.list))
	mux.Handle("GET /api/reminders/{id}", require(s.detail))
	mux.Handle("POST /api/reminders", require(s.create))
	mux.Handle("PATCH /api/reminders/{id}", require(s.edit))
	mux.Handle("POST /api/reminders/{id}/resolve", require(s.resolve))
	mux.Handle("POST /api/reminders/{id}/cancel", require(s.cancel))
}

const projection = `SELECT json_object('id',r.id,'sender',r.sender,'recipient',r.recipient,
 'senderName',r.sender_name,'recipientName',r.recipient_name,'kind',r.kind,'text',r.text,'task',r.task,
 'taskAvailable',json(CASE WHEN EXISTS(SELECT 1 FROM tasks t WHERE t.id=r.task AND NOT t.deleted AND t.is_active AND t.archived_at='') THEN 'true' ELSE 'false' END),
 'note',r.note,'due',r.due,'status',r.status,'created',r.created,'updated',r.updated,'resolved',r.resolved,'completion',r.completion,'cancellationReason',r.cancellation_reason)
 FROM reminders r`

func (s Service) list(_ http.ResponseWriter, r *http.Request) (any, error) {
	q := r.URL.Query()
	actor := auth.Current(r).ID
	field := "recipient"
	switch q.Get("direction") {
	case "", "received":
	case "sent":
		field = "sender"
	default:
		return nil, web.BadRequest("Nieprawidłowy kierunek.")
	}
	status := q.Get("status")
	switch status {
	case "", "pending", "history", "done", "dismissed", "cancelled":
	default:
		return nil, web.BadRequest("Nieprawidłowy stan.")
	}
	offset := 0
	if value := q.Get("offset"); value != "" {
		var err error
		offset, err = strconv.Atoi(value)
		if err != nil || offset < 0 {
			return nil, web.BadRequest("Nieprawidłowa strona.")
		}
	}
	rows, err := s.DB.QueryContext(r.Context(), projection+" WHERE r."+field+"=? AND (?='' OR status=? OR (?='history' AND status<>'pending')) ORDER BY status<>'pending',CASE WHEN status='pending' THEN due='' ELSE 0 END,CASE WHEN status='pending' THEN due ELSE '' END,created DESC,id DESC LIMIT 51 OFFSET ?", actor, status, status, status, offset)
	result, err := web.List(rows, err)
	if err != nil {
		return nil, err
	}
	items := result
	var pending int
	if err := s.DB.QueryRowContext(r.Context(), "SELECT count(*) FROM reminders WHERE recipient=? AND status='pending'", actor).Scan(&pending); err != nil {
		return nil, err
	}
	return map[string]any{"items": items[:min(50, len(items))], "pending": pending, "more": len(items) > 50}, nil
}

type querier interface {
	QueryRowContext(context.Context, string, ...any) *sql.Row
}

func read(ctx context.Context, db querier, id, actor string) (any, error) {
	return web.One(db.QueryRowContext(ctx, projection+" WHERE r.id=? AND (sender=? OR recipient=?)", id, actor, actor))
}

func (s Service) detail(_ http.ResponseWriter, r *http.Request) (any, error) {
	return read(r.Context(), s.DB, r.PathValue("id"), auth.Current(r).ID)
}

type content struct {
	Kind string `json:"kind"`
	Text string `json:"text"`
	Task string `json:"task"`
	Note string `json:"note"`
	Due  string `json:"due"`
}

func (c *content) validate() error {
	c.Text, c.Note = strings.TrimSpace(c.Text), strings.TrimSpace(c.Note)
	if c.Due != "" {
		day, err := time.Parse(time.DateOnly, c.Due)
		if err != nil || day.Year() < 1 {
			return web.BadRequest("Podaj prawidłowy termin.")
		}
	}
	switch c.Kind {
	case "text":
		if web.Text(c.Text, 500) && c.Task == "" && c.Note == "" {
			return nil
		}
	case "catalogue":
		if c.Text == "" && web.Text(c.Task, 160) && len([]rune(c.Note)) <= 500 {
			return nil
		}
	}
	return web.BadRequest("Podaj treść lub wybierz zadanie.")
}
func (c content) snapshot(ctx context.Context, tx *sql.Tx) (string, any, error) {
	if c.Kind == "text" {
		return c.Text, nil, nil
	}
	var name string
	err := tx.QueryRowContext(ctx, "SELECT name FROM tasks WHERE id=? AND NOT deleted AND is_active AND archived_at=''", c.Task).Scan(&name)
	if errors.Is(err, sql.ErrNoRows) {
		err = web.Error{Status: 409, Reason: "reminder_task_unavailable", Message: "Zadanie jest niedostępne."}
	}
	return name, c.Task, err
}

func (s Service) create(w http.ResponseWriter, r *http.Request) (any, error) {
	var input struct {
		content
		Recipient string `json:"recipient"`
		Key       string `json:"idempotency_key"`
	}
	if err := web.Decode(w, r, &input); err != nil {
		return nil, err
	}
	actor, ctx := auth.Current(r).ID, r.Context()
	if input.Recipient == actor || !web.Text(input.Recipient, 160) || !web.Text(input.Key, 128) {
		return nil, web.BadRequest("Wybierz domownika i podaj identyfikator zapisu.")
	}
	if err := input.validate(); err != nil {
		return nil, err
	}
	packed, err := json.Marshal(input)
	if err != nil {
		return nil, err
	}
	hash := sha256.Sum256(packed)
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	var id string
	var prior []byte
	err = tx.QueryRowContext(ctx, "SELECT reminder,payload_hash FROM reminder_requests WHERE sender=? AND request_key=?", actor, input.Key).Scan(&id, &prior)
	if err == nil {
		if !bytes.Equal(hash[:], prior) {
			return nil, web.Error{Status: 409, Code: "idempotency_conflict", Message: "Identyfikator został użyty do innego wpisu."}
		}
		return read(ctx, tx, id, actor)
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}
	var recent int
	if err := tx.QueryRowContext(ctx, `SELECT count(*) FROM reminders WHERE sender=? AND created>=strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 minute')`, actor).Scan(&recent); err != nil {
		return nil, err
	}
	if recent >= 30 {
		return nil, web.Error{Status: 429, Message: "Odczekaj chwilę przed wysłaniem kolejnego przypomnienia."}
	}
	name, task, err := input.snapshot(ctx, tx)
	if err != nil {
		return nil, err
	}
	// A reminder sent on its due date after the daily announcement is announced once, now.
	announced := ""
	if now := s.now(); input.Due == now.Format(time.DateOnly) && now.Hour() >= dueHour {
		announced = input.Due
	}
	id = rand.Text()
	result, err := tx.ExecContext(ctx, `INSERT INTO reminders(id,household,sender,recipient,sender_name,recipient_name,kind,text,task,note,due,due_notified)
 SELECT ?,s.household,s.id,u.id,s.name,u.name,?,?,?,?,?,? FROM users s JOIN users u ON u.household=s.household
 WHERE s.id=? AND u.id=? AND s.active AND u.active`, id, input.Kind, name, task, input.Note, input.Due, announced, actor, input.Recipient)
	if err != nil {
		return nil, err
	}
	n, err := result.RowsAffected()
	if err != nil {
		return nil, err
	}
	if n == 0 {
		return nil, web.Error{Status: 409, Reason: "reminder_recipient_unavailable", Message: "Domownik jest niedostępny."}
	}
	if _, err := tx.ExecContext(ctx, "INSERT INTO reminder_requests VALUES (?,?,?,?)", actor, input.Key, hash[:], id); err != nil {
		return nil, err
	}
	value, err := finish(ctx, tx, id, actor)
	if err == nil {
		s.announce(ctx, id)
	}
	return value, err
}

func pending(ctx context.Context, tx *sql.Tx, id, actor, field string) (string, sql.NullString, error) {
	var kind, status string
	var task sql.NullString
	err := tx.QueryRowContext(ctx, "SELECT kind,task,status FROM reminders WHERE id=? AND "+field+"=? AND EXISTS(SELECT 1 FROM users WHERE id=reminders."+field+" AND active)", id, actor).Scan(&kind, &task, &status)
	if err == nil && status != "pending" {
		err = web.Error{Status: 409, Reason: "reminder_closed", Message: "Przypomnienie zostało już zamknięte."}
	}
	return kind, task, err
}
func finish(ctx context.Context, tx *sql.Tx, id, actor string) (any, error) {
	value, err := read(ctx, tx, id, actor)
	if err != nil {
		return nil, err
	}
	return value, tx.Commit()
}
func (s Service) edit(w http.ResponseWriter, r *http.Request) (any, error) {
	var input content
	if err := web.Decode(w, r, &input); err != nil {
		return nil, err
	}
	if err := input.validate(); err != nil {
		return nil, err
	}
	ctx, actor, id := r.Context(), auth.Current(r).ID, r.PathValue("id")
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	kind, oldTask, err := pending(ctx, tx, id, actor, "sender")
	if err != nil {
		return nil, err
	}
	if kind == "catalogue" && input.Kind == kind && oldTask.String == input.Task {
		_, err = tx.ExecContext(ctx, "UPDATE reminders SET note=?,due=?,updated=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?", input.Note, input.Due, id)
	} else {
		name, task, snapshotErr := input.snapshot(ctx, tx)
		if snapshotErr != nil {
			return nil, snapshotErr
		}
		_, err = tx.ExecContext(ctx, "UPDATE reminders SET kind=?,text=?,task=?,note=?,due=?,updated=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?", input.Kind, name, task, input.Note, input.Due, id)
	}
	if err != nil {
		return nil, err
	}
	return finish(ctx, tx, id, actor)
}
func (s Service) resolve(w http.ResponseWriter, r *http.Request) (any, error) {
	var input struct {
		Outcome string `json:"outcome"`
	}
	if err := web.Decode(w, r, &input); err != nil {
		return nil, err
	}
	if input.Outcome != "done" && input.Outcome != "dismissed" {
		return nil, web.BadRequest("Nieprawidłowy wynik.")
	}
	return s.transition(r, "recipient", input.Outcome)
}
func (s Service) cancel(_ http.ResponseWriter, r *http.Request) (any, error) {
	return s.transition(r, "sender", "cancelled")
}
func (s Service) transition(r *http.Request, field, status string) (any, error) {
	ctx, actor, id := r.Context(), auth.Current(r).ID, r.PathValue("id")
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	if _, _, err := pending(ctx, tx, id, actor, field); err != nil {
		return nil, err
	}
	if err := setStatus(ctx, tx, id, status, nil); err != nil {
		return nil, err
	}
	return finish(ctx, tx, id, actor)
}
func setStatus(ctx context.Context, tx *sql.Tx, id, status string, completion any) error {
	_, err := tx.ExecContext(ctx, `UPDATE reminders SET status=?,completion=?,resolved=strftime('%Y-%m-%dT%H:%M:%fZ','now'),updated=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?`, status, completion, id)
	return err
}
func LinkCompletion(ctx context.Context, tx *sql.Tx, id, actor, task, completion string) error {
	kind, requested, err := pending(ctx, tx, id, actor, "recipient")
	if err != nil {
		return err
	}
	if kind != "catalogue" || requested.String != task {
		return web.BadRequest("Wybierz zadanie z tego przypomnienia.")
	}
	return setStatus(ctx, tx, id, "done", completion)
}
