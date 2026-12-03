package completions

import (
	"bytes"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"

	"homescore/internal/auth"
	"homescore/internal/reminders"
	"homescore/internal/scoring"
	"homescore/internal/web"
)

type details struct {
	Date   string   `json:"completed_at"`
	Week   string   `json:"week_start"`
	Note   string   `json:"note"`
	Name   string   `json:"name"`
	Points *float64 `json:"points"`
}

func (d *details) validate(today string) error {
	if d.Date == "" {
		d.Date = today
	}
	if !validDate(d.Date) || len([]rune(d.Note)) > 2000 {
		return web.BadRequest("Nieprawidłowa data lub notatka.")
	}
	if d.Week == "" {
		date, _ := time.Parse(time.DateOnly, d.Date)
		d.Week = scoring.Dates(date).WeekStart
	}
	if !scoring.ValidWeek(d.Week) {
		return web.BadRequest("Wybierz poniedziałek tygodnia rozliczeniowego.")
	}
	d.Name = strings.TrimSpace(d.Name)
	if (d.Name != "" && !web.Text(d.Name, 160)) || (d.Points != nil && (*d.Points <= 0 || *d.Points > 100 || d.Name == "")) {
		return web.BadRequest("Podaj nazwę i dodatnią liczbę punktów.")
	}
	return nil
}

func (s Service) create(w http.ResponseWriter, r *http.Request) (any, error) {
	var input struct {
		details
		Reminder     string    `json:"reminder,omitempty"`
		ConfirmEarly bool      `json:"confirm_early,omitempty"`
		Key          string    `json:"idempotency_key"`
		Task         string    `json:"task"`
		Category     string    `json:"category"`
		Room         string    `json:"room"`
		CoveredTasks *[]string `json:"covered_tasks,omitempty"`
		Recipient    *string   `json:"recipient,omitempty"`
	}
	if err := web.Decode(w, r, &input); err != nil {
		return nil, err
	}
	if !web.Text(input.Key, 128) {
		return nil, web.BadRequest("Brak identyfikatora zapisu.")
	}
	if input.Reminder != "" && !auth.AllowsScope(r, "reminders:write") {
		return nil, web.Error{Status: 403, Message: "Token nie ma dostępu do przypomnień."}
	}
	if input.Recipient != nil {
		if r.Header.Get("Authorization") != "" {
			return nil, web.Error{Status: http.StatusForbidden, Code: "completion_recipient_session", Message: "Wybór domownika wymaga zalogowania."}
		}
		if !web.Text(*input.Recipient, 160) {
			return nil, web.BadRequest("Wybierz domownika.")
		}
		if input.Task == "" || input.Reminder != "" {
			return nil, web.Error{Status: http.StatusBadRequest, Code: "completion_recipient_catalogue", Message: "Wybór domownika dotyczy wykonań z katalogu."}
		}
	}
	confirmEarly := input.ConfirmEarly
	input.ConfirmEarly = false
	payload, err := json.Marshal(input)
	if err != nil {
		return nil, err
	}
	// Anonymous fields are included in the hash before applying time-dependent defaults.
	hash := sha256.Sum256(payload)
	ctx, user := r.Context(), auth.Current(r).ID
	today := time.Now().In(s.Location).Format(time.DateOnly)
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	beneficiary := user
	var creator sql.NullString
	if input.Recipient != nil {
		err := tx.QueryRowContext(ctx, `SELECT recipient.id FROM users actor JOIN users recipient ON recipient.household=actor.household
			WHERE actor.id=? AND actor.active AND recipient.id=? AND recipient.active`, user, *input.Recipient).Scan(&beneficiary)
		if errors.Is(err, sql.ErrNoRows) {
			return nil, web.Error{Status: http.StatusNotFound, Code: "completion_recipient_unavailable", Message: "Ten domownik jest niedostępny."}
		}
		if err != nil {
			return nil, err
		}
		if beneficiary != user {
			creator = sql.NullString{String: user, Valid: true}
		}
	}
	var id string
	var previous []byte
	err = tx.QueryRowContext(ctx, "SELECT completion_id,payload_hash FROM completion_requests WHERE user_id=? AND request_key=?", user, input.Key).Scan(&id, &previous)
	if err == nil {
		if !bytes.Equal(previous, hash[:]) {
			return nil, web.Error{Status: 409, Code: "idempotency_conflict", Message: "Identyfikator został użyty do innego wpisu."}
		}
		return web.One(tx.QueryRowContext(ctx, logProjection(r)+" WHERE l.id=?", today, today, user, id))
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}
	if err := input.details.validate(today); err != nil {
		return nil, err
	}
	if input.Reminder != "" && (input.Task == "" || input.Date > today) {
		return nil, web.Error{Status: 400, Reason: "reminder_actual_required", Message: "Przypomnienie wymaga rzeczywistego wykonania zadania."}
	}
	id = rand.Text()
	if input.Reminder != "" {
		if err := reminders.LinkCompletion(ctx, tx, input.Reminder, user, input.Task, id); err != nil {
			return nil, err
		}
	}
	const insert = `INSERT INTO completions (id,task,user_id,completed_at,week_start,counts_toward_goal,points,task_name,room,room_name,room_icon,category,category_name,category_kind,note,created_by) `
	var result sql.Result
	if input.Task != "" {
		if input.Points != nil || input.Name != "" || input.Category != "" || input.Room != "" {
			return nil, web.BadRequest("Wybierz zadanie z katalogu lub wpis jednorazowy.")
		}
		if !confirmEarly {
			var lastDate sql.NullString
			err := tx.QueryRowContext(ctx, `SELECT MAX(l.completed_at) FROM tasks t JOIN task_executions l ON l.task=t.id
    WHERE t.id=? AND NOT t.deleted AND t.is_active AND l.completed_at<=?
      AND (t.scope='shared' OR l.user_id=?) AND (l.coverage_scope IS NULL OR l.coverage_scope=t.scope)
      AND (ABS(julianday(l.completed_at)-julianday(?))<t.min_gap_days OR
           (l.coverage_scope IS NOT NULL AND l.completed_at=?))`, input.Task, today, beneficiary, input.Date, input.Date).Scan(&lastDate)
			if err != nil {
				return nil, err
			}
			if lastDate.Valid {
				var covered bool
				err := tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM task_executions l JOIN tasks t ON t.id=l.task
				 WHERE t.id=? AND l.coverage_scope=t.scope AND l.completed_at=? AND l.completed_at<=?
				   AND (t.scope='shared' OR l.user_id=?))`, input.Task, input.Date, today, beneficiary).Scan(&covered)
				if err != nil {
					return nil, err
				}
				if covered {
					return nil, web.Error{Status: 422, Reason: "already_covered", Message: "To zadanie zostało już wykonane w ramach innego zadania tego dnia."}
				}
				return nil, web.Error{Status: 422, Message: "Wykonanie z " + lastDate.String + " mieści się w minimalnym odstępie dla tego zadania."}
			}
		}
		result, err = tx.ExecContext(ctx, insert+`SELECT ?,t.id,?,?,?,t.counts_toward_weekly_goal,t.points,t.name,r.id,COALESCE(r.name,''),COALESCE(r.icon,''),c.id,c.name,c.kind,?,?
   FROM tasks t LEFT JOIN rooms r ON r.id=t.room JOIN categories c ON c.id=t.category WHERE t.id=? AND NOT t.deleted AND t.is_active AND t.archived_at=''`, id, beneficiary, input.Date, input.Week, input.Note, creator, input.Task)
	} else {
		if input.CoveredTasks != nil {
			return nil, web.BadRequest("Zadania składowe wymagają zadania z katalogu.")
		}
		if input.Points == nil {
			return nil, web.BadRequest("Podaj punkty obowiązku.")
		}
		if input.Category == "" {
			input.Category = "other"
		}
		result, err = tx.ExecContext(ctx, insert+`SELECT ?,NULL,?,?,?,1,?,?,r.id,COALESCE(r.name,''),COALESCE(r.icon,''),c.id,c.name,c.kind,?,NULL
   FROM categories c LEFT JOIN rooms r ON r.id=? AND NOT r.deleted AND r.is_active WHERE c.id=? AND NOT c.deleted AND c.is_active AND (?='' OR r.id IS NOT NULL)`, id, user, input.Date, input.Week, *input.Points, input.Name, input.Note, input.Room, input.Category, input.Room)
	}
	if err != nil {
		return nil, err
	}
	count, err := result.RowsAffected()
	if err != nil {
		return nil, err
	}
	if count == 0 {
		return nil, web.Error{Status: 409, Message: "Zadanie, kategoria lub pomieszczenie jest niedostępne."}
	}

	if input.Task != "" {
		if err := snapshotCoverage(ctx, tx, id, input.Task, input.CoveredTasks); err != nil {
			return nil, err
		}
	}
	if _, err = tx.ExecContext(ctx, "INSERT INTO completion_requests VALUES (?,?,?,?)", user, input.Key, hash[:], id); err != nil {
		return nil, err
	}
	saved, err := web.One(tx.QueryRowContext(ctx, logProjection(r)+" WHERE l.id=?", today, today, user, id))
	if err != nil {
		return nil, err
	}
	return saved, tx.Commit()
}

func (s Service) correct(w http.ResponseWriter, r *http.Request) (any, error) {
	var input struct {
		details
		Category *string `json:"category"`
		Room     *string `json:"room"`
	}
	if err := web.Decode(w, r, &input); err != nil {
		return nil, err
	}
	today := time.Now().In(s.Location).Format(time.DateOnly)
	if input.Date == "" {
		return nil, web.BadRequest("Podaj datę wykonania.")
	}
	if err := input.validate(today); err != nil {
		return nil, err
	}
	ctx, user, id := r.Context(), auth.Current(r).ID, r.PathValue("id")
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	var task, room sql.NullString
	var category, roomName, roomIcon, categoryName, kind string
	err = tx.QueryRowContext(ctx, `SELECT task,room,category,room_name,room_icon,category_name,category_kind
  FROM completions WHERE id=? AND user_id=?`, id, user).Scan(&task, &room, &category, &roomName, &roomIcon, &categoryName, &kind)
	if err != nil {
		return nil, err
	}
	if input.Date > today {
		var linked bool
		if err := tx.QueryRowContext(ctx, "SELECT EXISTS(SELECT 1 FROM reminders WHERE completion=?)", id).Scan(&linked); err != nil {
			return nil, err
		}
		if linked {
			return nil, web.Error{Status: 400, Reason: "reminder_actual_required", Message: "Przypomnienie wymaga rzeczywistego wykonania zadania."}
		}
	}
	if task.Valid && (input.Name != "" || input.Points != nil || input.Category != nil || input.Room != nil) {
		return nil, web.BadRequest("Wpis katalogowy zachowuje dane zadania z dnia zapisu.")
	}
	if input.Category != nil && *input.Category != category {
		category = *input.Category
		if category == "" {
			category = "other"
		}
		if err := tx.QueryRowContext(ctx, "SELECT name,kind FROM categories WHERE id=? AND NOT deleted AND is_active", category).Scan(&categoryName, &kind); err != nil {
			return nil, err
		}
	}
	if input.Room != nil && *input.Room != room.String {
		room = sql.NullString{String: *input.Room, Valid: *input.Room != ""}
		roomName, roomIcon = "", ""
		if room.Valid {
			if err := tx.QueryRowContext(ctx, "SELECT name,icon FROM rooms WHERE id=? AND NOT deleted AND is_active", room).Scan(&roomName, &roomIcon); err != nil {
				return nil, err
			}
		}
	}
	result, err := tx.ExecContext(ctx, `UPDATE completions SET completed_at=?,week_start=?,note=?,
  task_name=COALESCE(NULLIF(?,''),task_name),points=COALESCE(?,points),
  room=?,room_name=?,room_icon=?,category=?,category_name=?,category_kind=? WHERE id=? AND user_id=?`,
		input.Date, input.Week, input.Note, input.Name, input.Points, room, roomName, roomIcon, category, categoryName, kind, id, user)
	if err != nil {
		return nil, err
	}
	count, err := result.RowsAffected()
	if err != nil {
		return nil, err
	}
	if count == 0 {
		return nil, sql.ErrNoRows
	}
	saved, err := web.One(tx.QueryRowContext(ctx, logProjection(r)+" WHERE l.id=?", today, today, user, id))
	if err != nil {
		return nil, err
	}
	return saved, tx.Commit()
}
