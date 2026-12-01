package completions

import (
	"crypto/rand"
	"database/sql"
	"net/http"
	"time"

	"homescore/internal/auth"
	"homescore/internal/web"
)

type Service struct {
	DB       *sql.DB
	Location *time.Location
}

func (s Service) Register(mux *http.ServeMux, require func(web.Handler) http.Handler) {
	mux.Handle("GET /api/completions", require(s.list))
	mux.Handle("POST /api/completions", require(s.create))
	mux.Handle("DELETE /api/completions/{id}", require(s.remove))
}

const selectLog = `
	SELECT json_object('id',l.id,'task',l.task,'user',l.user_id,'completed_at',l.completed_at,
		'is_today',json(CASE WHEN l.completed_at=? THEN 'true' ELSE 'false' END),
		'is_mine',json(CASE WHEN l.user_id=? THEN 'true' ELSE 'false' END),
		'created',l.created,'points_snapshot',l.points,'task_name_snapshot',l.task_name,'note',l.note,
		'expand',json_object(
			'user',json_object('id',u.id,'name',u.name,'email',u.email,'avatar',u.avatar_version,'role',u.role),
			'task',json_object('id',l.task,'room',l.room,'category',l.category,'name',l.task_name,
				'expand',json_object('room',json_object('id',l.room,'name',l.room_name,'icon',l.room_icon),
					'category',json_object('id',l.category,'name',l.category_name,'kind',l.category_kind)))))
	FROM completions l JOIN users u ON u.id=l.user_id `

func (s Service) list(_ http.ResponseWriter, r *http.Request) (any, error) {
	query := r.URL.Query()
	from, to := query.Get("dateFrom"), query.Get("dateTo")
	for _, date := range []string{from, to} {
		if date != "" && !validDate(date) {
			return nil, web.BadRequest("Podaj datę w formacie RRRR-MM-DD.")
		}
	}
	if from != "" && to != "" && from > to {
		return nil, web.BadRequest("Początek zakresu jest po jego końcu.")
	}
	// The columns in filters are fixed. Query parameter values are bound separately.
	where := " WHERE 1=1"
	args := []any{time.Now().In(s.Location).Format(time.DateOnly), auth.Current(r).ID}
	for _, filter := range []struct{ field, value string }{
		{"l.user_id=", query.Get("user")}, {"l.task=", query.Get("task")}, {"l.room=", query.Get("room")},
		{"l.completed_at>=", from}, {"l.completed_at<=", to},
	} {
		if filter.value != "" {
			where += " AND " + filter.field + "?"
			args = append(args, filter.value)
		}
	}
	return web.List(s.DB.QueryContext(r.Context(), selectLog+where+" ORDER BY l.completed_at DESC,l.created DESC,l.rowid DESC", args...))
}

func validDate(value string) bool {
	day, err := time.Parse(time.DateOnly, value)
	return err == nil && day.Year() >= 1
}

func (s Service) create(w http.ResponseWriter, r *http.Request) (any, error) {
	var input struct {
		Task string `json:"task"`
		Date string `json:"completed_at"`
		Note string `json:"note"`
	}
	if err := web.Decode(w, r, &input); err != nil {
		return nil, err
	}
	if input.Date == "" {
		input.Date = time.Now().In(s.Location).Format(time.DateOnly)
	}
	if !validDate(input.Date) || !web.Text(input.Task, 64) || len([]rune(input.Note)) > 2000 {
		return nil, web.BadRequest("Nieprawidłowe zadanie, data lub notatka.")
	}
	ctx := r.Context()
	id := rand.Text()
	result, err := s.DB.ExecContext(ctx, `
		INSERT INTO completions (id,task,user_id,completed_at,points,task_name,room,room_name,room_icon,category,category_name,category_kind,note)
		SELECT ?,t.id,?,?,t.points,t.name,r.id,r.name,r.icon,c.id,c.name,c.kind,?
		FROM tasks t JOIN rooms r ON r.id=t.room JOIN categories c ON c.id=t.category
		WHERE t.id=? AND t.is_active AND t.archived_at=''`, id, auth.Current(r).ID, input.Date, input.Note, input.Task)
	if err != nil {
		return nil, err
	}
	count, err := result.RowsAffected()
	if err != nil {
		return nil, err
	}
	if count == 0 {
		return nil, web.Error{Status: http.StatusConflict, Message: "Zadanie jest niedostępne."}
	}
	return web.One(s.DB.QueryRowContext(ctx, selectLog+" WHERE l.id=?", time.Now().In(s.Location).Format(time.DateOnly), auth.Current(r).ID, id))
}

func (s Service) remove(_ http.ResponseWriter, r *http.Request) (any, error) {
	result, err := s.DB.ExecContext(r.Context(), "DELETE FROM completions WHERE id=? AND user_id=?", r.PathValue("id"), auth.Current(r).ID)
	if err != nil {
		return nil, err
	}
	count, err := result.RowsAffected()
	if err == nil && count == 0 {
		return nil, sql.ErrNoRows
	}
	return nil, err
}
