package maintenance

import (
	"archive/zip"
	"bytes"
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
	"time"
	_ "time/tzdata"

	"homescore/internal/database"
)

func testService(t *testing.T) *Service {
	t.Helper()
	root := t.TempDir()
	data := filepath.Join(root, "data")
	if err := os.Mkdir(data, 0700); err != nil {
		t.Fatal(err)
	}
	s := &Service{Database: filepath.Join(data, snapshot), Directory: filepath.Join(root, "backups"), Location: time.UTC, Version: "0.2.0-dev"}
	db, err := database.Open(t.Context(), s.Database)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	s.DB = db
	return s
}

func TestRetentionAndFailures(t *testing.T) {
	s := testService(t)
	ctx := t.Context()
	config := Config{false, "03:00", 1, 1, 1, 1, 1}
	if err := s.Configure(config); err != nil {
		t.Fatal(err)
	}
	if _, err := s.DB.Exec("CREATE TABLE payload (data BLOB); INSERT INTO payload VALUES (zeroblob(600000))"); err != nil {
		t.Fatal(err)
	}
	pinned, err := s.Create(ctx, PreUpdate, false)
	if err != nil || !pinned.Pinned {
		t.Fatalf("pinned backup: %v", err)
	}
	if _, err := s.Create(ctx, Manual, false); !errors.Is(err, ErrBudget) {
		t.Fatalf("budget result: %v", err)
	}
	if err := s.Unpin(pinned.ID); err != nil {
		t.Fatal(err)
	}
	foreign := filepath.Join(s.Directory, "my-backup.sqlite")
	if err := os.WriteFile(foreign, []byte("unmanaged"), 0600); err != nil {
		t.Fatal(err)
	}
	latest, err := s.Create(ctx, Manual, false)
	if err != nil {
		t.Fatal(err)
	}
	status, err := s.Status()
	if err != nil || len(status.Backups) != 1 || status.Backups[0].ID != latest.ID {
		t.Fatalf("unexpected retained backups: %+v, %v", status.Backups, err)
	}
	config.BudgetMiB = 16
	if err := s.Configure(config); err != nil {
		t.Fatal(err)
	}
	newest, err := s.Create(ctx, Manual, false)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(s.Directory, latest.ID)); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("manual limit: %v", err)
	}
	if _, err := os.Stat(foreign); err != nil {
		t.Fatal(err)
	}
	free, err := freeSpace(s.Directory)
	if err != nil {
		t.Fatal(err)
	}
	if free/mib < 1<<20 {
		config.ReserveMiB = int(free/mib) + 1
		if err := s.Configure(config); err != nil {
			t.Fatal(err)
		}
		if _, err := s.Create(ctx, Manual, false); !errors.Is(err, ErrSpace) {
			t.Fatalf("space result: %v", err)
		}
	}
	config.ReserveMiB = 1
	if err := s.Configure(config); err != nil {
		t.Fatal(err)
	}
	stage, err := os.MkdirTemp(s.Directory, ".homescore-stage-")
	if err != nil {
		t.Fatal(err)
	}
	cancelled, cancel := context.WithCancel(ctx)
	cancel()
	if _, err := s.Create(cancelled, Manual, false); !errors.Is(err, context.Canceled) {
		t.Fatalf("cancel result: %v", err)
	}
	if _, err := os.Stat(stage); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("orphaned stage: %v", err)
	}
	if err := s.WithLock(false, func() error {
		_, err := s.Create(ctx, Manual, false)
		return err
	}); !errors.Is(err, ErrBusy) {
		t.Fatalf("concurrent result: %v", err)
	}
	status, err = s.Status()
	if err != nil || len(status.Backups) != 1 || status.Backups[0].ID != newest.ID || status.Last.Outcome != "error" {
		t.Fatalf("failed backup changed retained data: %+v, %v", status, err)
	}
	if err := os.Chmod(s.Directory, 0500); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Create(ctx, Manual, false); err == nil {
		t.Fatal("accepted a read-only backup directory")
	}
	if err := os.Chmod(s.Directory, 0700); err != nil {
		t.Fatal(err)
	}
	// A non-directory mount is deterministic even when the tests run as root.
	s.Directory = foreign
	if _, err := s.Create(ctx, Manual, false); err == nil {
		t.Fatal("accepted unusable backup directory")
	}
}

func TestSchedulePeriods(t *testing.T) {
	location, err := time.LoadLocation("Europe/Warsaw")
	if err != nil {
		t.Fatal(err)
	}
	for _, test := range []struct{ now, clock, due, next string }{
		{"2026-03-29T04:00:00+02:00", "02:30", "2026-03-29T01:00:00Z", "2026-03-30T00:30:00Z"},
		{"2026-10-25T02:10:00+01:00", "02:30", "2026-10-25T00:30:00Z", "2026-10-26T01:30:00Z"},
		{"2026-12-01T01:00:00+01:00", "03:00", "2026-11-30T02:00:00Z", "2026-12-01T02:00:00Z"},
	} {
		now, err := time.Parse(time.RFC3339, test.now)
		if err != nil {
			t.Fatal(err)
		}
		due, next := schedule(now.In(location), test.clock)
		if due.Format(time.RFC3339) != test.due || next.Format(time.RFC3339) != test.next {
			t.Fatalf("%s: due %s next %s", test.now, due, next)
		}
		if newPeriod(due.Add(5*time.Minute), due, location) {
			t.Fatal("same day became a new period after changing the hour")
		}
	}
}

func TestArchiveRejectsInvalidInput(t *testing.T) {
	s := testService(t)
	backup, err := s.Create(t.Context(), Manual, false)
	if err != nil {
		t.Fatal(err)
	}
	source := filepath.Join(s.Directory, backup.ID, snapshot)
	contents, err := os.ReadFile(source)
	if err != nil {
		t.Fatal(err)
	}
	meta, err := os.ReadFile(filepath.Join(s.Directory, backup.ID, manifest))
	if err != nil {
		t.Fatal(err)
	}
	for _, invalid := range []string{"checksum", "schema", "traversal", "symlink", "duplicate", "oversize", "truncated"} {
		t.Run(invalid, func(t *testing.T) {
			var buf bytes.Buffer
			archive := zip.NewWriter(&buf)
			data := bytes.Clone(contents)
			manifestData := meta
			if invalid == "checksum" {
				data[len(data)-1] ^= 1
			}
			if invalid == "schema" {
				manifestData = bytes.ReplaceAll(meta, []byte(backup.Schema), []byte("999_future.sql"))
			}
			add := func(name string, data []byte, mode os.FileMode) {
				t.Helper()
				header := &zip.FileHeader{Name: name, Method: zip.Deflate}
				header.SetMode(mode)
				entry, err := archive.CreateHeader(header)
				if err != nil {
					t.Fatal(err)
				}
				if _, err := entry.Write(data); err != nil {
					t.Fatal(err)
				}
			}
			add(snapshot, data, 0600)
			add(manifest, manifestData, 0600)
			switch invalid {
			case "traversal":
				add("../"+restoreInstructions, nil, 0600)
			case "symlink":
				add(restoreInstructions, []byte(source), os.ModeSymlink|0600)
			case "oversize":
				add(restoreInstructions, make([]byte, 17<<10), 0600)
			default:
				add(restoreInstructions, nil, 0600)
			}
			if invalid == "duplicate" {
				add(manifest, meta, 0600)
			}
			if err := archive.Close(); err != nil {
				t.Fatal(err)
			}
			if invalid == "truncated" {
				buf.Truncate(buf.Len() - 10)
			}
			root := t.TempDir()
			path := filepath.Join(root, "backup.zip")
			if err := os.WriteFile(path, buf.Bytes(), 0600); err != nil {
				t.Fatal(err)
			}
			restored := &Service{Database: filepath.Join(root, "restored", snapshot)}
			if err := restored.Restore(t.Context(), path); err == nil {
				t.Fatal("accepted invalid archive")
			}
			if _, err := os.Stat(restored.Database); !errors.Is(err, os.ErrNotExist) {
				t.Fatalf("published invalid database: %v", err)
			}
		})
	}
}

type heldWriter struct {
	*httptest.ResponseRecorder
	started chan struct{}
	ctx     context.Context
}

func (w heldWriter) Write([]byte) (int, error) {
	close(w.started)
	<-w.ctx.Done()
	return 0, w.ctx.Err()
}

func TestInterruptedZIPReleasesLocks(t *testing.T) {
	s := testService(t)
	backup, err := s.Create(t.Context(), Manual, false)
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	started, finished := make(chan struct{}), make(chan any, 1)
	req := httptest.NewRequestWithContext(ctx, http.MethodGet, "/", nil)
	req.SetPathValue("id", backup.ID)
	go func() {
		defer func() { finished <- recover() }()
		_, err := s.download(heldWriter{httptest.NewRecorder(), started, ctx}, req)
		if err != nil {
			panic(err)
		}
	}()
	select {
	case <-started:
	case failure := <-finished:
		t.Fatalf("download stopped early: %v", failure)
	case <-time.After(5 * time.Second):
		t.Fatal("download did not start")
	}
	if _, err := s.Create(t.Context(), Manual, false); !errors.Is(err, ErrBusy) {
		t.Fatalf("backup while streaming: %v", err)
	}
	if _, err := s.download(httptest.NewRecorder(), req); err == nil {
		t.Fatal("accepted a second transfer")
	}
	cancel()
	select {
	case failure := <-finished:
		if failure != http.ErrAbortHandler {
			t.Fatalf("unexpected download result: %v", failure)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("download did not stop")
	}
	if _, err := s.Create(t.Context(), Manual, false); err != nil {
		t.Fatal(err)
	}
	entries, err := os.ReadDir(s.Directory)
	if err != nil {
		t.Fatal(err)
	}
	for _, entry := range entries {
		if filepath.Ext(entry.Name()) == ".zip" || stagePattern.MatchString(entry.Name()) {
			t.Fatalf("interrupted transfer left a file: %s", entry.Name())
		}
	}
}

func TestDiagnosticsRetention(t *testing.T) {
	s := testService(t)
	old := Event{Time: time.Now().Add(-journalAge - time.Hour), Message: "expired"}
	for i := 0; i <= journalCount; i++ {
		event := Event{Time: time.Now().UTC(), ID: NewID(), Level: "error", Module: "backup", Message: "redacted"}
		if i == 0 {
			event = old
		}
		if _, err := s.journal(&event); err != nil {
			t.Fatal(err)
		}
	}
	events, err := s.journal(nil)
	if err != nil || len(events) != journalCount || events[0].Message == old.Message {
		t.Fatalf("retention: %d events, %v", len(events), err)
	}
}

func TestScheduledBackupIncludesOnlyCommittedWrites(t *testing.T) {
	s := testService(t)
	ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
	defer cancel()
	if _, err := s.DB.Exec("CREATE TABLE payload (name TEXT); INSERT INTO payload VALUES ('committed')"); err != nil {
		t.Fatal(err)
	}
	if err := s.Configure(Config{true, "00:00", 14, 5, 3, 1024, 1}); err != nil {
		t.Fatal(err)
	}
	writer, err := database.BackupSource(s.Database)
	if err != nil {
		t.Fatal(err)
	}
	defer writer.Close()
	tx, err := writer.BeginTx(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback()
	if _, err := tx.ExecContext(ctx, "INSERT INTO payload VALUES ('pending')"); err != nil {
		t.Fatal(err)
	}
	schedulerDone := make(chan struct{})
	go func() {
		defer close(schedulerDone)
		s.RunScheduleWhile(ctx, func() bool { return true })
	}()
	defer func() { cancel(); <-schedulerDone }()
	ticker := time.NewTicker(10 * time.Millisecond)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			t.Fatal("scheduled backup did not finish during a pending write")
		case <-ticker.C:
		}
		status, err := s.Status()
		if errors.Is(err, ErrBusy) {
			continue
		}
		if err != nil {
			t.Fatal(err)
		}
		if len(status.Backups) == 0 {
			continue
		}
		backup := status.Backups[0]
		if backup.Kind != Daily || status.Last == nil || status.Last.Outcome != "ok" {
			t.Fatalf("unexpected scheduled backup status: %+v", status)
		}
		if err := tx.Commit(); err != nil {
			t.Fatal(err)
		}
		target := filepath.Join(t.TempDir(), snapshot)
		if err := database.Restore(ctx, target, filepath.Join(s.Directory, backup.ID, snapshot)); err != nil {
			t.Fatal(err)
		}
		restored, err := database.BackupSource(target)
		if err != nil {
			t.Fatal(err)
		}
		defer restored.Close()
		var count int
		if err := restored.QueryRowContext(ctx, "SELECT count(*) FROM payload").Scan(&count); err != nil || count != 1 {
			t.Fatalf("snapshot did not isolate the pending write: count=%d, %v", count, err)
		}
		return
	}
}

func TestPinnedRollbackPreservesSessionsAndRestoresOriginalSchema(t *testing.T) {
	s := testService(t)
	db := s.DB
	ctx := t.Context()
	_, err := db.Exec(`INSERT INTO households(id,name) VALUES ('home','Before update');
		INSERT INTO users (id,household,role,email,name,password_hash) VALUES ('fixture','home','owner','fixture@example.test','Admin',x'00');
		INSERT INTO sessions (token_hash,user_id,expires) VALUES (x'00','fixture',4102444800)`)
	if err != nil {
		t.Fatal(err)
	}
	backup, err := s.Create(ctx, PreUpdate, false)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(`UPDATE households SET name='After migration'; CREATE TABLE failed_migration (id INTEGER)`); err != nil {
		t.Fatal(err)
	}
	if err := db.Close(); err != nil {
		t.Fatal(err)
	}
	for range 2 {
		if err := s.Rollback(ctx, backup.ID); err != nil {
			t.Fatal(err)
		}
	}
	restored, err := database.BackupSource(s.Database)
	if err != nil {
		t.Fatal(err)
	}
	defer restored.Close()
	var name string
	if err := restored.QueryRow("SELECT name FROM households WHERE id='home'").Scan(&name); err != nil || name != "Before update" {
		t.Fatal(name, err)
	}
	var sessions int
	if err := restored.QueryRow("SELECT count(*) FROM sessions WHERE user_id='fixture'").Scan(&sessions); err != nil || sessions != 1 {
		t.Fatal(sessions, err)
	}
	var tables int
	if err := restored.QueryRow("SELECT count(*) FROM sqlite_master WHERE name='failed_migration'").Scan(&tables); err != nil || tables != 0 {
		t.Fatal(tables, err)
	}
	if _, err := os.Stat(filepath.Join(filepath.Dir(s.Database), ".homescore-failed-"+backup.ID, "failed.sqlite")); err != nil {
		t.Fatal(err)
	}
}
