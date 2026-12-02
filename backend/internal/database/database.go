package database

import (
	"context"
	"database/sql"
	"embed"
	"errors"
	"fmt"
	"net/url"
	"os"
	"path/filepath"

	_ "modernc.org/sqlite"
)

//go:embed migrations/*.sql
var migrations embed.FS

func Open(ctx context.Context, path string) (*sql.DB, error) {
	db, err := connect(path)
	if err != nil {
		return nil, err
	}
	if err := migrate(ctx, db); err != nil {
		db.Close()
		return nil, err
	}
	return db, nil
}

func connect(path string) (*sql.DB, error) {
	absolute, err := filepath.Abs(path)
	if err != nil {
		return nil, err
	}
	uri := url.URL{Scheme: "file", Path: absolute, RawQuery: "_pragma=foreign_keys(1)&_pragma=busy_timeout(5000)&_pragma=journal_mode(WAL)&_txlock=immediate"}
	db, err := sql.Open("sqlite", uri.String())
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	return db, nil
}

func migrate(ctx context.Context, db *sql.DB) error {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.ExecContext(ctx, "CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY)"); err != nil {
		return err
	}
	files, err := migrations.ReadDir("migrations")
	if err != nil {
		return err
	}
	for _, file := range files {
		var applied bool
		if err := tx.QueryRowContext(ctx, "SELECT EXISTS(SELECT 1 FROM schema_migrations WHERE name = ?)", file.Name()).Scan(&applied); err != nil {
			return err
		}
		if applied {
			continue
		}
		body, err := migrations.ReadFile("migrations/" + file.Name())
		if err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, string(body)); err != nil {
			return fmt.Errorf("migration %s: %w", file.Name(), err)
		}
		if _, err := tx.ExecContext(ctx, "INSERT INTO schema_migrations VALUES (?)", file.Name()); err != nil {
			return err
		}
	}
	// Early development builds recorded 003 with a boolean needs_done column.
	var legacy, aliases bool
	if err := tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM pragma_table_info('tasks') WHERE name='needs_done'),
		EXISTS(SELECT 1 FROM pragma_table_info('tasks') WHERE name='aliases')`).Scan(&legacy, &aliases); err != nil {
		return err
	}
	if legacy {
		if !aliases {
			if _, err := tx.ExecContext(ctx, `ALTER TABLE tasks ADD COLUMN aliases TEXT NOT NULL DEFAULT '' CHECK(length(aliases)<=300)`); err != nil {
				return err
			}
		}
		// The old flag has no timestamp. Preserve outstanding requests at upgrade time.
		if _, err := tx.ExecContext(ctx, `ALTER TABLE tasks ADD COLUMN need_since TEXT;
			UPDATE tasks SET need_since=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE needs_done=1 AND cadence_type='on_demand';
			ALTER TABLE tasks DROP COLUMN needs_done;`); err != nil {
			return fmt.Errorf("upgrade legacy task schedule: %w", err)
		}
	}
	return tx.Commit()
}

func Backup(ctx context.Context, db *sql.DB, destination string) error {
	_, err := VerifiedBackup(ctx, db, destination)
	return err
}

func VerifiedBackup(ctx context.Context, db *sql.DB, destination string) (string, error) {
	// SQLite builds a consistent standalone database before any output is published.
	dir, err := os.MkdirTemp(filepath.Dir(destination), ".homescore-backup-*")
	if err != nil {
		return "", err
	}
	defer os.RemoveAll(dir)
	snapshot := filepath.Join(dir, "snapshot.sqlite")
	if _, err := db.ExecContext(ctx, "VACUUM INTO ?", snapshot); err != nil {
		return "", err
	}
	if err := os.Chmod(snapshot, 0600); err != nil {
		return "", err
	}
	schema, err := SnapshotSchema(ctx, snapshot)
	if err != nil {
		return "", err
	}
	file, err := os.Open(snapshot)
	if err != nil {
		return "", err
	}
	if err := errors.Join(file.Sync(), file.Close()); err != nil {
		return "", err
	}
	if err := os.Link(snapshot, destination); err != nil {
		return "", err
	}
	parent, err := os.Open(filepath.Dir(destination))
	if err != nil {
		return schema, err
	}
	return schema, errors.Join(parent.Sync(), parent.Close())
}
