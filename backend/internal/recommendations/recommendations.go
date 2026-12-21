package recommendations

import (
	"cmp"
	"context"
	"net/http"
	"slices"
	"strconv"
	"time"

	"homescore/internal/auth"
	"homescore/internal/tasks"
	"homescore/internal/web"
)

type Service struct {
	Location *time.Location
	Tasks    tasks.Service
}

type suggestion struct {
	Task    tasks.Task `json:"task"`
	Reasons []string   `json:"reasons"`
}

func (s Service) Register(mux web.Router, require func(web.Handler) http.Handler) {
	mux.Handle("GET /api/recommendations", require(s.list))
}

func (s Service) list(_ http.ResponseWriter, r *http.Request) (any, error) {
	var minutes int
	if raw := r.URL.Query().Get("minutes"); raw != "" {
		parsed, err := strconv.Atoi(raw)
		if err != nil || (parsed != 5 && parsed != 15 && parsed != 30) {
			return nil, web.BadRequest("Wybierz limit 5, 15 lub 30 minut.")
		}
		minutes = parsed
	}
	active, err := s.Tasks.List(r.Context(), false, time.Now().In(s.Location), auth.Current(r).ID)
	if err != nil {
		return nil, err
	}
	return rank(active, minutes), nil
}

// Ranked returns the tasks suggested to a member, most urgent first.
func (s Service) Ranked(ctx context.Context, now time.Time, user string) ([]tasks.Task, error) {
	active, err := s.Tasks.List(ctx, false, now, user)
	if err != nil {
		return nil, err
	}
	var result []tasks.Task
	for _, item := range rank(active, 0) {
		result = append(result, item.Task)
	}
	return result, nil
}

func rank(active []tasks.Task, minutes int) []suggestion {
	result := []suggestion{}
	for _, task := range active {
		if minutes > 0 && (task.EstimatedMinutes == 0 || task.EstimatedMinutes > minutes) {
			continue
		}
		if task.Cadence == "on_demand" && !task.NeedsDone {
			continue
		}
		switch task.Status.Name {
		case "due", "needed", "no_history":
		default:
			continue
		}
		reason := task.Status.Label
		if task.Status.DaysOverdue > 0 {
			reason = strconv.Itoa(task.Status.DaysOverdue) + " dni po terminie"
		}
		result = append(result, suggestion{task, []string{reason}})
	}
	slices.SortFunc(result, func(a, b suggestion) int {
		priority := func(t tasks.Task) int {
			switch t.Status.Name {
			case "due":
				return 2
			case "needed":
				return 1
			default:
				return 0
			}
		}
		at, bt := a.Task, b.Task
		if order := cmp.Compare(priority(bt), priority(at)); order != 0 {
			return order
		}
		if at.Status.Name == "due" {
			if order := cmp.Compare(int64(bt.Status.DaysOverdue)*int64(at.Interval), int64(at.Status.DaysOverdue)*int64(bt.Interval)); order != 0 {
				return order
			}
		}
		if order := cmp.Compare(min(bt.Priority, 2), min(at.Priority, 2)); order != 0 {
			return order
		}
		if order := cmp.Compare(bt.Points, at.Points); order != 0 {
			return order
		}
		if order := cmp.Compare(at.Name, bt.Name); order != 0 {
			return order
		}
		return cmp.Compare(at.ID, bt.ID)
	})
	return result
}
