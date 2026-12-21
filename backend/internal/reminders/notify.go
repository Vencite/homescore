package reminders

import (
	"context"
	"database/sql"
	"log/slog"
	"time"

	"homescore/internal/push"
)

// dueHour is the local hour when reminders due today are announced.
const dueHour = 8

func (s Service) now() time.Time {
	if s.Now != nil {
		return s.Now()
	}
	location := s.Location
	if location == nil {
		location = time.UTC
	}
	return time.Now().In(location)
}

// announce delivers in the background so a slow push service never delays
// the sender. Delivery is best effort and the inbox stays the source of truth.
func (s Service) announce(ctx context.Context, id string) {
	if s.Push == nil {
		return
	}
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 30*time.Second)
	go func() {
		defer cancel()
		s.notify(ctx, id, false)
	}()
}

func (s Service) notify(ctx context.Context, id string, due bool) {
	var recipient, sender, text, note string
	err := s.DB.QueryRowContext(ctx, "SELECT recipient,sender_name,text,note FROM reminders WHERE id=? AND status='pending'", id).
		Scan(&recipient, &sender, &text, &note)
	if err == sql.ErrNoRows {
		return
	}
	var locale string
	if err == nil {
		locale, err = s.Push.Locale(ctx, recipient)
	}
	if err == nil {
		title := map[bool]map[bool]string{
			true:  {false: "Przypomnienie od: " + sender, true: "Na dziś"},
			false: {false: "Reminder from " + sender, true: "Due today"},
		}[locale == "pl"][due]
		if note != "" {
			text += " · " + note
		}
		err = s.Push.Send(ctx, recipient, push.Message{Title: title, Body: text, URL: "/przypomnienia/" + id, Tag: "reminder-" + id})
	}
	if err != nil {
		slog.Warn("Nie udało się dostarczyć powiadomienia", "module", "push", "error", err)
	}
}

// NotifyDue announces each pending reminder once on its due date.
func (s Service) NotifyDue(ctx context.Context) error {
	now := s.now()
	if now.Hour() < dueHour {
		return nil
	}
	// Mark before sending so a crash or a failing service cannot repeat the notification.
	rows, err := s.DB.QueryContext(ctx, "UPDATE reminders SET due_notified=due WHERE status='pending' AND due=? AND due_notified<>due RETURNING id", now.Format(time.DateOnly))
	if err != nil {
		return err
	}
	defer rows.Close()
	var ids []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return err
		}
		ids = append(ids, id)
	}
	if err := rows.Err(); err != nil {
		return err
	}
	rows.Close()
	for _, id := range ids {
		s.notify(ctx, id, true)
	}
	return nil
}

// RunDue checks due reminders every minute until ctx ends.
func (s Service) RunDue(ctx context.Context, allowed func() bool) {
	ticker := time.NewTicker(time.Minute)
	defer ticker.Stop()
	for {
		if allowed() {
			if err := s.NotifyDue(ctx); err != nil && ctx.Err() == nil {
				slog.Error("Nie udało się sprawdzić terminów przypomnień", "module", "push", "error", err)
			}
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}
