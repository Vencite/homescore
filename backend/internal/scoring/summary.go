package scoring

import (
	"context"
	"database/sql"
	"net/http"
	"slices"
	"time"
)

type Score struct {
	Points float64 `json:"points"`
	Tasks  int     `json:"tasksCount"`
}

func (s *Score) add(points float64) {
	s.Points += points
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
	return ReadSummary(r.Context(), s.DB, Dates(time.Now().In(s.Location)))
}

func ReadSummary(ctx context.Context, db *sql.DB, dates Calendar) (Summary, error) {
	result := Summary{Calendar: dates, Members: map[string]Score{}, Categories: map[string]Score{}, Daily: map[string]Daily{}, TopTasks: []TopTask{}}
	top := map[string]TopTask{}
	// A single read keeps the goal and score consistent across concurrent changes.
	rows, err := db.QueryContext(ctx, `
		WITH target AS (SELECT (SELECT target_points FROM weekly_goals WHERE week_start=?) AS points)
		SELECT target.points, l.completed_at, l.user_id, l.task, l.task_name, l.category_kind, l.points
		FROM target LEFT JOIN completions l ON l.completed_at BETWEEN ? AND ?
		ORDER BY l.completed_at DESC,l.created DESC,l.rowid DESC`, dates.WeekStart, min(dates.WeekStart, dates.Month), max(dates.WeekEnd, dates.MonthEnd))
	if err != nil {
		return result, err
	}
	defer rows.Close()
	for rows.Next() {
		var day, user, task, name, category sql.NullString
		var points sql.NullFloat64
		if err := rows.Scan(&result.Target, &day, &user, &task, &name, &category, &points); err != nil {
			return result, err
		}
		if !day.Valid {
			continue
		}
		p := points.Float64
		daily := result.Daily[day.String]
		daily.Score.add(p)
		if daily.Members == nil {
			daily.Members = map[string]float64{}
		}
		daily.Members[user.String] += p
		result.Daily[day.String] = daily
		if day.String >= dates.Month && day.String <= dates.MonthEnd {
			result.Monthly.add(p)
		}
		if day.String < dates.WeekStart || day.String > dates.WeekEnd {
			continue
		}
		result.Week.add(p)
		member := result.Members[user.String]
		member.add(p)
		result.Members[user.String] = member
		cat := result.Categories[category.String]
		cat.add(p)
		result.Categories[category.String] = cat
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
