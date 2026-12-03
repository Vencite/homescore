package tasks

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"net/http"

	"homescore/internal/auth"
	"homescore/internal/web"
)

var cataloguePreviewKey = []byte(rand.Text())

var catalogueProtected = web.Error{Status: 409, Code: "catalogue_protected", Message: "Nie można zmienić chronionych właściwości kategorii."}

type deletion struct {
	scope string
	id    string
}

type deletionImpact struct {
	Tasks              int `json:"tasks"`
	ArchivedTasks      int `json:"archived_tasks"`
	Rooms              int `json:"rooms"`
	DisabledRooms      int `json:"disabled_rooms"`
	Categories         int `json:"categories"`
	DisabledCategories int `json:"disabled_categories"`
	DetachedTasks      int `json:"detached_tasks"`
	RecategorizedTasks int `json:"recategorized_tasks"`
	CancelledReminders int `json:"cancelled_reminders"`
	CoverageLinks      int `json:"coverage_links"`
	ClearedExclusion   int `json:"cleared_exclusion"`
}

type deletionPreview struct {
	deletionImpact
	Token string `json:"token"`
}

// Only fixed table names and predicates are interpolated. IDs are always bound.
func (d deletion) targets() string {
	predicate := func(table string) string {
		if d.scope != table && d.scope != "all" {
			return "0 AND ?1 IS NOT NULL"
		}
		return "NOT deleted AND (?1='' OR id=?1)"
	}
	return `WITH
		target_tasks AS (SELECT * FROM tasks WHERE ` + predicate("tasks") + `),
		target_rooms AS (SELECT * FROM rooms WHERE ` + predicate("rooms") + `),
		target_categories AS (SELECT * FROM categories WHERE id<>'other' AND ` + predicate("categories") + `),
		detached AS (SELECT * FROM tasks WHERE NOT deleted AND room IN (SELECT id FROM target_rooms) AND id NOT IN (SELECT id FROM target_tasks)),
		recategorized AS (SELECT * FROM tasks WHERE NOT deleted AND category IN (SELECT id FROM target_categories) AND id NOT IN (SELECT id FROM target_tasks)),
		cancelled AS (SELECT * FROM reminders WHERE status='pending' AND task IN (SELECT id FROM target_tasks)),
		coverage AS (SELECT * FROM task_coverage WHERE parent IN (SELECT id FROM target_tasks) OR child IN (SELECT id FROM target_tasks)),
		exclusion AS (SELECT id,excluded_category FROM household_preferences WHERE excluded_category IN (SELECT id FROM target_categories))
		`
}

func (d deletion) impact(ctx context.Context, tx *sql.Tx) (deletionImpact, error) {
	var v deletionImpact
	err := tx.QueryRowContext(ctx, d.targets()+`SELECT
		(SELECT count(*) FROM target_tasks), (SELECT count(*) FROM target_tasks WHERE NOT is_active OR archived_at<>''),
		(SELECT count(*) FROM target_rooms), (SELECT count(*) FROM target_rooms WHERE NOT is_active),
		(SELECT count(*) FROM target_categories), (SELECT count(*) FROM target_categories WHERE NOT is_active),
		(SELECT count(*) FROM detached), (SELECT count(*) FROM recategorized),
		(SELECT count(*) FROM cancelled), (SELECT count(*) FROM coverage), (SELECT count(*) FROM exclusion)`, d.id).
		Scan(&v.Tasks, &v.ArchivedTasks, &v.Rooms, &v.DisabledRooms, &v.Categories, &v.DisabledCategories,
			&v.DetachedTasks, &v.RecategorizedTasks, &v.CancelledReminders, &v.CoverageLinks, &v.ClearedExclusion)
	return v, err
}

func (d deletion) fingerprint(ctx context.Context, tx *sql.Tx, actor string) (string, error) {
	hash := hmac.New(sha256.New, cataloguePreviewKey)
	encoder := json.NewEncoder(hash)
	if err := encoder.Encode([]string{actor, d.scope}); err != nil {
		return "", err
	}
	for _, query := range []string{
		"SELECT * FROM target_tasks ORDER BY id",
		"SELECT * FROM target_rooms ORDER BY id",
		"SELECT * FROM target_categories ORDER BY id",
		"SELECT * FROM detached ORDER BY id",
		"SELECT * FROM recategorized ORDER BY id",
		"SELECT * FROM cancelled ORDER BY id",
		"SELECT * FROM coverage ORDER BY parent,child",
		"SELECT * FROM exclusion ORDER BY id",
		"SELECT * FROM task_needs WHERE task IN (SELECT id FROM target_tasks) ORDER BY task,user_id",
	} {
		if err := encoder.Encode(query); err != nil {
			return "", err
		}
		if err := d.hashRows(ctx, tx, encoder, query); err != nil {
			return "", err
		}
	}
	return hex.EncodeToString(hash.Sum(nil)), nil
}

func (d deletion) hashRows(ctx context.Context, tx *sql.Tx, encoder *json.Encoder, query string) error {
	rows, err := tx.QueryContext(ctx, d.targets()+query, d.id)
	if err != nil {
		return err
	}
	defer rows.Close()
	columns, err := rows.Columns()
	if err != nil {
		return err
	}
	values, handles := make([]any, len(columns)), make([]any, len(columns))
	for i := range values {
		handles[i] = &values[i]
	}
	for rows.Next() {
		if err := rows.Scan(handles...); err != nil {
			return err
		}
		if err := encoder.Encode(values); err != nil {
			return err
		}
	}
	return rows.Err()
}

func (d deletion) apply(ctx context.Context, tx *sql.Tx) error {
	for _, query := range []string{
		`UPDATE reminders SET status='cancelled', cancellation_reason='catalog_task_deleted',
			resolved=strftime('%Y-%m-%dT%H:%M:%fZ','now'),updated=strftime('%Y-%m-%dT%H:%M:%fZ','now')
			WHERE id IN (SELECT id FROM cancelled)`,
		"DELETE FROM task_needs WHERE task IN (SELECT id FROM target_tasks)",
		"DELETE FROM task_coverage WHERE (parent,child) IN (SELECT parent,child FROM coverage)",
		"UPDATE tasks SET deleted=1,is_active=0,need_since=NULL WHERE id IN (SELECT id FROM target_tasks)",
		"UPDATE tasks SET room=NULL WHERE id IN (SELECT id FROM detached)",
		"UPDATE tasks SET category='other' WHERE id IN (SELECT id FROM recategorized)",
		"UPDATE household_preferences SET excluded_category=NULL WHERE id IN (SELECT id FROM exclusion)",
		"UPDATE rooms SET deleted=1,is_active=0 WHERE id IN (SELECT id FROM target_rooms)",
		"UPDATE categories SET deleted=1,is_active=0 WHERE id IN (SELECT id FROM target_categories)",
	} {
		if _, err := tx.ExecContext(ctx, d.targets()+query, d.id); err != nil {
			return err
		}
	}
	return nil
}

func (s Service) deleteEntry(scope string) web.Handler {
	return func(_ http.ResponseWriter, r *http.Request) (any, error) {
		ctx, id := r.Context(), r.PathValue("id")
		tx, err := s.DB.BeginTx(ctx, nil)
		if err != nil {
			return nil, err
		}
		defer tx.Rollback()
		if _, err := auth.Recheck(r, tx); err != nil {
			return nil, err
		}
		if scope == "categories" && id == "other" {
			failure := catalogueProtected
			failure.Status = http.StatusNotFound
			return nil, failure
		}
		d := deletion{scope: scope, id: id}
		impact, err := d.impact(ctx, tx)
		if err != nil {
			return nil, err
		}
		if impact.Tasks+impact.Rooms+impact.Categories == 0 {
			return nil, sql.ErrNoRows
		}
		if err := d.apply(ctx, tx); err != nil {
			return nil, err
		}
		// Preserve the existing category DELETE response.
		return nil, tx.Commit()
	}
}

func (s Service) RegisterBulkDeletion(mux web.Router, requireOwner func(web.Handler) http.Handler) {
	mux.Handle("POST /api/catalog/deletion/preview", requireOwner(s.bulkDeletion(false)))
	mux.Handle("POST /api/catalog/deletion/apply", requireOwner(s.bulkDeletion(true)))
}

func (s Service) bulkDeletion(apply bool) web.Handler {
	return func(w http.ResponseWriter, r *http.Request) (any, error) {
		var input struct {
			Scope string `json:"scope"`
			Token string `json:"token"`
		}
		if err := web.Decode(w, r, &input); err != nil {
			return nil, err
		}
		switch input.Scope {
		case "tasks", "rooms", "categories", "all":
		default:
			return nil, web.BadRequest("Nieprawidłowy zakres usuwania.")
		}
		ctx := r.Context()
		d := deletion{scope: input.Scope}
		tx, err := s.DB.BeginTx(ctx, nil)
		if err != nil {
			return nil, err
		}
		defer tx.Rollback()
		actor, err := auth.Recheck(r, tx)
		if err != nil {
			return nil, err
		}
		if r.Header.Get("Authorization") != "" || actor.Role != "owner" {
			return nil, web.Error{Status: http.StatusForbidden, Message: "Ta operacja wymaga sesji właściciela."}
		}
		token, err := d.fingerprint(ctx, tx, actor.ID)
		if err != nil {
			return nil, err
		}
		if apply && !hmac.Equal([]byte(token), []byte(input.Token)) {
			return nil, web.Error{Status: 409, Code: "catalogue_preview_stale", Message: "Katalog się zmienił. Odśwież podgląd i potwierdź ponownie."}
		}
		impact, err := d.impact(ctx, tx)
		if err != nil {
			return nil, err
		}
		if !apply {
			return deletionPreview{impact, token}, nil
		}
		if impact.Tasks+impact.Rooms+impact.Categories != 0 {
			if err := d.apply(ctx, tx); err != nil {
				return nil, err
			}
		}
		return impact, tx.Commit()
	}
}
