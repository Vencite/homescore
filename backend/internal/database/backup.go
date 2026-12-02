package database

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io"
	"net/url"
	"os"
	"path/filepath"
)

func BackupFile(ctx context.Context, path, destination string) error {
	db, err := BackupSource(path)
	if err != nil {
		return err
	}
	defer db.Close()
	return Backup(ctx, db, destination)
}

// BackupSource opens an existing database without applying migrations.
func BackupSource(path string) (*sql.DB, error) {
	if _, err := os.Stat(path); err != nil {
		return nil, err
	}
	return connect(path)
}

// Restore publishes the database only after SQLite validates the copy.
func Restore(ctx context.Context, destination, source string) error {
	return RestoreInput(ctx, destination, func(_, target string) error {
		return copySnapshot(source, target)
	})
}

// RestoreInput lets a portable archive reader supply and verify the snapshot in staging.
func RestoreInput(ctx context.Context, destination string, unpack func(string, string) error) error {
	for _, path := range []string{destination, destination + "-wal", destination + "-shm"} {
		if _, err := os.Lstat(path); !errors.Is(err, os.ErrNotExist) {
			if err != nil {
				return err
			}
			return errors.New("restore requires a fresh data directory")
		}
	}
	if err := os.MkdirAll(filepath.Dir(destination), 0700); err != nil {
		return err
	}
	staging, err := os.MkdirTemp(filepath.Dir(destination), ".homescore-restore-*")
	if err != nil {
		return err
	}
	defer os.RemoveAll(staging)
	copied := filepath.Join(staging, "snapshot.sqlite")
	if err := unpack(staging, copied); err != nil {
		return err
	}
	db, err := connect(copied)
	if err != nil {
		return err
	}
	defer db.Close()
	if _, err := snapshotSchema(ctx, db); err != nil {
		return err
	}
	if _, err := db.ExecContext(ctx, "DELETE FROM sessions"); err != nil {
		return err
	}
	if err := migrate(ctx, db); err != nil {
		return err
	}
	if _, err := db.ExecContext(ctx, "DELETE FROM api_tokens; DELETE FROM password_resets"); err != nil {
		return err
	}
	return Backup(ctx, db, destination)
}

func copySnapshot(source, copied string) error {
	var input io.Reader = os.Stdin
	if source != "-" {
		file, err := os.Open(source)
		if err != nil {
			return err
		}
		defer file.Close()
		info, err := file.Stat()
		if err != nil {
			return err
		}
		if !info.Mode().IsRegular() {
			return errors.New("restore requires a SQLite snapshot file")
		}
		input = file
	}
	out, err := os.OpenFile(copied, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		return err
	}
	_, copyErr := io.Copy(out, input)
	if err := errors.Join(copyErr, out.Close()); err != nil {
		return err
	}

	return nil
}

// SnapshotSchema validates a standalone snapshot without changing its bytes.
func SnapshotSchema(ctx context.Context, path string) (string, error) {
	absolute, err := filepath.Abs(path)
	if err != nil {
		return "", err
	}
	uri := url.URL{Scheme: "file", Path: absolute, RawQuery: "mode=ro&immutable=1"}
	db, err := sql.Open("sqlite", uri.String())
	if err != nil {
		return "", err
	}
	defer db.Close()
	return snapshotSchema(ctx, db)
}

func snapshotSchema(ctx context.Context, db *sql.DB) (string, error) {
	var integrity string
	if err := db.QueryRowContext(ctx, "PRAGMA quick_check").Scan(&integrity); err != nil {
		return "", err
	}
	if integrity != "ok" {
		return "", errors.New("SQLite integrity check failed")
	}
	var migrated bool
	if err := db.QueryRowContext(ctx, "SELECT EXISTS(SELECT 1 FROM schema_migrations WHERE name='001_initial.sql')").Scan(&migrated); err != nil {
		return "", err
	}
	if !migrated {
		return "", errors.New("file is not a HomeScore database")
	}
	var violations int
	if err := db.QueryRowContext(ctx, "SELECT count(*) FROM pragma_foreign_key_check").Scan(&violations); err != nil {
		return "", err
	}
	if violations != 0 {
		return "", errors.New("backup contains invalid foreign keys")
	}

	files, err := migrations.ReadDir("migrations")
	if err != nil {
		return "", err
	}
	rows, err := db.QueryContext(ctx, "SELECT name FROM schema_migrations ORDER BY name")
	if err != nil {
		return "", err
	}
	defer rows.Close()
	schema := ""
	index := 0
	for rows.Next() {
		if err := rows.Scan(&schema); err != nil {
			return "", err
		}
		if index >= len(files) || files[index].Name() != schema {
			return "", fmt.Errorf("unsupported HomeScore schema: %s", schema)
		}
		index++
	}
	return schema, rows.Err()
}

// ClearSnapshotResets revokes reset links on rollback without migrating the snapshot.
func ClearSnapshotResets(ctx context.Context, path string) error {
	db, err := connect(path)
	if err != nil {
		return err
	}
	defer db.Close()
	var exists bool
	if err := db.QueryRowContext(ctx, "SELECT EXISTS(SELECT 1 FROM sqlite_schema WHERE name='password_resets')").Scan(&exists); err != nil || !exists {
		return err
	}
	if _, err := db.ExecContext(ctx, "DELETE FROM password_resets"); err != nil {
		return err
	}
	_, err = db.ExecContext(ctx, "PRAGMA wal_checkpoint(TRUNCATE)")
	return err
}
