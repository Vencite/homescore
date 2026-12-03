package tasks

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/json"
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
	NeedsDone        bool          `json:"needs_done"`
	Scope            string        `json:"scope"`
	Subject          string        `json:"subject,omitempty"`
	ActiveMonths     []int         `json:"active_months"`
	Covers           []CoveredTask `json:"covers"`
	monthMask        int
	coveredChild     bool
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
	mux.Handle("DELETE /api/tasks/{id}", require(s.deleteEntry("tasks")))
	s.registerReferences(mux, require)
}

const selectTask = `
 SELECT t.id,COALESCE(t.room,''),t.category,t.name,t.description,t.points,t.task_type,t.cadence_type,t.interval_days,
 t.counts_toward_weekly_goal,t.priority,t.is_active,t.archived_at,t.created_by,t.min_gap_days,t.estimated_minutes,
 CASE WHEN t.scope='personal' THEN n.marked_at ELSE t.need_since END,t.aliases,
 COALESCE(r.name,''),COALESCE(r.icon,''),COALESCE(r.sort_order,0),COALESCE(r.is_active,0),
 c.name,c.kind,c.sort_order,c.is_active,c.builtin,c.system_name,
 t.scope,CASE WHEN t.scope='personal' THEN args.actor ELSE '' END,t.active_months,
 EXISTS(SELECT 1 FROM task_coverage WHERE child=t.id),
 (SELECT json_group_array(json_object('id',child.id,'name',child.name) ORDER BY child.name,child.id)
  FROM task_coverage e JOIN tasks child ON child.id=e.child WHERE e.parent=t.id),
 (SELECT json_object('date',l.completed_at,'created',l.created,'person',COALESCE(NULLIF(u.name,''),u.email),'covered',l.covered_by)
  FROM task_executions l JOIN users u ON u.id=l.user_id
  WHERE l.task=t.id AND l.completed_at<=args.today AND (t.scope='shared' OR l.user_id=args.actor)
    AND (l.coverage_scope IS NULL OR l.coverage_scope=t.scope)
  ORDER BY l.completed_at DESC,l.created DESC,l.sequence DESC LIMIT 1)
 FROM tasks t CROSS JOIN (SELECT ? AS today, ? AS actor) args
 LEFT JOIN rooms r ON r.id=t.room JOIN categories c ON c.id=t.category
 LEFT JOIN task_needs n ON n.task=t.id AND n.user_id=args.actor`

func scanTask(row interface{ Scan(...any) error }, today time.Time) (Task, error) {
	var t Task
	var room Room
	var last, person, created, covered *string
	var execution *string
	var covers string
	c := &t.Expand.Category
	err := row.Scan(&t.ID, &t.Room, &t.Category, &t.Name, &t.Description, &t.Points, &t.Type, &t.Cadence, &t.Interval,
		&t.CountsTowardsGoal, &t.Priority, &t.Active, &t.ArchivedAt, &t.CreatedBy, &t.MinGapDays, &t.EstimatedMinutes, &t.needSince, &t.Aliases,
		&room.Name, &room.Icon, &room.SortOrder, &room.Active, &c.Name, &c.Kind, &c.SortOrder, &c.Active, &c.Builtin, &c.SystemName, &t.Scope, &t.Subject, &t.monthMask, &t.coveredChild, &covers, &execution)
	if err != nil {
		return t, err
	}
	if execution != nil {
		var e struct{ Date, Created, Person, Covered *string }
		if err := json.Unmarshal([]byte(*execution), &e); err != nil {
			return t, err
		}
		last, created, person, covered = e.Date, e.Created, e.Person, e.Covered
	}
	if err := json.Unmarshal([]byte(covers), &t.Covers); err != nil {
		return t, err
	}
	t.ActiveMonths = monthList(t.monthMask)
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
	t.Status.CoveredBy = covered
	return t, nil
}

func (s Service) list(_ http.ResponseWriter, r *http.Request) (any, error) {
	today := time.Now().In(s.Location)
	list, err := s.List(r.Context(), r.URL.Query().Get("all") == "true", today, auth.Current(r).ID)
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
	return scanTask(s.DB.QueryRowContext(r.Context(), selectTask+" WHERE t.id=? AND NOT t.deleted AND (? OR t.is_active)", today.Format(time.DateOnly), auth.Current(r).ID, r.PathValue("id"), r.URL.Query().Get("all") == "true"), today)
}

type taskReader interface {
	QueryContext(context.Context, string, ...any) (*sql.Rows, error)
}

func (s Service) List(ctx context.Context, all bool, today time.Time, actor string) ([]Task, error) {
	return listTasks(ctx, s.DB, all, today, actor)
}

func listTasks(ctx context.Context, db taskReader, all bool, today time.Time, actor string) ([]Task, error) {
	rows, err := db.QueryContext(ctx, selectTask+` WHERE NOT t.deleted AND (? OR t.is_active) ORDER BY t.is_active DESC,t.name,t.id`, today.Format(time.DateOnly), actor, all)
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
	var input taskPatch
	if err := web.Decode(w, r, &input); err != nil {
		return nil, err
	}
	if err := validateSchedule(input); err != nil {
		return nil, err
	}
	now := time.Now().In(s.Location)
	ctx, id, actor := r.Context(), r.PathValue("id"), auth.Current(r).ID
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	var old schedule
	if id == "" {
		if input.Category == nil || input.Name == nil || input.Points == nil {
			return nil, web.BadRequest("Uzupełnij nazwę, kategorię i punkty zadania.")
		}
		id = rand.Text()
		patch := input.taskInput
		patch.Need = nil
		task := taskForCreate(patch)
		if task.invalidField() != "" {
			return nil, web.BadRequest("Dane naruszają ograniczenia formularza.")
		}
		if err := insertTask(ctx, tx, id, task, actor, now); err != nil {
			return nil, err
		}
		old = schedule{Scope: "", Cadence: task.Cadence}
		if input.Scope == nil {
			shared := "shared"
			input.Scope = &shared
		}
	} else {
		old, err = readSchedule(ctx, tx, id)
		if err != nil {
			return nil, err
		}
		if err := updateTask(ctx, tx, id, input.taskInput, now); err != nil {
			return nil, err
		}
	}
	if err := updateSchedule(ctx, tx, id, actor, old, input, now); err != nil {
		return nil, err
	}
	task, err := scanTask(tx.QueryRowContext(ctx, selectTask+" WHERE t.id=?", now.Format(time.DateOnly), actor, id), now)
	if err != nil {
		return nil, err
	}
	return task, tx.Commit()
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
			is_active=COALESCE(?,is_active),
			archived_at=CASE WHEN ?=1 THEN '' WHEN ?=0 AND is_active THEN ? ELSE archived_at END
		WHERE id=? AND NOT deleted AND (COALESCE(?,'')='' OR EXISTS (SELECT 1 FROM rooms WHERE id=? AND NOT deleted)) AND (? IS NULL OR EXISTS (SELECT 1 FROM categories WHERE id=? AND NOT deleted))`, input.Room, input.Room, input.Category, name, input.Description, input.Points, input.Type, input.Cadence, input.Cadence,
		input.Interval, input.Counts, input.Priority, input.Aliases, input.MinGap, input.Minutes, input.Active, input.Active, input.Active, now.UTC().Format(time.RFC3339), id, input.Room, input.Room, input.Category, input.Category)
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
