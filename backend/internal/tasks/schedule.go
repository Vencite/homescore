package tasks

import (
	"context"
	"database/sql"
	"slices"
	"time"

	"homescore/internal/web"
)

const fullYear = (1 << 12) - 1

func InSeason(mask int, date time.Time) bool {
	return mask == 0 || mask&(1<<(date.Month()-1)) != 0
}

func seasonStart(mask int, today time.Time) time.Time {
	start := time.Date(today.Year(), today.Month(), 1, 0, 0, 0, 0, today.Location())
	for previous := start.AddDate(0, -1, 0); InSeason(mask, previous); previous = previous.AddDate(0, -1, 0) {
		start = previous
	}
	return start
}

func monthMask(months []int) (int, bool) {
	mask := 0
	for _, month := range months {
		if month < 1 || month > 12 || mask&(1<<(month-1)) != 0 {
			return 0, false
		}
		mask |= 1 << (month - 1)
	}
	if mask == fullYear {
		mask = 0
	}
	return mask, true
}

func monthList(mask int) []int {
	result := []int{}
	for month := 1; month <= 12; month++ {
		if mask&(1<<(month-1)) != 0 {
			result = append(result, month)
		}
	}
	return result
}

type CoveredTask struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

type taskPatch struct {
	taskInput
	Scope        *string   `json:"scope"`
	Months       *[]int    `json:"active_months"`
	Covers       *[]string `json:"covers"`
	ConfirmScope bool      `json:"confirm_scope_change"`
}

type schedule struct {
	Scope, Cadence string
	Months         int
}

func validateSchedule(p taskPatch) error {
	if p.Scope != nil && !slices.Contains([]string{"shared", "personal"}, *p.Scope) {
		return web.BadRequest("Nieprawidłowy zasięg zadania.")
	}
	if p.Months != nil {
		if _, ok := monthMask(*p.Months); !ok {
			return web.BadRequest("Nieprawidłowe miesiące sezonu.")
		}
	}
	if p.Covers != nil && len(*p.Covers) > 100 {
		return web.BadRequest("Wybierz maksymalnie 100 zadań składowych.")
	}
	return nil
}

func readSchedule(ctx context.Context, tx *sql.Tx, id string) (schedule, error) {
	var state schedule
	err := tx.QueryRowContext(ctx, "SELECT scope,cadence_type,active_months FROM tasks WHERE id=? AND NOT deleted", id).
		Scan(&state.Scope, &state.Cadence, &state.Months)
	return state, err
}

func updateSchedule(ctx context.Context, tx *sql.Tx, id, actor string, old schedule, p taskPatch, now time.Time) error {
	scope := valueOr(p.Scope, old.Scope)
	cadence := valueOr(p.Cadence, old.Cadence)
	months := old.Months
	if p.Months != nil {
		months, _ = monthMask(*p.Months)
	}
	if old.Scope != scope && !p.ConfirmScope && old.Scope != "" {
		return web.Error{Status: 409, Code: "scope_confirmation_required", Message: "Potwierdź zmianę zasięgu harmonogramu."}
	}
	if old.Scope != scope || old.Months != months {
		if _, err := tx.ExecContext(ctx, "UPDATE tasks SET scope=?,active_months=? WHERE id=?", scope, months, id); err != nil {
			return err
		}
	}
	if old.Scope != scope || old.Cadence != cadence {
		if _, err := tx.ExecContext(ctx, "DELETE FROM task_needs WHERE task=?", id); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, "UPDATE tasks SET need_since=NULL WHERE id=?", id); err != nil {
			return err
		}
	}
	if p.Need != nil && cadence == "on_demand" {
		if err := setNeed(ctx, tx, id, actor, scope, *p.Need, now); err != nil {
			return err
		}
	}
	if p.Covers != nil {
		if err := replaceCoverage(ctx, tx, id, *p.Covers); err != nil {
			return err
		}
	}
	if old.Scope != scope || old.Months != months || old.Cadence != cadence || p.Active != nil || p.Covers != nil {
		return validateCoverage(ctx, tx, id)
	}
	return nil
}

func setNeed(ctx context.Context, tx *sql.Tx, id, actor, scope string, need bool, now time.Time) error {
	var mark any
	if need {
		mark = now.UTC().Truncate(time.Millisecond).Format(time.RFC3339Nano)
	}
	if scope == "shared" {
		_, err := tx.ExecContext(ctx, "UPDATE tasks SET need_since=? WHERE id=?", mark, id)
		return err
	}
	if need {
		_, err := tx.ExecContext(ctx, `INSERT INTO task_needs VALUES (?,?,?)
			ON CONFLICT(task,user_id) DO UPDATE SET marked_at=excluded.marked_at`, id, actor, mark)
		return err
	}
	_, err := tx.ExecContext(ctx, "DELETE FROM task_needs WHERE task=? AND user_id=?", id, actor)
	return err
}

func coverageError() error {
	return web.Error{Status: 400, Code: "invalid_coverage", Message: "Zadania składowe muszą być aktywne, cykliczne i mieć ten sam zasięg oraz sezon. Powiązania nie mogą tworzyć łańcuchów."}
}

func replaceCoverage(ctx context.Context, tx *sql.Tx, parent string, children []string) error {
	if _, err := tx.ExecContext(ctx, "DELETE FROM task_coverage WHERE parent=?", parent); err != nil {
		return err
	}
	seen := map[string]bool{}
	for _, child := range children {
		if !web.Text(child, 160) || child == parent || seen[child] {
			return coverageError()
		}
		seen[child] = true
		result, err := tx.ExecContext(ctx, "INSERT INTO task_coverage(parent,child) SELECT ?,id FROM tasks WHERE id=? AND NOT deleted", parent, child)
		if err != nil {
			return err
		}
		if n, err := result.RowsAffected(); err != nil {
			return err
		} else if n != 1 {
			return coverageError()
		}
	}
	return nil
}

// Validate both directions after editing an endpoint of a one-level graph.
func validateCoverage(ctx context.Context, tx *sql.Tx, id string) error {
	var invalid bool
	err := tx.QueryRowContext(ctx, `SELECT EXISTS(
		SELECT 1 FROM task_coverage e JOIN tasks p ON p.id=e.parent JOIN tasks c ON c.id=e.child
		WHERE (p.id=? OR c.id=?) AND (
			NOT p.is_active OR NOT c.is_active OR c.cadence_type!='interval' OR p.scope!=c.scope OR
			p.active_months!=c.active_months OR
			EXISTS(SELECT 1 FROM task_coverage WHERE child=p.id) OR
			EXISTS(SELECT 1 FROM task_coverage WHERE parent=c.id)))`, id, id).Scan(&invalid)
	if err != nil {
		return err
	}
	if invalid {
		return coverageError()
	}
	return nil
}

func invalidScheduleUpdate(current Task, desired taskValues) bool {
	return (!desired.Active && (current.coveredChild || len(current.Covers) > 0)) ||
		(current.coveredChild && desired.Cadence != "interval")
}
