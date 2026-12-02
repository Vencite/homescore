package maintenance

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"log/slog"
	"os"
	"path/filepath"
	"time"
)

type Event struct {
	Time    time.Time `json:"time"`
	Level   string    `json:"level"`
	Module  string    `json:"module"`
	ID      string    `json:"id"`
	Message string    `json:"message"`
}

const journalCount = 100
const journalAge = 30 * 24 * time.Hour

func NewID() string {
	bytes := make([]byte, 12)
	_, _ = rand.Read(bytes)
	return hex.EncodeToString(bytes)
}

func (s *Service) Record(level, module, id, message string) {
	logLevel := slog.LevelInfo
	if level == "error" {
		logLevel = slog.LevelError
	}
	slog.Log(context.Background(), logLevel, message, "module", module, "operation_id", id)
	if _, err := s.journal(&Event{time.Now().UTC(), level, module, id, message}); err != nil {
		slog.Error("Nie udało się zapisać diagnostyki", "module", "diagnostics", "operation_id", id)
	}
}

// RecordUpdate accepts a fixed event vocabulary shared with the host updater.
func (s *Service) RecordUpdate(stage string) error {
	events := map[string]string{
		"started": "Rozpoczęto aktualizację.", "succeeded": "Zakończono aktualizację.",
		"failed": "Aktualizacja nie powiodła się.", "rolled-back": "Przywrócono stan sprzed aktualizacji.",
	}
	message, ok := events[stage]
	if !ok {
		return errors.New("unknown update event")
	}
	if err := os.MkdirAll(filepath.Dir(s.Database), 0700); err != nil {
		return err
	}
	level := "info"
	if stage == "failed" {
		level = "error"
	}
	_, err := s.journal(&Event{time.Now().UTC(), level, "update", NewID(), message})
	return err
}

func (s *Service) journal(appendEvent *Event) ([]Event, error) {
	dir := filepath.Dir(s.Database)
	lock, err := flock(filepath.Join(dir, ".homescore-diagnostics.lock"), false, false)
	if err != nil {
		return nil, err
	}
	defer lock.Close()
	path := filepath.Join(dir, ".homescore-diagnostics.json")
	events := []Event{}
	if err := readJSON(path, &events); err != nil && !errors.Is(err, os.ErrNotExist) {
		return nil, err
	}
	originalCount := len(events)
	cutoff := time.Now().Add(-journalAge)
	recent := events[:0]
	for _, event := range events {
		if event.Time.After(cutoff) {
			recent = append(recent, event)
		}
	}
	if appendEvent != nil {
		recent = append(recent, *appendEvent)
	}
	if len(recent) > journalCount {
		recent = recent[len(recent)-journalCount:]
	}
	if appendEvent != nil || len(recent) != originalCount {
		if err := writeJSON(path, recent); err != nil {
			return nil, err
		}
	}
	return recent, nil
}
