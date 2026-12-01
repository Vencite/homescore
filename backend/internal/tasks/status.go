package tasks

import "time"

type Status struct {
	Name              string  `json:"status"`
	Label             string  `json:"label"`
	LastCompletedAt   *string `json:"lastCompletedAt"`
	LastCompletedBy   *string `json:"lastCompletedBy"`
	DaysSinceLastDone *int    `json:"daysSinceLastDone"`
	NextDue           *string `json:"nextDue"`
	DaysOverdue       int     `json:"daysOverdue"`
}

func statusFor(t Task, last, person *string, today time.Time) Status {
	status := Status{LastCompletedAt: last, LastCompletedBy: person}
	if last != nil {
		date, _ := time.Parse(time.DateOnly, *last)
		day, _ := time.Parse(time.DateOnly, today.Format(time.DateOnly))
		days := int((day.Unix() - date.Unix()) / 86400)
		status.DaysSinceLastDone = &days
		if t.Cadence == "interval" {
			due := date.AddDate(0, 0, t.Interval).Format(time.DateOnly)
			status.NextDue = &due
			status.DaysOverdue = max(0, days-t.Interval)
		}
	}
	switch {
	case t.Cadence == "on_demand" && t.NeedsDone:
		status.Name, status.Label = "needed", "do wykonania"
	case last == nil:
		status.Name, status.Label = "no_history", "brak historii"
	case t.Cadence == "on_demand":
		status.Name, status.Label = "on_demand", "według potrzeby"
	case *status.NextDue <= today.Format(time.DateOnly):
		status.Name, status.Label = "due", "czas wykonać"
	default:
		status.Name, status.Label = "ok", "jeszcze nie czas"
	}
	return status
}
