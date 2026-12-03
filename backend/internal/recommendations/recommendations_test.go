package recommendations

import (
	"slices"
	"testing"

	"homescore/internal/tasks"
)

func TestPriorityRespectsRateAndEligibility(t *testing.T) {
	makeTask := func(id, status string, interval, overdue, priority, minutes int, points float64) tasks.Task {
		return tasks.Task{ID: id, Name: id, Cadence: "interval", Interval: interval, Priority: priority, EstimatedMinutes: minutes, Points: points,
			Status: tasks.Status{Name: status, DaysOverdue: overdue}}
	}
	input := []tasks.Task{
		makeTask("more overdue", "due", 7, 5, 0, 9, 1),
		makeTask("elevated", "due", 5, 2, 2, 5, 3),
		makeTask("legacy", "due", 10, 4, 1000000, 5, 2),
		makeTask("lower priority", "due", 10, 4, 0, 5, 100),
		makeTask("outside", "outside_season", 7, 15, 2, 5, 10),
		makeTask("unknown time", "no_history", 7, 0, 2, 0, 5),
	}
	expected := []string{"more overdue", "elevated", "legacy", "lower priority", "unknown time"}
	got := rank(input, 0)
	ids := func(rows []suggestion) []string {
		var result []string
		for _, row := range rows {
			result = append(result, row.Task.ID)
		}
		return result
	}
	if !slices.Equal(ids(got), expected) || !slices.Equal(ids(rank(input, 5)), expected[1:4]) {
		t.Fatalf("unexpected priority/time order: %v, %v", ids(got), ids(rank(input, 5)))
	}
}
