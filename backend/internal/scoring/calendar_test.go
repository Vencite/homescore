package scoring

import (
	"testing"
	"time"
	_ "time/tzdata"
)

func TestDatesInWarsaw(t *testing.T) {
	warsaw, err := time.LoadLocation("Europe/Warsaw")
	if err != nil {
		t.Fatal(err)
	}
	now := time.Date(2026, 3, 29, 22, 30, 0, 0, time.UTC).In(warsaw)
	want := Calendar{
		Today: "2026-03-30", WeekStart: "2026-03-30", WeekEnd: "2026-04-05",
		Month: "2026-03-01", MonthEnd: "2026-03-31",
	}
	if got := Dates(now); got != want {
		t.Fatalf("Dates(%v) = %+v, want %+v", now, got, want)
	}
}
