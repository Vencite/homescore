package scoring

import (
	"context"
	"database/sql"
	"homescore/internal/web"
	"net/http"
	"slices"
	"time"
)

type Score struct {
	Points         float64 `json:"points"`
	Goal           float64 `json:"goalPoints"`
	WithoutCooking float64 `json:"withoutCooking"`
	Tasks          int     `json:"tasksCount"`
}

func (s *Score) add(points float64, category string, eligible bool) {
	s.Points += points
	if eligible {
		s.Goal += points
	}
	if category != "cooking" {
		s.WithoutCooking += points
	}
	s.Tasks++
}

type Daily struct {
	Score
	Members map[string]float64 `json:"members"`
}

type TopTask struct {
	TaskID string  `json:"taskId"`
	Name   string  `json:"name"`
	Count  int     `json:"count"`
	Points float64 `json:"points"`
}

type Summary struct {
	AdditionalPoints   map[string]float64 `json:"additionalPoints"`
	ExcludedCategory   string             `json:"excludedCategory"`
	ExcludedName       string             `json:"excludedCategoryName"`
	ExcludedSystemName bool               `json:"excludedCategorySystemName,omitempty"`
	Calendar
	Week       Score            `json:"week"`
	Monthly    Score            `json:"monthly"`
	Members    map[string]Score `json:"members"`
	Categories map[string]Score `json:"categories"`
	Daily      map[string]Daily `json:"daily"`
	TopTasks   []TopTask        `json:"topTasks"`
	Target     *float64         `json:"target"`
}

func (s Service) summary(_ http.ResponseWriter, r *http.Request) (any, error) {
	dates := Dates(time.Now().In(s.Location))
	if week := r.URL.Query().Get("week"); week != "" {
		if !ValidWeek(week) {
			return nil, web.BadRequest("Wybierz poniedziałek.")
		}
		monday, _ := time.Parse(time.DateOnly, week)
		selected := Dates(monday)
		selected.Today = dates.Today
		dates = selected
	}
	return ReadSummary(r.Context(), s.DB, dates)
}

func ReadSummary(ctx context.Context, db *sql.DB, dates Calendar) (Summary, error) {
	result := Summary{Calendar: dates, AdditionalPoints: map[string]float64{}, Members: map[string]Score{}, Categories: map[string]Score{}, Daily: map[string]Daily{}, TopTasks: []TopTask{}}
	top := map[string]TopTask{}
	// A single read keeps the goal and score consistent across concurrent changes.
	rows, err := db.QueryContext(ctx, `
		WITH target AS (SELECT COALESCE((SELECT target_points FROM weekly_goals WHERE week_start=?),20) AS points)
		SELECT target.points, COALESCE(c.id,''), COALESCE(c.name,''), COALESCE(c.system_name,0), COALESCE(l.category,''), l.completed_at, l.user_id, l.task, l.task_name, l.category_kind, l.points,l.week_start,l.counts_toward_goal
		FROM target CROSS JOIN household_preferences pref LEFT JOIN categories c ON c.id=pref.excluded_category AND c.is_active AND NOT c.deleted LEFT JOIN completions l ON l.completed_at<=? AND (l.week_start=? OR l.completed_at BETWEEN ? AND ?)
		ORDER BY l.completed_at DESC,l.created DESC,l.rowid DESC`, dates.WeekStart, dates.Today, dates.WeekStart, dates.Month, dates.MonthEnd)
	if err != nil {
		return result, err
	}
	defer rows.Close()
	for rows.Next() {
		var day, user, task, name, category sql.NullString
		var categoryID string
		var points sql.NullFloat64
		var week sql.NullString
		var eligible sql.NullBool
		if err := rows.Scan(&result.Target, &result.ExcludedCategory, &result.ExcludedName, &result.ExcludedSystemName, &categoryID, &day, &user, &task, &name, &category, &points, &week, &eligible); err != nil {
			return result, err
		}
		if !day.Valid {
			continue
		}
		p := points.Float64
		if day.String >= dates.Month && day.String <= dates.MonthEnd {
			daily := result.Daily[day.String]
			daily.Score.add(p, category.String, eligible.Bool)
			if daily.Members == nil {
				daily.Members = map[string]float64{}
			}
			daily.Members[user.String] += p
			result.Daily[day.String] = daily
			result.Monthly.add(p, category.String, eligible.Bool)
		}
		if week.String != dates.WeekStart {
			continue
		}
		result.Week.add(p, category.String, eligible.Bool)
		member := result.Members[user.String]
		member.add(p, category.String, eligible.Bool)
		if categoryID != result.ExcludedCategory {
			result.AdditionalPoints[user.String] += p
		}
		result.Members[user.String] = member
		cat := result.Categories[category.String]
		cat.add(p, category.String, eligible.Bool)
		result.Categories[category.String] = cat
		if !task.Valid {
			continue
		}
		entry, ok := top[task.String]
		if !ok {
			entry = TopTask{TaskID: task.String, Name: name.String}
		}
		entry.Count++
		entry.Points += p
		top[entry.TaskID] = entry
	}
	for _, entry := range top {
		result.TopTasks = append(result.TopTasks, entry)
	}
	slices.SortFunc(result.TopTasks, func(a, b TopTask) int {
		switch {
		case a.Count != b.Count:
			return b.Count - a.Count
		case a.Points > b.Points:
			return -1
		case a.Points < b.Points:
			return 1
		case a.TaskID < b.TaskID:
			return -1
		case a.TaskID > b.TaskID:
			return 1
		default:
			return 0
		}
	})
	result.TopTasks = result.TopTasks[:min(5, len(result.TopTasks))]
	return result, rows.Err()
}
