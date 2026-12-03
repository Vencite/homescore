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
	CoveredBy         *string `json:"coveredBy,omitempty"`
}

func statusFor(t Task, last, person *string, today time.Time) Status {
	status := Status{LastCompletedAt: last, LastCompletedBy: person}
	if last != nil {
		date, _ := time.Parse(time.DateOnly, *last)
		day, _ := time.Parse(time.DateOnly, today.Format(time.DateOnly))
		days := int((day.Unix() - date.Unix()) / 86400)
		status.DaysSinceLastDone = &days
		if t.Cadence == "interval" {
			due := date.AddDate(0, 0, t.Interval)
			if t.monthMask != 0 && t.monthMask != fullYear && InSeason(t.monthMask, day) {
				start := seasonStart(t.monthMask, day)
				if due.Before(start) {
					due = start
				}
			}
			for !InSeason(t.monthMask, due) {
				due = time.Date(due.Year(), due.Month()+1, 1, 0, 0, 0, 0, time.UTC)
			}
			value := due.Format(time.DateOnly)
			status.NextDue = &value
			status.DaysOverdue = max(0, int((day.Unix()-due.Unix())/86400))
		}
	}
	if !InSeason(t.monthMask, today) {
		status.Name, status.Label = "outside_season", "poza sezonem"
		status.NextDue = nil
		status.DaysOverdue = 0
		return status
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
