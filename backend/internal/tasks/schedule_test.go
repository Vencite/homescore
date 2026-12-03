package tasks

import (
	"testing"
	"time"
)

func TestSeasonalReentry(t *testing.T) {
	location, err := time.LoadLocation("Europe/Warsaw")
	if err != nil {
		t.Fatal(err)
	}
	last := "2024-02-29"
	mask, _ := monthMask([]int{11, 12, 1, 2})
	task := Task{Cadence: "interval", Interval: 14, monthMask: mask}
	tests := []struct {
		date, status, due string
		overdue           int
	}{
		{"2024-03-14", "outside_season", "", 0},
		{"2024-10-27", "outside_season", "", 0},
		{"2024-11-01", "due", "2024-11-01", 0},
		{"2024-12-03", "due", "2024-11-01", 32},
		{"2025-01-03", "due", "2024-11-01", 63},
	}
	for _, tc := range tests {
		now, err := time.ParseInLocation(time.DateOnly, tc.date, location)
		if err != nil {
			t.Fatal(err)
		}
		state := statusFor(task, &last, nil, now)
		if state.Name != tc.status || valueOr(state.NextDue, "") != tc.due || state.DaysOverdue != tc.overdue {
			t.Errorf("%s: got %+v", tc.date, state)
		}
	}
	now, _ := time.ParseInLocation(time.DateOnly, "2024-11-01", location)
	task.Interval = 365
	if next := statusFor(task, &last, nil, now); valueOr(next.NextDue, "") != "2025-02-28" || next.Name != "ok" {
		t.Fatalf("interval extending beyond re-entry: %+v", next)
	}
	task.Cadence, task.NeedsDone = "on_demand", true
	summer := now.AddDate(0, -4, 0)
	if statusFor(task, nil, nil, summer).Name != "outside_season" || statusFor(task, nil, nil, now).Name != "needed" {
		t.Fatal("a need mark must survive the off-season without appearing in recommendations")
	}
	task.monthMask = 0
	if statusFor(task, nil, nil, summer).Name != "needed" {
		t.Fatal("all-year tasks remain eligible")
	}
}
