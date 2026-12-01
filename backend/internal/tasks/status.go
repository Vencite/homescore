package tasks

import "time"

type Status struct {
	Name              string  `json:"status"`
	Label             string  `json:"label"`
	LastCompletedAt   *string `json:"lastCompletedAt"`
	DaysSinceLastDone *int    `json:"daysSinceLastDone"`
	IntervalDays      int     `json:"intervalDays"`
	UrgencyScore      int     `json:"urgencyScore"`
}

func statusFor(t Task, last *string, today time.Time) Status {
	status := Status{LastCompletedAt: last, IntervalDays: t.Interval}
	todayDate, _ := time.Parse(time.DateOnly, today.Format(time.DateOnly))
	days := 0
	switch {
	case t.Cadence == "on_demand":
		status.Name, status.Label = "on_demand", "na żądanie"
		status.UrgencyScore = 50
	case last == nil:
		status.Name, status.Label = "no_history", "brak historii"
		status.UrgencyScore = 300
	default:
		date, _ := time.Parse(time.DateOnly, *last)
		days = max(0, int((todayDate.Unix()-date.Unix())/86400))
		status.DaysSinceLastDone = &days
		switch {
		case days <= t.Interval*3/4:
			status.Name, status.Label, status.UrgencyScore = "ok", "ok", 100
		case days <= t.Interval:
			status.Name, status.Label, status.UrgencyScore = "soon", "zbliża się", 200
		case days <= t.Interval*3/2:
			status.Name, status.Label, status.UrgencyScore = "should_do", "warto zrobić", 400
		case days <= t.Interval*2:
			status.Name, status.Label, status.UrgencyScore = "overdue", "zaległe", 500
		default:
			status.Name, status.Label, status.UrgencyScore = "very_overdue", "mocno zaległe", 600
		}
	}
	typeBoost := map[string]int{"quick": 10, "normal": 5}
	status.UrgencyScore = status.UrgencyScore*1000 + t.Priority*10 + min(days, 9999) + typeBoost[t.Type]
	return status
}
