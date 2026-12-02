package maintenance

import (
	"context"
	"database/sql"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"time"

	"homescore/internal/database"
)

type Kind string

const (
	Daily          Kind = "daily"
	Manual         Kind = "manual"
	PreUpdate      Kind = "pre-update"
	snapshot            = "homescore.sqlite"
	manifest            = "manifest.json"
	maxSnapshot         = 4 << 30
	backupOverhead      = 4 << 10
)

var (
	ErrBudget         = errors.New("limit kopii nie pozwala zachować chronionych kopii")
	ErrSpace          = errors.New("za mało wolnego miejsca na kopię")
	ErrInvalid        = errors.New("nieprawidłowe ustawienia kopii")
	ErrNotFound       = errors.New("nie znaleziono zweryfikowanej kopii")
	idPattern         = regexp.MustCompile(`^[a-f0-9]{24}$`)
	stagePattern      = regexp.MustCompile(`^\.homescore-(stage|json)-[0-9]+$`)
	appVersionPattern = regexp.MustCompile(`^v?[0-9]+\.[0-9]+\.[0-9]+([-+][A-Za-z0-9.+-]+)?$`)
	schemaPattern     = regexp.MustCompile(`^[0-9]{3}_[a-z0-9_]+\.sql$`)
)

type Service struct {
	DB        *sql.DB
	Database  string
	Directory string
	Location  *time.Location
	Version   string
}

type Manifest struct {
	Format       int       `json:"format"`
	ID           string    `json:"id"`
	Created      time.Time `json:"created"`
	Kind         Kind      `json:"kind"`
	AppVersion   string    `json:"appVersion"`
	Schema       string    `json:"schema"`
	Bytes        int64     `json:"bytes"`
	SHA256       string    `json:"sha256"`
	Verification string    `json:"verification"`
}

func (m Manifest) valid() bool {
	digest, err := hex.DecodeString(m.SHA256)
	return m.Format == 1 && idPattern.MatchString(m.ID) && !m.Created.IsZero() &&
		(m.Kind == Daily || m.Kind == Manual || m.Kind == PreUpdate) &&
		len(m.AppVersion) <= 128 && appVersionPattern.MatchString(m.AppVersion) &&
		schemaPattern.MatchString(m.Schema) && m.Bytes > 0 && m.Bytes <= maxSnapshot &&
		err == nil && len(digest) == 32 && m.Verification == "ok"
}

type Backup struct {
	Manifest
	Pinned bool      `json:"pinned"`
	Slot   time.Time `json:"-"`
}

type Config struct {
	Enabled    bool   `json:"enabled"`
	Time       string `json:"time"`
	Daily      int    `json:"daily"`
	Manual     int    `json:"manual"`
	PreUpdate  int    `json:"preUpdate"`
	BudgetMiB  int    `json:"budgetMiB"`
	ReserveMiB int    `json:"reserveMiB"`
}

func (c Config) valid() bool {
	clock, err := time.Parse("15:04", c.Time)
	if err != nil || clock.Format("15:04") != c.Time {
		return false
	}
	for _, keep := range []int{c.Daily, c.Manual, c.PreUpdate} {
		if keep < 1 || keep > 365 {
			return false
		}
	}
	return c.BudgetMiB >= 1 && c.BudgetMiB <= 1<<20 && c.ReserveMiB >= 1 && c.ReserveMiB <= 1<<20
}

type Attempt struct {
	Time    time.Time `json:"time"`
	Kind    Kind      `json:"kind"`
	Outcome string    `json:"outcome"`
	Message string    `json:"message"`
}

type Progress struct {
	Last       *Attempt  `json:"last"`
	LastDaily  time.Time `json:"lastDaily"`
	LastBackup time.Time `json:"lastBackup"`
}

func (s *Service) config() (Config, error) {
	var config Config
	err := readJSON(filepath.Join(s.Directory, "settings.json"), &config)
	if errors.Is(err, os.ErrNotExist) {
		return Config{true, "03:00", 14, 5, 3, 1024, 64}, nil
	}
	if err == nil && !config.valid() {
		err = ErrInvalid
	}
	return config, err
}

func (s *Service) progress() (Progress, error) {
	var progress Progress
	err := readJSON(filepath.Join(s.Directory, "progress.json"), &progress)
	if errors.Is(err, os.ErrNotExist) {
		err = nil
	}
	return progress, err
}

func (s *Service) catalog() ([]Backup, error) {
	entries, err := os.ReadDir(s.Directory)
	if err != nil {
		return nil, err
	}
	backups := []Backup{}
	for _, entry := range entries {
		if !entry.IsDir() || !idPattern.MatchString(entry.Name()) {
			continue
		}
		path := filepath.Join(s.Directory, entry.Name())
		var backup Backup
		if err := readJSON(filepath.Join(path, manifest), &backup.Manifest); err != nil {
			if errors.Is(err, os.ErrNotExist) {
				continue
			}
			return nil, err
		}
		if !backup.valid() || backup.ID != entry.Name() {
			return nil, errors.New("invalid managed backup manifest")
		}
		if err := readJSON(filepath.Join(path, "slot.json"), &backup.Slot); err != nil && !errors.Is(err, os.ErrNotExist) {
			return nil, err
		}
		_, err := os.Lstat(filepath.Join(path, "pinned"))
		if err != nil && !errors.Is(err, os.ErrNotExist) {
			return nil, err
		}
		backup.Pinned = err == nil
		backups = append(backups, backup)
	}
	slices.SortFunc(backups, func(a, b Backup) int {
		if order := a.Created.Compare(b.Created); order != 0 {
			return order
		}
		return strings.Compare(a.ID, b.ID)
	})
	return backups, nil
}

// plan returns the oldest removable backups, preserving the newest and every pin.
func plan(config Config, backups []Backup) ([]Backup, error) {
	limits := map[Kind]int{Daily: config.Daily, Manual: config.Manual, PreUpdate: config.PreUpdate}
	counts := map[Kind]int{}
	var total int64
	for _, backup := range backups {
		counts[backup.Kind]++
		total += backup.Bytes + backupOverhead
	}
	budget := int64(config.BudgetMiB) * mib
	removed := map[string]bool{}
	for _, backup := range backups[:max(0, len(backups)-1)] {
		if !backup.Pinned && counts[backup.Kind] > limits[backup.Kind] {
			counts[backup.Kind]--
			total -= backup.Bytes + backupOverhead
			removed[backup.ID] = true
		}
	}
	for _, backup := range backups[:max(0, len(backups)-1)] {
		if total <= budget {
			break
		}
		if !backup.Pinned && !removed[backup.ID] {
			total -= backup.Bytes + backupOverhead
			removed[backup.ID] = true
		}
	}
	if total > budget {
		return nil, ErrBudget
	}
	var deletions []Backup
	for _, backup := range backups {
		if removed[backup.ID] {
			deletions = append(deletions, backup)
		}
	}
	return deletions, nil
}

func (s *Service) prune(ctx context.Context, backups, deletions []Backup) error {
	if len(deletions) == 0 {
		return nil
	}
	newest := backups[len(backups)-1]
	file, err := s.verifiedFile(ctx, newest)
	if err != nil {
		return err
	}
	file.Close()
	for _, backup := range deletions {
		directory := filepath.Join(s.Directory, backup.ID)
		entries, err := os.ReadDir(directory)
		if err != nil {
			return err
		}
		for _, entry := range entries {
			switch entry.Name() {
			case snapshot, manifest, "slot.json", "pinned":
				if entry.Type().IsRegular() {
					continue
				}
			}
			return errors.New("unmanaged file in a backup directory")
		}
		// Moving out of the catalog first makes interrupted deletion recoverable.
		staging, err := os.MkdirTemp(s.Directory, ".homescore-stage-")
		if err != nil {
			return err
		}
		if err := os.Rename(directory, filepath.Join(staging, "removed")); err != nil {
			os.Remove(staging)
			return err
		}
		if err := os.RemoveAll(staging); err != nil {
			return err
		}
	}
	return syncDirectory(s.Directory)
}

func (s *Service) verifiedFile(ctx context.Context, backup Backup) (*os.File, error) {
	file, err := openRegular(filepath.Join(s.Directory, backup.ID, snapshot))
	if err != nil {
		return nil, err
	}
	info, err := file.Stat()
	if err == nil && info.Size() == backup.Bytes {
		digest, hashErr := checksum(contextReader{ctx, file})
		if hashErr == nil && digest == backup.SHA256 {
			if _, err := file.Seek(0, io.SeekStart); err == nil {
				return file, nil
			}
		}
	}
	file.Close()
	return nil, errors.New("backup checksum or size does not match")
}

func (s *Service) cleanStages() error {
	entries, err := os.ReadDir(s.Directory)
	if err != nil {
		return err
	}
	for _, entry := range entries {
		if stagePattern.MatchString(entry.Name()) && (entry.IsDir() || entry.Type().IsRegular()) {
			if err := os.RemoveAll(filepath.Join(s.Directory, entry.Name())); err != nil {
				return err
			}
		}
	}
	return nil
}

func Message(err error) string {
	for _, known := range []error{ErrBusy, ErrBudget, ErrSpace, ErrInvalid, ErrNotFound} {
		if errors.Is(err, known) {
			return known.Error()
		}
	}
	return "Sprawdź dostęp i stan dysku kopii zapasowych."
}

func (s *Service) Create(ctx context.Context, kind Kind, inherited bool) (Backup, error) {
	var backup Backup
	err := s.WithLock(inherited, func() error {
		var err error
		backup, err = s.create(ctx, kind, time.Time{})
		return err
	})
	return backup, err
}

func (s *Service) create(ctx context.Context, kind Kind, slot time.Time) (Backup, error) {
	id := NewID()
	if err := s.prepare(); err != nil {
		s.Record("error", "backup", id, Message(err))
		return Backup{}, err
	}
	progress, err := s.progress()
	if err != nil {
		s.Record("error", "backup", id, Message(err))
		return Backup{}, err
	}
	backups, err := s.catalog()
	if err != nil {
		s.Record("error", "backup", id, Message(err))
		return Backup{}, err
	}
	initial := progress
	progress = recorded(progress, backups)
	if progress != initial {
		if err := s.writeProgress(progress); err != nil {
			s.Record("error", "backup", id, "Nie udało się odzyskać ostatniego stanu kopii.")
			return Backup{}, err
		}
	}
	backup, snapshotErr := s.save(ctx, id, kind, slot, backups)
	attempt := Attempt{time.Now().UTC(), kind, "ok", "Utworzono i zweryfikowano kopię."}
	if !backup.Created.IsZero() {
		progress.LastBackup = backup.Created
		if kind == Daily {
			progress.LastDaily = slot
		}
	}
	if snapshotErr != nil {
		attempt.Outcome, attempt.Message = "error", Message(snapshotErr)
	}
	progress.Last = &attempt
	progressErr := s.writeProgress(progress)
	if progressErr != nil {
		s.Record("error", "backup", id, "Nie udało się zapisać wyniku operacji.")
	}
	level := "info"
	if snapshotErr != nil {
		level = "error"
	}
	s.Record(level, "backup", id, attempt.Message)
	return backup, errors.Join(snapshotErr, progressErr)
}

func (s *Service) writeProgress(progress Progress) error {
	return writeJSON(filepath.Join(s.Directory, "progress.json"), progress)
}

func (s *Service) save(ctx context.Context, id string, kind Kind, slot time.Time, backups []Backup) (Backup, error) {
	var backup Backup
	config, err := s.config()
	if err != nil {
		return backup, err
	}
	if _, err := plan(config, backups); err != nil {
		return backup, err
	}
	if err := s.cleanStages(); err != nil {
		return backup, err
	}
	var dbPages, pageSize int64
	db := s.DB
	if db == nil {
		// Never migrate the live source as a side effect of a CLI backup.
		db, err = database.BackupSource(s.Database)
		if err != nil {
			return backup, err
		}
		defer db.Close()
	}
	if err := db.QueryRowContext(ctx, "PRAGMA page_count").Scan(&dbPages); err != nil {
		return backup, err
	}
	if err := db.QueryRowContext(ctx, "PRAGMA page_size").Scan(&pageSize); err != nil {
		return backup, err
	}
	free, err := freeSpace(s.Directory)
	if err != nil {
		return backup, err
	}
	estimated := uint64(dbPages*pageSize) + mib
	if free < estimated+uint64(config.ReserveMiB)*mib {
		return backup, ErrSpace
	}
	staging, err := os.MkdirTemp(s.Directory, ".homescore-stage-")
	if err != nil {
		return backup, err
	}
	defer os.RemoveAll(staging)
	path := filepath.Join(staging, snapshot)
	schema, err := database.VerifiedBackup(ctx, db, path)
	if err != nil {
		return backup, err
	}
	file, err := openRegular(path)
	if err != nil {
		return backup, err
	}
	digest, hashErr := checksum(contextReader{ctx, file})
	info, statErr := file.Stat()
	if err := errors.Join(hashErr, statErr, file.Close()); err != nil {
		return backup, err
	}
	free, err = freeSpace(s.Directory)
	if err != nil {
		return backup, err
	}
	if free < uint64(config.ReserveMiB)*mib {
		return backup, ErrSpace
	}
	candidate := Backup{Manifest: Manifest{
		Format: 1, ID: id, Created: time.Now().UTC(), Kind: kind, AppVersion: s.Version,
		Schema: schema, Bytes: info.Size(), SHA256: digest, Verification: "ok",
	}, Pinned: kind == PreUpdate, Slot: slot}
	if !candidate.valid() {
		return backup, fmt.Errorf("invalid snapshot metadata or snapshot exceeds maximum size")
	}
	backups = append(backups, candidate)
	deletions, err := plan(config, backups)
	if err != nil {
		return backup, err
	}
	if err := writeJSON(filepath.Join(staging, manifest), candidate.Manifest); err != nil {
		return backup, err
	}
	if !slot.IsZero() {
		if err := writeJSON(filepath.Join(staging, "slot.json"), slot); err != nil {
			return backup, err
		}
	}
	if candidate.Pinned {
		if err := writeJSON(filepath.Join(staging, "pinned"), true); err != nil {
			return backup, err
		}
	}
	if err := os.Rename(staging, filepath.Join(s.Directory, id)); err != nil {
		return backup, err
	}
	if err := syncDirectory(s.Directory); err != nil {
		return candidate, err
	}
	return candidate, s.prune(ctx, backups, deletions)
}

func (s *Service) Unpin(id string) error {
	if !idPattern.MatchString(id) {
		return ErrNotFound
	}
	return s.WithLock(true, func() error {
		if err := s.prepare(); err != nil {
			return err
		}
		backups, err := s.catalog()
		if err != nil {
			return err
		}
		for _, backup := range backups {
			if backup.ID == id && backup.Kind == PreUpdate {
				path := filepath.Join(s.Directory, id)
				if err := os.Remove(filepath.Join(path, "pinned")); err != nil && !errors.Is(err, os.ErrNotExist) {
					return err
				}
				return syncDirectory(path)
			}
		}
		return ErrNotFound
	})
}
