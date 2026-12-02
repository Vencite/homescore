package maintenance

import (
	"context"
	"errors"
	"os"
	"path/filepath"

	"homescore/internal/database"
)

// Rollback replaces a stopped installation's database with its pinned pre-update
// snapshot, preserving the old schema and credentials. CLI only.
func (s *Service) Rollback(ctx context.Context, id string) error {
	if !idPattern.MatchString(id) {
		return ErrNotFound
	}
	return s.WithLock(true, func() error {
		backups, err := s.catalog()
		if err != nil {
			return err
		}
		for _, backup := range backups {
			if backup.ID == id && backup.Kind == PreUpdate && backup.Pinned {
				return s.replaceSnapshot(ctx, backup)
			}
		}
		return ErrNotFound
	})
}

func (s *Service) replaceSnapshot(ctx context.Context, backup Backup) error {
	source, err := s.verifiedFile(ctx, backup)
	if err != nil {
		return err
	}
	defer source.Close()
	dir := filepath.Dir(s.Database)
	failed := filepath.Join(dir, ".homescore-failed-"+backup.ID)
	if err := privateDirectory(failed); err != nil {
		return err
	}
	// The stage is reused after interruption and is never the active database.
	stage := filepath.Join(failed, "rollback.sqlite")
	if err := os.Remove(stage); err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	if err := limitedCopy(stage, contextReader{ctx, source}, backup.Bytes, backup.SHA256); err != nil {
		return err
	}
	if schema, err := database.SnapshotSchema(ctx, stage); err != nil || schema != backup.Schema {
		return errors.New("niezgodny schemat przypiętej kopii")
	}
	if err := database.ClearSnapshotResets(ctx, stage); err != nil {
		return err
	}
	file, err := os.Open(stage)
	if err != nil {
		return err
	}
	if err := errors.Join(file.Sync(), file.Close()); err != nil {
		return err
	}
	for _, suffix := range []string{"-wal", "-shm", ""} {
		from := s.Database + suffix
		to := filepath.Join(failed, "failed.sqlite"+suffix)
		// If a restart occurs after publication, keep the first failed file.
		if err := os.Link(from, to); err != nil && !errors.Is(err, os.ErrNotExist) && !errors.Is(err, os.ErrExist) {
			return err
		}
		if err := syncDirectory(failed); err != nil {
			return err
		}
		if suffix != "" {
			if err := os.Remove(from); err != nil && !errors.Is(err, os.ErrNotExist) {
				return err
			}
		}
	}
	if err := os.Rename(stage, s.Database); err != nil {
		return err
	}
	return errors.Join(syncDirectory(dir), syncDirectory(failed))
}

// DeploymentSpace conservatively reserves two database sizes and the configured margin
// on each filesystem. The backup writer rechecks free space against the live SQLite size.
func (s *Service) DeploymentSpace() error {
	status, err := s.config()
	if err != nil {
		return err
	}
	info, err := os.Stat(s.Database)
	if err != nil {
		return err
	}
	bytes := info.Size()
	wal, err := os.Stat(s.Database + "-wal")
	if err == nil {
		bytes += wal.Size()
	} else if !errors.Is(err, os.ErrNotExist) {
		return err
	}
	for _, path := range []string{s.Directory, filepath.Dir(s.Database)} {
		free, err := freeSpace(path)
		if err != nil {
			return err
		}
		if free < uint64(3*bytes)+uint64(status.ReserveMiB)*mib {
			return ErrSpace
		}
	}
	return nil
}
