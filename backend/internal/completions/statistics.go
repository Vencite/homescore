package completions

import (
	"net/http"
	"slices"
	"strings"
	"time"

	"homescore/internal/web"
)

type statisticRow struct {
	Kind   string  `json:"kind"`
	ID     string  `json:"id"`
	Label  string  `json:"label"`
	Day    string  `json:"day"`
	Count  int     `json:"count"`
	Points float64 `json:"points"`
}

const statisticsQuery = `
	WITH selected AS (
		SELECT l.*, u.name AS member_name
		FROM completions l JOIN users u ON u.id=l.user_id
		WHERE l.completed_at BETWEEN ? AND ?
			AND (? = '' OR l.user_id = ?)
			AND (? = '' OR l.category = ?)
			AND (? = '' OR l.room = ?)
			AND (? = '' OR l.category <> ?)
	)
	SELECT 'member', user_id, max(member_name), completed_at, count(*), round(sum(points), 9)
	FROM selected GROUP BY user_id, completed_at
	UNION ALL
	SELECT 'category', category, max(category_name), '', count(*), round(sum(points), 9)
	FROM selected GROUP BY category
	UNION ALL
	SELECT 'task', coalesce(task, ''), max(task_name), '', count(*), round(sum(points), 9)
	FROM selected GROUP BY task, CASE WHEN task IS NULL THEN task_name ELSE '' END
	ORDER BY 1, 4, 2, 3`

func statisticsRange(from, to string) bool {
	start, startErr := time.Parse(time.DateOnly, from)
	end, endErr := time.Parse(time.DateOnly, to)
	return startErr == nil && endErr == nil && start.Year() >= 1 &&
		!end.Before(start) && end.Before(start.AddDate(0, 0, 366))
}

func (s Service) statistics(_ http.ResponseWriter, r *http.Request) (any, error) {
	query := r.URL.Query()
	from, to := query.Get("dateFrom"), query.Get("dateTo")
	if !statisticsRange(from, to) {
		return nil, web.Error{Status: 400, Code: "invalid_request", Reason: "statistics_range",
			Message: "Wybierz prawidłowy zakres dat do 366 dni."}
	}
	today := time.Now().In(s.Location).Format(time.DateOnly)
	if to > today {
		to = today
	}

	args := []any{from, to}
	for _, key := range []string{"user", "category", "room", "excludeCategory"} {
		value := query.Get(key)
		if len(value) > 160 {
			return nil, web.BadRequest("Nieprawidłowy filtr.")
		}
		args = append(args, value, value)
	}
	rank := query.Get("rank")
	if rank != "" && rank != "count" && rank != "points" {
		return nil, web.BadRequest("Nieprawidłowa miara rankingu.")
	}
	rows, err := s.DB.QueryContext(r.Context(), statisticsQuery, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	result := make([]statisticRow, 0)
	tasks := make(map[string]statisticRow)
	for rows.Next() {
		var row statisticRow
		if err := rows.Scan(&row.Kind, &row.ID, &row.Label, &row.Day, &row.Count, &row.Points); err != nil {
			return nil, err
		}
		if row.Kind != "task" {
			result = append(result, row)
			continue
		}
		if row.ID == "" {
			row.ID = "one-off:" + strings.ToLower(strings.Join(strings.Fields(row.Label), " "))
		}
		if previous, found := tasks[row.ID]; found {
			row.Label = previous.Label
			row.Count += previous.Count
			row.Points += previous.Points
		}
		tasks[row.ID] = row
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	ranked := make([]statisticRow, 0, len(tasks))
	for _, row := range tasks {
		ranked = append(ranked, row)
	}
	slices.SortFunc(ranked, func(a, b statisticRow) int {
		if rank == "points" && a.Points != b.Points {
			if b.Points > a.Points {
				return 1
			}
			return -1
		}
		if a.Count != b.Count {
			return b.Count - a.Count
		}
		return strings.Compare(a.ID, b.ID)
	})
	return append(result, ranked[:min(len(ranked), 100)]...), nil
}
