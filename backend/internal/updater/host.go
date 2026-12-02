package updater

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"runtime"
	"syscall"
	"time"

	"homescore/internal/maintenance"
)

type activeImage struct {
	Ref          string
	ID           string
	Version      string
	Commit       string
	DataVolume   string
	BackupSource string
	DataSource   string
}

type transaction struct {
	ID       string
	Phase    string
	Previous activeImage
	Target   Candidate
	Backup   string
	Failure  string
}

type deployment interface {
	current(context.Context) (activeImage, error)
	pull(context.Context, Candidate) error
	space(context.Context, Candidate) error
	pin(activeImage) error
	quiesce(context.Context, activeImage, func() error) error
	stop(context.Context) error
	start(context.Context, string) error
	tool(context.Context, string, ...string) (string, error)
	ready(context.Context, activeImage, Candidate) error
}

type host struct {
	root     string
	deploy   deployment
	lookup   func() *releases
	status   Status
	blocked  string
	backoff  time.Time
	reported error
}

func Run(ctx context.Context, root, project, version string) error {
	if runtime.GOOS != "linux" || runtime.GOARCH != "amd64" || os.Geteuid() != 0 || !projectPattern.MatchString(project) || !filepath.IsAbs(root) {
		return errors.New("updater wymaga Linux amd64, lokalnego Dockera i poprawnej nazwy projektu")
	}
	lock, err := os.OpenFile(filepath.Join(root, "worker.lock"), os.O_CREATE|os.O_RDWR, 0600)
	if err != nil {
		return err
	}
	defer lock.Close()
	if err := syscall.Flock(int(lock.Fd()), syscall.LOCK_EX|syscall.LOCK_NB); err != nil {
		return errors.New("updater już działa")
	}
	h := host{root: root, deploy: docker{root: root, project: project}, lookup: github, status: Status{Auto: true, Protocol: Protocol}}
	if err := read(h.public("status.json"), &h.status); err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	if h.status.Protocol != Protocol {
		return errors.New("nieobsługiwany protokół stanu updatera")
	}
	if err := read(filepath.Join(root, "blocked.json"), &h.blocked); err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	if err := read(filepath.Join(root, "backoff.json"), &h.backoff); err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	// Activation compares this private startup record against the new process.
	// Keep it out of the application-readable status schema.
	if err := write(filepath.Join(root, "worker-start.json"), 0600, false, map[string]any{
		"version": version, "protocol": Protocol, "pid": os.Getpid(),
	}); err != nil {
		return err
	}
	ticker := time.NewTicker(3 * time.Second)
	defer ticker.Stop()
	heartbeat := func() error { return write(h.public("heartbeat.json"), 0644, false, time.Now().UTC()) }
	if err := heartbeat(); err != nil {
		return err
	}
	done := make(chan struct{})
	go func() {
		defer close(done)
		t := time.NewTicker(5 * time.Second)
		defer t.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-t.C:
				if err := heartbeat(); err != nil {
					slog.Error("Nie można zapisać sygnału updatera", "error", err)
				}
			}
		}
	}()
	defer func() { <-done }()
	for ctx.Err() == nil {
		// During binary activation the candidate may prove startup and keep a heartbeat.
		// Only the host operator can commit or abort the pending replacement.
		if _, err := os.Lstat(filepath.Join(root, "host-activation", "pending.json")); !errors.Is(err, os.ErrNotExist) {
			select {
			case <-ctx.Done():
			case <-ticker.C:
			}
			continue
		}
		if err := h.tick(ctx); err != nil && (h.reported == nil || h.reported.Error() != err.Error()) {
			slog.Error("Updater HomeScore", "error", err)
			h.reported = err
		} else if err == nil {
			h.reported = nil
		}
		select {
		case <-ctx.Done():
		case <-ticker.C:
		}
	}
	return nil
}

func (h *host) public(name string) string { return filepath.Join(h.root, "public", name) }
func (h *host) save() error               { return write(h.public("status.json"), 0644, false, h.status) }
func (h *host) stateFile() string         { return filepath.Join(h.root, "transaction.json") }

func (h *host) progress(id, phase, message string) error {
	h.status.Operation = &Operation{ID: id, Phase: phase, Message: message}
	return h.save()
}

func (h *host) tick(ctx context.Context) error {
	var tx transaction
	if err := read(h.stateFile(), &tx); err == nil {
		if h.status.Operation != nil && h.status.Operation.Phase == "recovery-required" {
			return errors.New("wymagane odzyskanie opisane w docs/UPDATES.md")
		}
		return h.recover(ctx, &tx)
	} else if !errors.Is(err, os.ErrNotExist) {
		return err
	}
	if gated(h.root) {
		return errors.New("istnieje blokada bez transakcji; sprawdź stan hosta")
	}
	inbox := filepath.Join(h.root, "inbox", "request.json")
	var req Request
	err := read(inbox, &req)
	manual := err == nil && req.valid()
	if err != nil && !errors.Is(err, os.ErrNotExist) || err == nil && !manual {
		slog.Warn("Odrzucono nieprawidłowe żądanie aktualizacji")
		return remove(inbox)
	}
	if manual && h.status.Operation != nil && h.status.Operation.ID == req.ID && !h.status.busy() {
		return remove(inbox)
	}
	if !manual && h.status.Next != nil && time.Now().Before(*h.status.Next) {
		return nil
	}
	if !manual {
		req = Request{ID: maintenance.NewID(), Action: "check"}
	}
	var runErr error
	if req.Action == "configure" {
		h.status.Auto = *req.Enabled
		runErr = h.progress(req.ID, "succeeded", "Zapisano ustawienie aktualizacji.")
	} else {
		runErr = h.check(ctx, req, manual)
	}
	if manual && runErr == nil {
		return remove(inbox)
	}
	return runErr
}

func (h *host) check(ctx context.Context, req Request, manual bool) error {
	if err := h.progress(req.ID, "checking", ""); err != nil {
		return err
	}
	current, err := h.deploy.current(ctx)
	now := time.Now().UTC()
	next := now.Add(Interval)
	h.status.Available = nil
	h.status.CheckError = ""
	if err == nil {
		h.status.CurrentVersion, h.status.CurrentCommit = current.Version, current.Commit
		if now.Before(h.backoff) {
			err = errors.New("GitHub ograniczył liczbę zapytań; spróbuj po upływie limitu")
			next = h.backoff
		} else {
			g := h.lookup()
			h.status.Available, err = g.latest(ctx, current.Version, "linux/amd64")
			if g.retryAfter > 0 {
				next = now.Add(g.retryAfter)
				h.backoff = next
				if err := write(filepath.Join(h.root, "backoff.json"), 0600, false, next); err != nil {
					return err
				}
			}
		}
	}
	if ctx.Err() != nil {
		return ctx.Err()
	}
	h.status.Checked, h.status.Next = &now, &next
	if err != nil {
		if h.backoff.IsZero() || !now.Before(h.backoff) {
			retry := now.Add(15 * time.Minute)
			h.status.Next = &retry
		}
		h.status.CheckError = err.Error()
		return h.progress(req.ID, "failed", err.Error())
	}
	if req.Action == "install" && (h.status.Available == nil || *h.status.Available != *req.Candidate) {
		return h.progress(req.ID, "failed", "Wydanie się zmieniło. Sprawdź aktualizacje ponownie.")
	}
	if h.status.Available == nil {
		return h.progress(req.ID, "succeeded", "HomeScore jest aktualny.")
	}
	if req.Action == "install" || !manual && h.status.Auto && h.status.Available.Digest != h.blocked {
		return h.install(ctx, req.ID, current, *h.status.Available)
	}
	if h.status.Available.Digest == h.blocked {
		return h.progress(req.ID, "succeeded", "Po nieudanej instalacji to wydanie wymaga ręcznego ponowienia.")
	}
	return h.progress(req.ID, "succeeded", "Sprawdzono dostępność aktualizacji.")
}

func (h *host) checkpoint(tx *transaction, phase string) error {
	tx.Phase = phase
	return write(h.stateFile(), 0600, false, tx)
}

func (h *host) install(ctx context.Context, id string, current activeImage, target Candidate) error {
	if err := h.progress(id, "pulling", ""); err != nil {
		return err
	}
	if err := h.deploy.pull(ctx, target); err != nil {
		return h.progress(id, "failed", err.Error())
	}
	if err := h.deploy.space(ctx, target); err != nil {
		return h.progress(id, "failed", err.Error())
	}
	if err := h.deploy.pin(current); err != nil {
		return h.progress(id, "failed", err.Error())
	}
	tx := transaction{ID: id, Previous: current, Target: target}
	if err := h.deploy.quiesce(ctx, current, func() error {
		if err := h.checkpoint(&tx, "prepared"); err != nil {
			return err
		}
		if err := write(h.public("maintenance"), 0644, false, tx.ID); err != nil {
			return err
		}
		if err := h.progress(tx.ID, "backup", ""); err != nil {
			return err
		}
		if err := h.deploy.stop(ctx); err != nil {
			return fmt.Errorf("nie udało się zatrzymać poprzedniej wersji: %w", err)
		}
		return nil
	}); err != nil {
		return h.abort(ctx, &tx, err)
	}
	if err := h.change(ctx, &tx); err != nil {
		return h.abort(ctx, &tx, err)
	}
	return h.finish(ctx, &tx)
}

func (h *host) abort(ctx context.Context, tx *transaction, cause error) error {
	if ctx.Err() != nil {
		return ctx.Err()
	}
	slog.Error("Aktualizacja nie powiodła się", "operation", tx.ID, "error", cause)
	if err := read(h.stateFile(), tx); errors.Is(err, os.ErrNotExist) {
		return h.progress(tx.ID, "failed", cause.Error())
	} else if err != nil {
		return errors.Join(cause, err)
	}
	if tx.Phase != "committed" {
		tx.Failure = cause.Error()
		if err := h.checkpoint(tx, tx.Phase); err != nil {
			return err
		}
	}
	return h.recover(ctx, tx)
}

func (h *host) change(ctx context.Context, tx *transaction) error {
	_, _ = h.deploy.tool(ctx, tx.Target.ref(), "maintenance", "update-event", "started")
	backup, err := h.deploy.tool(ctx, tx.Previous.Ref, "maintenance", "backup", "pre-update")
	if err != nil {
		return fmt.Errorf("nie udało się utworzyć kopii przed aktualizacją: %w", err)
	}
	if !idPattern.MatchString(backup) {
		return errors.New("nie udało się potwierdzić przypiętej kopii")
	}
	tx.Backup = backup
	if err := h.checkpoint(tx, "backed-up"); err != nil {
		return err
	}
	if err := h.progress(tx.ID, "installing", ""); err != nil {
		return err
	}
	if err := h.deploy.start(ctx, tx.Target.ref()); err != nil {
		return fmt.Errorf("nie udało się uruchomić nowej wersji: %w", err)
	}
	if err := h.progress(tx.ID, "healthcheck", ""); err != nil {
		return err
	}
	if err := h.deploy.ready(ctx, tx.Previous, tx.Target); err != nil {
		return err
	}
	return h.checkpoint(tx, "committed")
}

func (h *host) recover(ctx context.Context, tx *transaction) error {
	if tx.Phase == "committed" {
		return h.finish(ctx, tx)
	}
	if tx.Phase != "prepared" && tx.Phase != "backed-up" && tx.Phase != "reverted" {
		return errors.New("nieznany etap transakcji")
	}
	if err := h.progress(tx.ID, "rollback", ""); err != nil {
		return err
	}
	if tx.Phase != "reverted" {
		if err := h.deploy.stop(ctx); err != nil {
			return h.rollbackError(ctx, tx, err)
		}
		if tx.Phase == "backed-up" {
			if _, err := h.deploy.tool(ctx, tx.Target.ref(), "maintenance", "rollback", tx.Backup); err != nil {
				return h.rollbackError(ctx, tx, err)
			}
		}
		if err := h.checkpoint(tx, "reverted"); err != nil {
			return err
		}
	}
	if err := h.deploy.start(ctx, tx.Previous.Ref); err != nil {
		return h.rollbackError(ctx, tx, err)
	}
	if err := h.deploy.ready(ctx, tx.Previous, Candidate{}); err != nil {
		return h.rollbackError(ctx, tx, err)
	}
	return h.finish(ctx, tx)
}

func (h *host) rollbackError(ctx context.Context, tx *transaction, err error) error {
	if ctx.Err() != nil {
		return ctx.Err()
	}
	if stopErr := h.deploy.stop(ctx); stopErr != nil {
		err = errors.Join(err, stopErr)
	}
	message := "Odzyskiwanie nie powiodło się. Administrator hosta powinien sprawdzić dziennik homescore-updater i procedurę w docs/UPDATES.md."
	return errors.Join(fmt.Errorf("odzyskiwanie %s: %w", tx.ID, err), h.progress(tx.ID, "recovery-required", message))
}

func (h *host) finish(ctx context.Context, tx *transaction) error {
	phase, event, message := "succeeded", "succeeded", "Zainstalowano "+tx.Target.Version+"."
	if tx.Phase == "reverted" {
		h.blocked = tx.Target.Digest
		if err := write(filepath.Join(h.root, "blocked.json"), 0600, false, h.blocked); err != nil {
			return err
		}
		phase, event, message = "rolled-back", "rolled-back", "Aktualizacja nie powiodła się. Przywrócono poprzednią wersję."
		if tx.Failure != "" {
			message += " " + tx.Failure
		}
		h.status.CurrentVersion, h.status.CurrentCommit = tx.Previous.Version, tx.Previous.Commit
	} else {
		h.status.CurrentVersion, h.status.CurrentCommit = tx.Target.Version, tx.Target.Commit
		h.status.Available = nil
	}
	if tx.Backup != "" {
		if _, err := h.deploy.tool(ctx, tx.Target.ref(), "maintenance", "unpin", tx.Backup); err != nil {
			slog.Warn("Kopia aktualizacji pozostała przypięta", "backup", tx.Backup)
		}
	}
	if phase == "rolled-back" {
		_, _ = h.deploy.tool(ctx, tx.Target.ref(), "maintenance", "update-event", "failed")
	}
	if _, err := h.deploy.tool(ctx, tx.Target.ref(), "maintenance", "update-event", event); err != nil {
		slog.Warn("Nie zapisano zdarzenia w diagnostyce", "operation", tx.ID)
	}
	if ctx.Err() != nil {
		return ctx.Err()
	}
	if err := remove(h.public("maintenance")); err != nil {
		return err
	}
	if err := h.progress(tx.ID, phase, message); err != nil {
		return err
	}
	return remove(h.stateFile())
}

func (c Candidate) ref() string { return Image + "@" + c.Digest }

func validLocalVersion(version string) bool {
	return versionPattern.MatchString(version) || version == "0.2.0-dev" || version == "0.2.0"
}
