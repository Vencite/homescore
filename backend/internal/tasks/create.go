package tasks

import (
	"context"
	"database/sql"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"homescore/internal/web"
)

type taskValues struct {
	Name, Room, Category, Description, Aliases, Type, Cadence string
	Points                                                    float64
	Interval, MinGap, Minutes, Priority                       int
	Counts, Active, NeedsDone                                 bool
	Scope                                                     string
	Months                                                    int
}

func valueOr[T any](value *T, fallback T) T {
	if value == nil {
		return fallback
	}
	return *value
}

func taskForCreate(i taskInput) taskValues {
	t := taskValues{
		Scope: "shared", Name: strings.TrimSpace(valueOr(i.Name, "")), Room: valueOr(i.Room, ""), Category: valueOr(i.Category, ""),
		Description: valueOr(i.Description, ""), Aliases: valueOr(i.Aliases, ""), Points: valueOr(i.Points, 0),
		Type: valueOr(i.Type, "normal"), Cadence: valueOr(i.Cadence, "interval"), Interval: valueOr(i.Interval, 7),
		MinGap: valueOr(i.MinGap, 0), Minutes: valueOr(i.Minutes, 0), Priority: valueOr(i.Priority, 0),
		Counts: valueOr(i.Counts, true), Active: valueOr(i.Active, true),
	}
	if t.Cadence == "on_demand" {
		t.Interval = 0
		t.NeedsDone = valueOr(i.Need, false)
	}
	return t
}

func (t taskValues) invalidField() string {
	switch {
	case t.Name == "" || utf8.RuneCountInString(t.Name) > 160:
		return "name"
	case !(t.Points > 0 && t.Points <= 100):
		return "points"
	case utf8.RuneCountInString(t.Description) > 2000:
		return "description"
	case utf8.RuneCountInString(t.Aliases) > 300:
		return "aliases"
	case !slices.Contains([]string{"quick", "normal", "big", "seasonal"}, t.Type):
		return "task_type"
	case t.Cadence != "interval" && t.Cadence != "on_demand":
		return "cadence_type"
	case t.Cadence == "interval" && (t.Interval < 1 || t.Interval > 36500):
		return "interval_days"
	case t.MinGap < 0 || t.MinGap > 36500:
		return "min_gap_days"
	case t.Minutes < 0 || t.Minutes > 1440:
		return "estimated_minutes"
	case t.Priority < 0 || t.Priority > 1000000:
		return "priority"
	}
	return ""
}

type taskWriter interface {
	ExecContext(context.Context, string, ...any) (sql.Result, error)
}

func insertTask(ctx context.Context, db taskWriter, id string, t taskValues, actor string, now time.Time) error {
	archivedAt := ""
	if !t.Active {
		archivedAt = now.UTC().Format(time.RFC3339)
	}
	var needSince any
	if t.NeedsDone {
		needSince = now.UTC().Truncate(time.Millisecond).Format(time.RFC3339Nano)
	}
	result, err := db.ExecContext(ctx, `
		INSERT INTO tasks (id,room,category,name,description,points,task_type,cadence_type,interval_days,
			counts_toward_weekly_goal,priority,is_active,archived_at,created_by,min_gap_days,estimated_minutes,need_since,aliases,scope,active_months)
		SELECT ?,NULLIF(?,''),?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM categories WHERE id=? AND NOT deleted)
		AND (?='' OR EXISTS (SELECT 1 FROM rooms WHERE id=? AND NOT deleted))`,
		id, t.Room, t.Category, t.Name, t.Description, t.Points, t.Type, t.Cadence, t.Interval,
		t.Counts, t.Priority, t.Active, archivedAt, actor, t.MinGap, t.Minutes, needSince, t.Aliases, t.Scope, t.Months, t.Category, t.Room, t.Room)
	if err != nil {
		return err
	}
	count, err := result.RowsAffected()
	if err == nil && count == 0 {
		return web.BadRequest("Pomieszczenie lub kategoria jest niedostępna.")
	}
	return err
}

func valuesFromTask(t Task) taskValues {
	return taskValues{
		Scope: t.Scope, Months: t.monthMask, Name: t.Name, Room: t.Room, Category: t.Category, Description: t.Description, Aliases: t.Aliases,
		Type: t.Type, Cadence: t.Cadence, Points: t.Points, Interval: t.Interval, MinGap: t.MinGapDays,
		Minutes: t.EstimatedMinutes, Priority: t.Priority, Counts: t.CountsTowardsGoal, Active: t.Active, NeedsDone: t.NeedsDone,
	}
}
