package completions

import (
	"database/sql"
	"net/http"
	"strconv"
	"strings"
	"time"

	"homescore/internal/auth"
	"homescore/internal/scoring"
	"homescore/internal/web"
)

type Service struct {
	DB       *sql.DB
	Location *time.Location
}

func (s Service) Register(mux web.Router, require func(web.Handler) http.Handler) {
	mux.Handle("GET /api/completions", require(s.list))
	mux.Handle("GET /api/completions/filters", require(s.filters))
	mux.Handle("GET /api/statistics", require(s.statistics))
	mux.Handle("GET /api/completions/{id}", require(s.detail))
	mux.Handle("POST /api/completions", require(s.create))
	mux.Handle("PATCH /api/completions/{id}", require(s.correct))
	mux.Handle("DELETE /api/completions/{id}", require(s.remove))
}

const selectLog = `
	SELECT json_object('id',l.id,'task',l.task,'user',l.user_id,'created_by',COALESCE(l.created_by,l.user_id),'completed_at',l.completed_at,
		'source',CASE WHEN l.task IS NULL THEN 'one_off' ELSE 'catalog' END,'week_start',l.week_start,'planned',json(CASE WHEN l.completed_at>? THEN 'true' ELSE 'false' END),
		'counts_toward_goal',json(CASE WHEN l.counts_toward_goal THEN 'true' ELSE 'false' END),
		'is_today',json(CASE WHEN l.completed_at=? THEN 'true' ELSE 'false' END),
		'is_mine',json(CASE WHEN l.user_id=? THEN 'true' ELSE 'false' END),
		'created',l.created,'points_snapshot',l.points,'task_name_snapshot',l.task_name,'note',l.note,
		'expand',json_object(
			'user',json_object('id',u.id,'name',u.name,'email',u.email,'avatar',u.avatar_version,'role',u.role),
			'task',json_object('id',l.task,'room',l.room,'category',l.category,'name',l.task_name,
				'expand',json_object('room',CASE WHEN l.room IS NOT NULL THEN json_object('id',l.room,'name',l.room_name,'icon',l.room_icon) END,
					'category',json_object('id',l.category,'name',l.category_name,'kind',l.category_kind)))))
	FROM completions l JOIN users u ON u.id=l.user_id `

func logProjection(r *http.Request) string {
	if r.Header.Get("Authorization") != "" {
		return strings.Replace(selectLog, "'email',u.email,", "", 1)
	}
	return selectLog
}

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
	today := time.Now().In(s.Location).Format(time.DateOnly)
	args := []any{today, today, auth.Current(r).ID}
	if week := query.Get("week_start"); week != "" && !scoring.ValidWeek(week) {
		return nil, web.BadRequest("Wybierz poniedziałek.")
	}
	for _, filter := range []struct{ field, value string }{
		{"l.user_id=", query.Get("user")}, {"l.task=", query.Get("task")}, {"l.category=", query.Get("category")}, {"l.room=", query.Get("room")},
		{"l.week_start=", query.Get("week_start")}, {"l.completed_at>=", from}, {"l.completed_at<=", to},
	} {
		if filter.value != "" {
			where += " AND " + filter.field + "?"
			args = append(args, filter.value)
		}
	}
	limit := 0
	if raw := query.Get("limit"); raw != "" {
		var err error
		limit, err = strconv.Atoi(raw)
		if err != nil || limit < 1 || limit > 100 {
			return nil, web.BadRequest("Limit musi mieścić się w zakresie od 1 do 100.")
		}
	}
	if before := query.Get("before"); before != "" {
		if limit == 0 || len(before) > 160 {
			return nil, web.BadRequest("Nieprawidłowy kursor historii.")
		}
		var anchor struct {
			day, created string
			rowID        int64
		}
		err := s.DB.QueryRowContext(r.Context(), "SELECT completed_at, created, rowid FROM completions WHERE id=?", before).
			Scan(&anchor.day, &anchor.created, &anchor.rowID)
		if err == sql.ErrNoRows {
			return nil, web.BadRequest("Wpis wskazany przez kursor historii już nie istnieje.")
		}
		if err != nil {
			return nil, err
		}
		where += " AND (l.completed_at, l.created, l.rowid) < (?, ?, ?)"
		args = append(args, anchor.day, anchor.created, anchor.rowID)
	}
	statement := logProjection(r) + where + " ORDER BY l.completed_at DESC,l.created DESC,l.rowid DESC"
	if limit > 0 {
		statement += " LIMIT ?"
		args = append(args, limit)
	}
	return web.List(s.DB.QueryContext(r.Context(), statement, args...))
}

func (s Service) detail(_ http.ResponseWriter, r *http.Request) (any, error) {
	today := time.Now().In(s.Location).Format(time.DateOnly)
	return web.One(s.DB.QueryRowContext(r.Context(), logProjection(r)+" WHERE l.id=?", today, today, auth.Current(r).ID, r.PathValue("id")))
}

func validDate(value string) bool {
	day, err := time.Parse(time.DateOnly, value)
	return err == nil && day.Year() >= 1
}

func (s Service) remove(_ http.ResponseWriter, r *http.Request) (any, error) {
	actor := auth.Current(r).ID
	result, err := s.DB.ExecContext(r.Context(), `DELETE FROM completions WHERE id=? AND
		(user_id=? OR (? AND created_by=?))`, r.PathValue("id"), actor, r.Header.Get("Authorization") == "", actor)
	if err != nil {
		return nil, err
	}
	count, err := result.RowsAffected()
	if err == nil && count == 0 {
		return nil, sql.ErrNoRows
	}
	return nil, err
}
