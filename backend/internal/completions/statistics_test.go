package completions

import "testing"

func TestStatisticsRange(t *testing.T) {
	for _, test := range []struct {
		from, to string
		valid    bool
	}{
		{"2024-01-01", "2024-12-31", true},
		{"2024-01-01", "2025-01-01", false},
		{"2024-12-31", "2024-01-01", false},
		{"2026-02-29", "2026-03-01", false},
		{"0000-12-31", "0001-01-01", false},
		{"2026-12-02", "2026-12-02", true},
	} {
		if statisticsRange(test.from, test.to) != test.valid {
			t.Errorf("range %s to %s should have valid=%v", test.from, test.to, test.valid)
		}
	}
}
