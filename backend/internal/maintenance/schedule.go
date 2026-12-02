package maintenance

import (
	"context"
	"errors"
	"path/filepath"
	"time"
)

type Status struct {
	Config      Config     `json:"config"`
	Backups     []Backup   `json:"backups"`
	Last        *Attempt   `json:"last"`
	LastSuccess *time.Time `json:"lastSuccess"`
	Next        *time.Time `json:"next"`
	Problem     string     `json:"problem,omitempty"`
	Bytes       int64      `json:"bytes"`
	Timezone    string     `json:"timezone"`
}

// schedule resolves missing wall times to the first later minute, and repeated
// times to their first occurrence. Dates are advanced in the instance timezone.
func schedule(now time.Time, clock string) (due, next time.Time) {
	day := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location())
	at := func(day time.Time) time.Time {
		end := day.AddDate(0, 0, 1)
		for minute := day; minute.Before(end); minute = minute.Add(time.Minute) {
			if minute.Format("15:04") >= clock {
				return minute.UTC()
			}
		}
		return end.UTC()
	}
	due = at(day)
	if now.Before(due) {
		return at(day.AddDate(0, 0, -1)), due
	}
	return due, at(day.AddDate(0, 0, 1))
}

func newPeriod(due, previous time.Time, location *time.Location) bool {
	return due.In(location).Format(time.DateOnly) > previous.In(location).Format(time.DateOnly)
}

func recorded(progress Progress, backups []Backup) Progress {
	for _, backup := range backups {
		if backup.Created.After(progress.LastBackup) {
			progress.LastBackup = backup.Created
		}
		if backup.Slot.After(progress.LastDaily) {
			progress.LastDaily = backup.Slot
		}
	}
	return progress
}

func (s *Service) Status() (Status, error) {
	status := Status{Timezone: s.Location.String()}
	lock, err := s.lock(true, false)
	if err != nil {
		return status, err
	}
	defer lock.Close()
	if err := s.prepare(); err != nil {
		return status, err
	}
	if status.Config, err = s.config(); err != nil {
		return status, err
	}
	if status.Backups, err = s.catalog(); err != nil {
		return status, err
	}
	progress, err := s.progress()
	if err != nil {
		return status, err
	}
	progress = recorded(progress, status.Backups)
	status.Last = progress.Last
	if !progress.LastBackup.IsZero() {
		status.LastSuccess = &progress.LastBackup
	}
	if status.Config.Enabled {
		_, next := schedule(time.Now().In(s.Location), status.Config.Time)
		if !newPeriod(next, progress.LastDaily, s.Location) {
			_, next = schedule(next.In(s.Location), status.Config.Time)
		}
		status.Next = &next
	}
	for _, backup := range status.Backups {
		status.Bytes += backup.Bytes
	}
	if _, err := plan(status.Config, status.Backups); err != nil {
		status.Problem = Message(err)
	}
	return status, nil
}

func (s *Service) Configure(config Config) error {
	if !config.valid() {
		return ErrInvalid
	}
	return s.WithLock(false, func() error {
		if err := s.prepare(); err != nil {
			return err
		}
		return writeJSON(filepath.Join(s.Directory, "settings.json"), config)
	})
}

func (s *Service) RunScheduleWhile(ctx context.Context, allowed func() bool) {
	ticker := time.NewTicker(time.Minute)
	defer ticker.Stop()
	var attempted, retained, lastError time.Time
	for ctx.Err() == nil {
		now := time.Now().In(s.Location)
		var stage string
		err := s.WithLock(false, func() error {
			if !allowed() {
				return nil
			}
			stage = "retention"
			if err := s.prepare(); err != nil {
				return err
			}
			config, err := s.config()
			if err != nil {
				return err
			}
			backups, err := s.catalog()
			if err != nil {
				return err
			}
			progress, err := s.progress()
			if err != nil {
				return err
			}
			current := recorded(progress, backups)
			if now.Sub(retained) >= time.Hour {
				retained = now
				if _, err := s.journal(nil); err != nil {
					s.Record("error", "diagnostics", NewID(), "Nie udało się ograniczyć dziennika zdarzeń.")
				}
				if err := s.cleanStages(); err != nil {
					return err
				}
				deletions, err := plan(config, backups)
				if err != nil {
					return err
				}
				if current != progress && len(deletions) > 0 {
					if err := s.writeProgress(current); err != nil {
						return err
					}
				}
				if err := s.prune(ctx, backups, deletions); err != nil {
					return err
				}
			}
			if !config.Enabled {
				return nil
			}
			due, _ := schedule(now, config.Time)
			if !newPeriod(due, attempted, s.Location) || !newPeriod(due, current.LastDaily, s.Location) {
				return nil
			}
			attempted = due
			stage = "backup"
			_, err = s.create(ctx, Daily, due)
			return err
		})
		if err != nil && !errors.Is(err, ErrBusy) && stage != "backup" && now.Sub(lastError) >= time.Hour {
			lastError = now
			s.Record("error", "retention", NewID(), Message(err))
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}
