package scoring

import (
	"database/sql"
	"net/http"
	"time"

	"homescore/internal/web"
)

type Calendar struct {
	Today     string `json:"today"`
	WeekStart string `json:"weekStart"`
	WeekEnd   string `json:"weekEnd"`
	Month     string `json:"month"`
	MonthEnd  string `json:"monthEnd"`
}

func Dates(now time.Time) Calendar {
	daysSinceMonday := (int(now.Weekday()) + 6) % 7
	monday := now.AddDate(0, 0, -daysSinceMonday)
	first := now.AddDate(0, 0, 1-now.Day())
	return Calendar{
		Today: now.Format(time.DateOnly), WeekStart: monday.Format(time.DateOnly),
		WeekEnd: monday.AddDate(0, 0, 6).Format(time.DateOnly), Month: first.Format(time.DateOnly),
		MonthEnd: first.AddDate(0, 1, -1).Format(time.DateOnly),
	}
}

type Service struct {
	DB       *sql.DB
	Location *time.Location
}

func (s Service) Register(mux web.Router, require func(web.Handler) http.Handler) {
	mux.Handle("GET /api/scores", require(s.summary))
	mux.Handle("GET /api/weekly-goals/{week}", require(s.goal))
	mux.Handle("PUT /api/weekly-goals/{week}", require(s.saveGoal))
}

func ValidWeek(value string) bool {
	date, err := time.Parse(time.DateOnly, value)
	return err == nil && date.Year() >= 1 && date.Weekday() == time.Monday
}

const TargetExpression = "COALESCE((SELECT target_points FROM weekly_goals WHERE week_start=?),20)"

const selectGoal = `SELECT COALESCE((
	SELECT json_object('id',week_start,'week_start',week_start,'target_points',target_points,
		'created',created,'updated',updated) FROM weekly_goals WHERE week_start=?
),'null')`

func (s Service) goal(_ http.ResponseWriter, r *http.Request) (any, error) {
	week := r.PathValue("week")
	if !ValidWeek(week) {
		return nil, web.BadRequest("Wybierz poniedziałek jako początek tygodnia.")
	}
	return web.One(s.DB.QueryRowContext(r.Context(), selectGoal, week))
}

func (s Service) saveGoal(w http.ResponseWriter, r *http.Request) (any, error) {
	week := r.PathValue("week")
	if !ValidWeek(week) {
		return nil, web.BadRequest("Wybierz poniedziałek jako początek tygodnia.")
	}
	var input struct {
		Points *float64 `json:"target_points"`
	}
	if err := web.Decode(w, r, &input); err != nil {
		return nil, err
	}
	if input.Points == nil || *input.Points < 0 {
		return nil, web.BadRequest("Podaj poprawny cel punktowy.")
	}
	_, err := s.DB.ExecContext(r.Context(), `
		INSERT INTO weekly_goals (week_start,target_points) VALUES (?,?)
		ON CONFLICT(week_start) DO UPDATE SET target_points=excluded.target_points,updated=strftime('%Y-%m-%dT%H:%M:%fZ','now')`, week, *input.Points)
	if err != nil {
		return nil, err
	}
	return s.goal(w, r)
}
