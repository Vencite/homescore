package database

import (
	"context"
	"errors"
	"io"
	"os"
	"path/filepath"
)

func BackupFile(ctx context.Context, path, destination string) error {
	if _, err := os.Stat(path); err != nil {
		return err
	}
	db, err := Open(ctx, path)
	if err != nil {
		return err
	}
	defer db.Close()
	return Backup(ctx, db, destination)
}

// Restore publishes the database only after SQLite validates the copy.
func Restore(ctx context.Context, destination, source string) error {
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
	copied := filepath.Join(staging, "snapshot.sqlite")
	out, err := os.OpenFile(copied, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		return err
	}
	_, copyErr := io.Copy(out, input)
	if err := errors.Join(copyErr, out.Close()); err != nil {
		return err
	}
	db, err := connect(copied)
	if err != nil {
		return err
	}
	defer db.Close()
	var integrity string
	if err := db.QueryRowContext(ctx, "PRAGMA quick_check").Scan(&integrity); err != nil {
		return err
	}
	if integrity != "ok" {
		return errors.New("SQLite integrity check failed")
	}
	var migrated bool
	if err := db.QueryRowContext(ctx, "SELECT EXISTS(SELECT 1 FROM schema_migrations WHERE name='001_initial.sql')").Scan(&migrated); err != nil {
		return err
	}
	if !migrated {
		return errors.New("file is not a HomeScore database")
	}
	var violations int
	if err := db.QueryRowContext(ctx, "SELECT count(*) FROM pragma_foreign_key_check").Scan(&violations); err != nil {
		return err
	}
	if violations != 0 {
		return errors.New("backup contains invalid foreign keys")
	}
	if _, err := db.ExecContext(ctx, "DELETE FROM sessions"); err != nil {
		return err
	}
	if err := migrate(ctx, db); err != nil {
		return err
	}
	if _, err := db.ExecContext(ctx, "DELETE FROM api_tokens"); err != nil {
		return err
	}
	return Backup(ctx, db, destination)
}
