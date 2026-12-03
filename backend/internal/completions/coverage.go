package completions

import (
	"context"
	"database/sql"

	"homescore/internal/web"
)

func snapshotCoverage(ctx context.Context, tx *sql.Tx, id, parent string, selected *[]string) error {
	const insert = `
		INSERT INTO completion_coverage (completion,child,scope)
		SELECT ?, e.child,t.scope FROM task_coverage e JOIN tasks t ON t.id=e.parent WHERE e.parent=?`
	if selected == nil {
		_, err := tx.ExecContext(ctx, insert, id, parent)
		return err
	}
	invalid := web.Error{Status: 409, Code: "coverage_changed", Message: "Sprawdź aktualną listę zadań składowych."}
	if len(*selected) > 100 {
		return invalid
	}
	seen := map[string]bool{}
	for _, child := range *selected {
		if !web.Text(child, 160) || seen[child] {
			return invalid
		}
		seen[child] = true
		result, err := tx.ExecContext(ctx, insert+" AND e.child=?", id, parent, child)
		if err != nil {
			return err
		}
		n, err := result.RowsAffected()
		if err != nil {
			return err
		}
		if n != 1 {
			return invalid
		}
	}
	return nil
}
