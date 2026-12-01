package tasks

import (
	"context"
	"crypto/rand"
	"database/sql"
	"net/http"
	"strings"
	"time"

	"homescore/internal/auth"
	"homescore/internal/web"
)

type Service struct {
	DB       *sql.DB
	Location *time.Location
}

type Room struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Icon      string `json:"icon"`
	SortOrder int    `json:"sort_order"`
	Active    bool   `json:"is_active"`
}

type Category struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Kind      string `json:"kind"`
	Builtin   bool   `json:"builtin"`
	SortOrder int    `json:"sort_order"`
	Active    bool   `json:"is_active"`
}

type Task struct {
	ID                string  `json:"id"`
	Room              string  `json:"room"`
	Category          string  `json:"category"`
	Name              string  `json:"name"`
	Description       string  `json:"description"`
	Points            float64 `json:"points"`
	Type              string  `json:"task_type"`
	Cadence           string  `json:"cadence_type"`
	Interval          int     `json:"interval_days"`
	CountsTowardsGoal bool    `json:"counts_toward_weekly_goal"`
	Priority          int     `json:"priority"`
	Active            bool    `json:"is_active"`
	ArchivedAt        string  `json:"archived_at"`
	CreatedBy         string  `json:"created_by"`
	Expand            struct {
		Room     Room     `json:"room"`
		Category Category `json:"category"`
	} `json:"expand"`
	Status    Status `json:"statusInfo"`
	DoneToday bool   `json:"-"`
}

type taskInput struct {
	Room        *string  `json:"room"`
	Category    *string  `json:"category"`
	Name        *string  `json:"name"`
	Description *string  `json:"description"`
	Points      *float64 `json:"points"`
	Type        *string  `json:"task_type"`
	Cadence     *string  `json:"cadence_type"`
	Interval    *int     `json:"interval_days"`
	Counts      *bool    `json:"counts_toward_weekly_goal"`
	Priority    *int     `json:"priority"`
	Active      *bool    `json:"is_active"`
}

func (s Service) Register(mux *http.ServeMux, require func(web.Handler) http.Handler) {
	mux.Handle("GET /api/tasks", require(s.list))
	mux.Handle("POST /api/tasks", require(s.save))
	mux.Handle("PATCH /api/tasks/{id}", require(s.save))
	s.registerReferences(mux, require)
}

const selectTask = `
	SELECT t.id,t.room,t.category,t.name,t.description,t.points,t.task_type,t.cadence_type,t.interval_days,
		t.counts_toward_weekly_goal,t.priority,t.is_active,t.archived_at,t.created_by,
		r.name,r.icon,r.sort_order,r.is_active,c.name,c.kind,c.sort_order,c.is_active,c.builtin,
		(SELECT max(completed_at) FROM completions WHERE task=t.id AND completed_at<=?),
		EXISTS(SELECT 1 FROM completions WHERE task=t.id AND completed_at=?)
	FROM tasks t JOIN rooms r ON r.id=t.room JOIN categories c ON c.id=t.category`

func scanTask(row interface{ Scan(...any) error }, today time.Time) (Task, error) {
	var t Task
	var last *string
	r, c := &t.Expand.Room, &t.Expand.Category
	err := row.Scan(&t.ID, &t.Room, &t.Category, &t.Name, &t.Description, &t.Points, &t.Type, &t.Cadence, &t.Interval,
		&t.CountsTowardsGoal, &t.Priority, &t.Active, &t.ArchivedAt, &t.CreatedBy,
		&r.Name, &r.Icon, &r.SortOrder, &r.Active, &c.Name, &c.Kind, &c.SortOrder, &c.Active, &c.Builtin, &last, &t.DoneToday)
	r.ID, c.ID = t.Room, t.Category
	t.Status = statusFor(t, last, today)
	return t, err
}

func (s Service) list(_ http.ResponseWriter, r *http.Request) (any, error) {
	return s.List(r.Context(), r.URL.Query().Get("all") == "true", time.Now().In(s.Location))
}

func (s Service) List(ctx context.Context, all bool, today time.Time) ([]Task, error) {
	rows, err := s.DB.QueryContext(ctx, selectTask+` WHERE (? OR t.is_active) ORDER BY t.is_active DESC,t.name,t.id`, today.Format(time.DateOnly), today.Format(time.DateOnly), all)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := []Task{}
	for rows.Next() {
		task, err := scanTask(rows, today)
		if err != nil {
			return nil, err
		}
		result = append(result, task)
	}
	return result, rows.Err()
}

func (s Service) save(w http.ResponseWriter, r *http.Request) (any, error) {
	var input taskInput
	if err := web.Decode(w, r, &input); err != nil {
		return nil, err
	}
	now := time.Now().In(s.Location)
	id := r.PathValue("id")
	ctx := r.Context()
	if id == "" {
		id = rand.Text()
		if input.Room == nil || input.Category == nil || input.Name == nil || input.Points == nil || input.Type == nil {
			return nil, web.BadRequest("Uzupełnij nazwę, pomieszczenie, kategorię, typ i punkty zadania.")
		}
	}
	var interval any
	if input.Interval != nil {
		interval = *input.Interval
	}
	name := input.Name
	if name != nil {
		trimmed := strings.TrimSpace(*name)
		name = &trimmed
	}
	if r.Method == http.MethodPost {
		_, err := s.DB.ExecContext(ctx, `
			INSERT INTO tasks (id,room,category,name,description,points,task_type,cadence_type,interval_days,
				counts_toward_weekly_goal,priority,is_active,archived_at,created_by)
			VALUES (?,?,?,?,COALESCE(?,''),?,?,COALESCE(?,'interval'),
				CASE WHEN ?='on_demand' THEN 0 ELSE COALESCE(?,0) END,
				COALESCE(?,1),COALESCE(?,0),COALESCE(?,1),CASE WHEN ?=0 THEN ? ELSE '' END,?)`,
			id, input.Room, input.Category, name, input.Description, input.Points, input.Type, input.Cadence,
			input.Cadence, interval, input.Counts, input.Priority, input.Active, input.Active, now.UTC().Format(time.RFC3339), auth.Current(r).ID)
		if err != nil {
			return nil, err
		}
	} else {
		_, err := s.DB.ExecContext(ctx, `
			UPDATE tasks SET room=COALESCE(?,room),category=COALESCE(?,category),name=COALESCE(?,name),
				description=COALESCE(?,description),points=COALESCE(?,points),task_type=COALESCE(?,task_type),
				cadence_type=COALESCE(?,cadence_type),
				interval_days=CASE WHEN COALESCE(?,cadence_type)='on_demand' THEN 0 ELSE COALESCE(?,interval_days) END,
				counts_toward_weekly_goal=COALESCE(?,counts_toward_weekly_goal),priority=COALESCE(?,priority),
				is_active=COALESCE(?,is_active),
				archived_at=CASE WHEN ?=1 THEN '' WHEN ?=0 AND is_active THEN ? ELSE archived_at END
			WHERE id=?`, input.Room, input.Category, name, input.Description, input.Points, input.Type, input.Cadence, input.Cadence,
			interval, input.Counts, input.Priority, input.Active, input.Active, input.Active, now.UTC().Format(time.RFC3339), id)
		if err != nil {
			return nil, err
		}
	}
	return scanTask(s.DB.QueryRowContext(ctx, selectTask+" WHERE t.id=?", now.Format(time.DateOnly), now.Format(time.DateOnly), id), now)
}
