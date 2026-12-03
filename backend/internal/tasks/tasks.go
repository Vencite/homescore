package tasks

import (
	"context"
	"crypto/rand"
	"database/sql"
	"net/http"
	"slices"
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
	ID         string `json:"id"`
	Name       string `json:"name"`
	Kind       string `json:"kind"`
	Builtin    bool   `json:"builtin"`
	SystemName bool   `json:"system_name,omitempty"`
	SortOrder  int    `json:"sort_order"`
	Active     bool   `json:"is_active"`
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
		Room     *Room    `json:"room"`
		Category Category `json:"category"`
	} `json:"expand"`
	Status           Status `json:"statusInfo"`
	Aliases          string `json:"aliases"`
	MinGapDays       int    `json:"min_gap_days"`
	EstimatedMinutes int    `json:"estimated_minutes"`
	needSince        *string
	NeedsDone        bool `json:"needs_done"`
}

type taskInput struct {
	Aliases     *string  `json:"aliases"`
	MinGap      *int     `json:"min_gap_days"`
	Minutes     *int     `json:"estimated_minutes"`
	Need        *bool    `json:"needs_done"`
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

func (s Service) Register(mux web.Router, require func(web.Handler) http.Handler) {
	mux.Handle("GET /api/tasks", require(s.list))
	mux.Handle("GET /api/tasks/{id}", require(s.detail))
	mux.Handle("POST /api/tasks", require(s.save))
	mux.Handle("GET /api/tasks/csv", require(s.exportCSV))
	mux.Handle("POST /api/tasks/csv/preview", require(s.previewCSV))
	mux.Handle("POST /api/tasks/csv/import", require(s.importCSV))
	mux.Handle("PATCH /api/tasks/{id}", require(s.save))
	s.registerReferences(mux, require)
}

const selectTask = `
 SELECT t.id,COALESCE(t.room,''),t.category,t.name,t.description,t.points,t.task_type,t.cadence_type,t.interval_days,
 t.counts_toward_weekly_goal,t.priority,t.is_active,t.archived_at,t.created_by,t.min_gap_days,t.estimated_minutes,t.need_since,t.aliases,
 COALESCE(r.name,''),COALESCE(r.icon,''),COALESCE(r.sort_order,0),COALESCE(r.is_active,0),
 c.name,c.kind,c.sort_order,c.is_active,c.builtin,c.system_name,l.completed_at,l.created,COALESCE(NULLIF(u.name,''),u.email)
 FROM tasks t LEFT JOIN rooms r ON r.id=t.room JOIN categories c ON c.id=t.category
 LEFT JOIN completions l ON l.rowid=(SELECT rowid FROM completions WHERE task=t.id AND completed_at<=?
  ORDER BY completed_at DESC,created DESC,rowid DESC LIMIT 1)
 LEFT JOIN users u ON u.id=l.user_id`

func scanTask(row interface{ Scan(...any) error }, today time.Time) (Task, error) {
	var t Task
	var room Room
	var last, person, created *string
	c := &t.Expand.Category
	err := row.Scan(&t.ID, &t.Room, &t.Category, &t.Name, &t.Description, &t.Points, &t.Type, &t.Cadence, &t.Interval,
		&t.CountsTowardsGoal, &t.Priority, &t.Active, &t.ArchivedAt, &t.CreatedBy, &t.MinGapDays, &t.EstimatedMinutes, &t.needSince, &t.Aliases,
		&room.Name, &room.Icon, &room.SortOrder, &room.Active, &c.Name, &c.Kind, &c.SortOrder, &c.Active, &c.Builtin, &c.SystemName, &last, &created, &person)
	if err != nil {
		return t, err
	}
	if t.Room != "" {
		room.ID = t.Room
		t.Expand.Room = &room
	}
	c.ID = t.Category
	if t.Cadence == "on_demand" && t.needSince != nil {
		marked, _ := time.Parse(time.RFC3339Nano, *t.needSince)
		markedDay := marked.In(today.Location()).Format(time.DateOnly)
		t.NeedsDone = last == nil || *last < markedDay
		if last != nil && *last == markedDay {
			recorded, _ := time.Parse(time.RFC3339Nano, *created)
			t.NeedsDone = recorded.Before(marked)
		}
	}
	t.Status = statusFor(t, last, person, today)
	return t, nil
}

func (s Service) list(_ http.ResponseWriter, r *http.Request) (any, error) {
	today := time.Now().In(s.Location)
	list, err := s.List(r.Context(), r.URL.Query().Get("all") == "true", today)
	if err != nil {
		return nil, err
	}
	normalize := func(s string) string { return strings.ToLower(strings.Join(strings.Fields(s), " ")) }
	term := normalize(r.URL.Query().Get("q"))
	if term != "" {
		list = slices.DeleteFunc(list, func(task Task) bool {
			return !strings.Contains(normalize(task.Name), term) && !strings.Contains(normalize(task.Aliases), term) && !strings.Contains(normalize(task.Description), term)
		})
	}
	return list, nil
}

func (s Service) detail(_ http.ResponseWriter, r *http.Request) (any, error) {
	today := time.Now().In(s.Location)
	return scanTask(s.DB.QueryRowContext(r.Context(), selectTask+" WHERE t.id=? AND (? OR t.is_active)", today.Format(time.DateOnly), r.PathValue("id"), r.URL.Query().Get("all") == "true"), today)
}

type taskReader interface {
	QueryContext(context.Context, string, ...any) (*sql.Rows, error)
}

func (s Service) List(ctx context.Context, all bool, today time.Time) ([]Task, error) {
	return listTasks(ctx, s.DB, all, today)
}

func listTasks(ctx context.Context, db taskReader, all bool, today time.Time) ([]Task, error) {
	rows, err := db.QueryContext(ctx, selectTask+` WHERE (? OR t.is_active) ORDER BY t.is_active DESC,t.name,t.id`, today.Format(time.DateOnly), all)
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
		if input.Category == nil || input.Name == nil || input.Points == nil {
			return nil, web.BadRequest("Uzupełnij nazwę, kategorię i punkty zadania.")
		}
	}
	if r.Method == http.MethodPost {
		task := taskForCreate(input)
		if task.invalidField() != "" {
			return nil, web.BadRequest("Dane naruszają ograniczenia formularza.")
		}
		err := insertTask(ctx, s.DB, id, task, auth.Current(r).ID, now)
		if err != nil {
			return nil, err
		}
	} else if err := updateTask(ctx, s.DB, id, input, now); err != nil {
		return nil, err
	}
	return scanTask(s.DB.QueryRowContext(ctx, selectTask+" WHERE t.id=?", now.Format(time.DateOnly), id), now)
}

func updateTask(ctx context.Context, db taskWriter, id string, input taskInput, now time.Time) error {
	name := input.Name
	if name != nil {
		trimmed := strings.TrimSpace(*name)
		name = &trimmed
	}
	result, err := db.ExecContext(ctx, `
		UPDATE tasks SET room=CASE WHEN ? IS NULL THEN room ELSE NULLIF(?,'') END,category=COALESCE(?,category),name=COALESCE(?,name),
			description=COALESCE(?,description),points=COALESCE(?,points),task_type=COALESCE(?,task_type),
			cadence_type=COALESCE(?,cadence_type),
			interval_days=CASE WHEN COALESCE(?,cadence_type)='on_demand' THEN 0 ELSE COALESCE(?,NULLIF(interval_days,0),7) END,
			counts_toward_weekly_goal=COALESCE(?,counts_toward_weekly_goal),priority=COALESCE(?,priority),
			aliases=COALESCE(?,aliases),min_gap_days=COALESCE(?,min_gap_days),estimated_minutes=COALESCE(?,estimated_minutes),
    need_since=CASE WHEN COALESCE(?,cadence_type)!='on_demand' THEN NULL
      WHEN ? IS NULL THEN need_since WHEN ? THEN ? ELSE NULL END,
    is_active=COALESCE(?,is_active),
			archived_at=CASE WHEN ?=1 THEN '' WHEN ?=0 AND is_active THEN ? ELSE archived_at END
		WHERE id=? AND (? IS NULL OR EXISTS (SELECT 1 FROM categories WHERE id=? AND NOT deleted))`, input.Room, input.Room, input.Category, name, input.Description, input.Points, input.Type, input.Cadence, input.Cadence,
		input.Interval, input.Counts, input.Priority, input.Aliases, input.MinGap, input.Minutes, input.Cadence, input.Need, input.Need, now.UTC().Truncate(time.Millisecond).Format(time.RFC3339Nano), input.Active, input.Active, input.Active, now.UTC().Format(time.RFC3339), id, input.Category, input.Category)
	if err != nil {
		return err
	}
	if n, err := result.RowsAffected(); err != nil || n == 0 {
		if err != nil {
			return err
		}
		return web.BadRequest("Zadanie lub kategoria jest niedostępna.")
	}
	return nil
}
