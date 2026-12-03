package catalog

import (
	"cmp"
	"context"
	"database/sql"
	"math"
	"net/http"
	"slices"
	"time"

	"homescore/internal/auth"
	"homescore/internal/scoring"
	"homescore/internal/tasks"
	"homescore/internal/web"
)

type Service struct {
	DB       *sql.DB
	Location *time.Location
}

func (s Service) Register(mux web.Router, session *auth.Service) {
	mux.Handle("GET /api/catalog/workload", session.Require(s.workload))
	mux.Handle("POST /api/catalog/scoring/preview", session.RequireOwner(s.preview))
	mux.Handle("POST /api/catalog/scoring/apply", session.RequireOwner(s.apply))
}

type estimate struct {
	GoalTasks   int     `json:"goal_tasks"`
	GoalUnknown int     `json:"goal_unknown"`
	Tasks       int     `json:"tasks"`
	Unknown     int     `json:"unknown"`
	Minutes     float64 `json:"minutes"`
	Points      float64 `json:"points"`
	GoalMinutes float64 `json:"goal_minutes"`
}

type group struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Kind string `json:"kind,omitempty"`
	estimate
}

type workload struct {
	Week            string   `json:"week"`
	Members         int      `json:"members"`
	Target          float64  `json:"target"`
	HouseholdTarget float64  `json:"household_target"`
	Difference      float64  `json:"difference"`
	TargetPercent   *float64 `json:"target_percent"`
	SuggestedTarget *int     `json:"suggested_target"`
	Seasonal        int      `json:"seasonal"`
	Overlap         int      `json:"overlap"`
	Recurring       estimate `json:"recurring"`
	Unscheduled     estimate `json:"unscheduled"`
	PerPerson       estimate `json:"per_person"`
	PerDay          estimate `json:"per_day"`
	Rooms           []group  `json:"rooms"`
	Categories      []group  `json:"categories"`
}

type catalogTask struct {
	ID, Name, Room, RoomName, Category, CategoryName, Kind, Scope string
	Months, Interval, Minutes                                     int
	Points                                                        float64
	Active, Eligible, Covered                                     bool
}

type snapshot struct {
	Week    time.Time
	Members int
	Target  float64
	Tasks   []catalogTask
}

func (s Service) week(raw string) (time.Time, error) {
	if raw == "" {
		raw = scoring.Dates(time.Now().In(s.Location)).WeekStart
	}
	if !scoring.ValidWeek(raw) {
		return time.Time{}, web.BadRequest("Wybierz poniedziałek.")
	}
	return time.ParseInLocation(time.DateOnly, raw, s.Location)
}

func readSnapshot(ctx context.Context, tx *sql.Tx, week time.Time) (snapshot, error) {
	data := snapshot{Week: week}
	if err := tx.QueryRowContext(ctx, `SELECT (SELECT count(*) FROM users WHERE active),`+scoring.TargetExpression, week.Format(time.DateOnly)).Scan(&data.Members, &data.Target); err != nil {
		return data, err
	}
	rows, err := tx.QueryContext(ctx, `SELECT t.id,t.name,COALESCE(t.room,''),COALESCE(r.name,''),t.category,c.name,
		CASE WHEN c.system_name THEN c.kind ELSE '' END,t.scope,t.active_months,t.interval_days,t.estimated_minutes,t.points,
		t.is_active,t.counts_toward_weekly_goal,EXISTS(SELECT 1 FROM task_coverage WHERE child=t.id)
		FROM tasks t LEFT JOIN rooms r ON r.id=t.room JOIN categories c ON c.id=t.category WHERE NOT t.deleted ORDER BY t.id`)
	if err != nil {
		return data, err
	}
	defer rows.Close()
	for rows.Next() {
		var t catalogTask
		if err := rows.Scan(&t.ID, &t.Name, &t.Room, &t.RoomName, &t.Category, &t.CategoryName, &t.Kind, &t.Scope, &t.Months,
			&t.Interval, &t.Minutes, &t.Points, &t.Active, &t.Eligible, &t.Covered); err != nil {
			return data, err
		}
		data.Tasks = append(data.Tasks, t)
	}
	return data, rows.Err()
}

func (e *estimate) add(t catalogTask, factor float64, goals bool) {
	e.Tasks++
	if t.Minutes == 0 {
		e.Unknown++
	}
	e.Minutes += float64(t.Minutes) * factor
	if goals && t.Eligible {
		e.GoalTasks++
		if t.Minutes == 0 {
			e.GoalUnknown++
		}
		e.Points += t.Points * factor
		e.GoalMinutes += float64(t.Minutes) * factor
	}
}

func calculate(data snapshot, proposed map[string]float64) workload {
	out := workload{Week: data.Week.Format(time.DateOnly), Members: data.Members, Target: data.Target,
		HouseholdTarget: data.Target * float64(data.Members)}
	rooms, categories := map[string]group{}, map[string]group{}
	for _, t := range data.Tasks {
		if !t.Active {
			continue
		}
		if t.Covered {
			out.Overlap++
		}
		if t.Months != 0 {
			out.Seasonal++
		}
		if t.Interval == 0 {
			out.Unscheduled.add(t, 1, false)
			continue
		}
		activeDays := 0
		for i := 0; i < 7; i++ {
			if tasks.InSeason(t.Months, data.Week.AddDate(0, 0, i)) {
				activeDays++
			}
		}
		subjects := 1
		if t.Scope == "personal" {
			subjects = data.Members
		}
		if activeDays == 0 || subjects == 0 {
			continue
		}
		factor := float64(activeDays*subjects) / float64(t.Interval)
		if points, ok := proposed[t.ID]; ok {
			t.Points = points
		}
		out.Recurring.add(t, factor, true)
		room := rooms[t.Room]
		room.ID, room.Name = t.Room, t.RoomName
		room.add(t, factor, true)
		rooms[t.Room] = room
		category := categories[t.Category]
		category.ID, category.Name, category.Kind = t.Category, t.CategoryName, t.Kind
		category.add(t, factor, true)
		categories[t.Category] = category
	}
	out.Difference = out.Recurring.Points - out.HouseholdTarget
	if out.Recurring.Points > 0 {
		ratio := out.HouseholdTarget / out.Recurring.Points * 100
		out.TargetPercent = &ratio
	}
	if data.Members > 0 {
		people := float64(data.Members)
		out.PerPerson.Minutes = out.Recurring.Minutes / people
		out.PerPerson.Points = out.Recurring.Points / people
		out.PerPerson.GoalMinutes = out.Recurring.GoalMinutes / people
		out.PerDay.Minutes = out.PerPerson.Minutes / 7
		out.PerDay.Points = out.PerPerson.Points / 7
		out.PerDay.GoalMinutes = out.PerPerson.GoalMinutes / 7
		suggested := int(math.Ceil(out.PerPerson.Points))
		out.SuggestedTarget = &suggested
	}
	out.Rooms, out.Categories = groups(rooms), groups(categories)
	return out
}

func groups(values map[string]group) []group {
	result := make([]group, 0, len(values))
	for _, v := range values {
		result = append(result, v)
	}
	slices.SortFunc(result, func(a, b group) int {
		if byName := cmp.Compare(a.Name, b.Name); byName != 0 {
			return byName
		}
		return cmp.Compare(a.ID, b.ID)
	})
	return result
}

func (s Service) workload(_ http.ResponseWriter, r *http.Request) (any, error) {
	week, err := s.week(r.URL.Query().Get("week"))
	if err != nil {
		return nil, err
	}
	tx, err := s.DB.BeginTx(r.Context(), nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	data, err := readSnapshot(r.Context(), tx, week)
	if err != nil {
		return nil, err
	}
	return calculate(data, nil), nil
}
