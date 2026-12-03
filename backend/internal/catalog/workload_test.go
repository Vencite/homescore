package catalog

import (
	"math"
	"testing"
	"time"
)

func TestWorkloadEstimate(t *testing.T) {
	week, _ := time.Parse(time.DateOnly, "2026-04-27")
	initial := snapshot{Week: week, Members: 2, Target: 0, Tasks: []catalogTask{
		{ID: "shared", Scope: "shared", Interval: 14, Minutes: 30, Points: 5, Active: true, Eligible: true},
		{ID: "personal", Scope: "personal", Interval: 7, Minutes: 10, Points: 1.5, Active: true, Eligible: true},
		{ID: "seasonal", Scope: "shared", Interval: 7, Minutes: 70, Points: 100, Active: true, Months: 1 << 4, Covered: true},
		{ID: "unknown", Scope: "shared", Interval: 7, Minutes: 0, Points: 1, Active: true},
		{ID: "on-demand", Scope: "shared", Minutes: 13, Points: 20, Active: true, Eligible: true},
		{ID: "archived", Scope: "shared", Interval: 7, Minutes: 100, Points: 100, Eligible: true},
	}}
	result := calculate(initial, nil)
	if result.Recurring.Points != 5.5 || result.Recurring.GoalMinutes != 35 || math.Abs(result.Recurring.Minutes-65) > 1e-9 ||
		result.Recurring.Unknown != 1 || result.Recurring.GoalTasks != 2 || result.Recurring.GoalUnknown != 0 || result.Unscheduled.Minutes != 13 || result.Difference != 5.5 || *result.TargetPercent != 0 ||
		*result.SuggestedTarget != 3 || result.Overlap != 1 || result.Seasonal != 1 || result.PerPerson.Points != 2.75 {
		t.Fatalf("unexpected estimates: %+v", result)
	}
	empty := calculate(snapshot{Week: week}, nil)
	if empty.TargetPercent != nil || empty.SuggestedTarget != nil || empty.Difference != 0 {
		t.Fatalf("unexpected empty balance: %+v", empty)
	}
}

func TestCalibrationPoints(t *testing.T) {
	for _, test := range []struct {
		minutes, rate int
		points        float64
	}{
		{30, 600, 5}, {20, 600, 3.25}, {5, 600, .75}, {3, 800, .5}, {1, 6000, .25}, {1440, 25, 100},
	} {
		if got := proposedPoints(test.minutes, test.rate); got != test.points {
			t.Errorf("%d min at %d: got %g want %g", test.minutes, test.rate, got, test.points)
		}
	}
}

func TestRecurringMissingTimeForSelectedWeek(t *testing.T) {
	week, _ := time.Parse(time.DateOnly, "2026-04-27")
	fixture := snapshot{Week: week, Tasks: []catalogTask{
		{ID: "off-season", Active: true, Eligible: true, Interval: 7, Months: 1 << 5},
		{ID: "personal", Active: true, Eligible: true, Interval: 7, Scope: "personal"},
		{ID: "shared", Active: true, Eligible: true, Interval: 7, Minutes: 30},
	}}
	result := calculate(fixture, nil)
	if result.Recurring.Unknown != 0 || result.Recurring.Minutes != 30 || result.SuggestedTarget != nil {
		t.Fatalf("irrelevant estimates affected the week: %+v", result.Recurring)
	}
	fixture.Members = 1
	result = calculate(fixture, nil)
	if result.Recurring.Unknown != 1 || result.Recurring.GoalUnknown != 1 ||
		result.Recurring.GoalTasks != 2 || result.Recurring.GoalMinutes != 30 {
		t.Fatalf("goal-eligible partial estimate: %+v", result.Recurring)
	}
}
