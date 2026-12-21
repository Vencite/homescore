package notifications

import (
	"bytes"
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"slices"
	"strconv"
	"strings"
	"time"

	"homescore/internal/push"
	"homescore/internal/scoring"
)

const (
	// Nothing here is urgent, so events wait for the morning.
	quietFrom  = 22
	quietUntil = 8
	// Activity is grouped until a member pauses, or for at most half an hour.
	activityPause = 10 * time.Minute
	activityLimit = 30 * time.Minute
	// Older events are not announced after downtime.
	eventWindow = 24 * time.Hour
	logLifetime = 60 * 24 * time.Hour
	timestamp   = "2006-01-02T15:04:05.000Z"
)

func apply(patch []byte, preferences *Preferences) error {
	decoder := json.NewDecoder(bytes.NewReader(patch))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(preferences); err != nil {
		return err
	}
	if bytes.Equal(bytes.TrimSpace(patch), []byte("null")) || preferences.SuggestionsHour < quietUntil || preferences.SuggestionsHour >= quietFrom {
		return errors.New("invalid preferences")
	}
	return nil
}

type member struct {
	id, name, locale string
	Preferences
	messages []push.Message
}

func (m *member) add(url, title, body string) {
	m.messages = append(m.messages, push.Message{Title: title, Body: body, URL: url})
}

// say picks the member's language.
func (m *member) say(polish, english string) string {
	if m.locale == "pl" {
		return polish
	}
	return english
}

func (m *member) points(value float64) string {
	text := strconv.FormatFloat(math.Round(value*100)/100, 'f', -1, 64)
	if m.locale == "pl" {
		text = strings.Replace(text, ".", ",", 1)
	}
	return text
}

// combined turns everything found in one check into a single notification.
func (m *member) combined() push.Message {
	if len(m.messages) == 1 {
		message := m.messages[0]
		message.Tag = "household"
		return message
	}
	lines := make([]string, len(m.messages))
	for i, message := range m.messages {
		separator := ": "
		if strings.HasSuffix(message.Title, "!") {
			separator = " "
		}
		lines[i] = message.Title + separator + message.Body
	}
	return push.Message{Title: "HomeScore", Body: strings.Join(lines, "\n"), URL: "/", Tag: "household"}
}

// Run checks household events every minute until ctx ends.
func (s Service) Run(ctx context.Context, allowed func() bool) {
	ticker := time.NewTicker(time.Minute)
	defer ticker.Stop()
	for {
		if allowed() {
			if err := s.Check(ctx, time.Now().In(s.Location)); err != nil && ctx.Err() == nil {
				slog.Error("Nie udało się sprawdzić powiadomień", "module", "push", "error", err)
			}
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

// Check collects new events and sends each member at most one notification.
func (s Service) Check(ctx context.Context, now time.Time) error {
	if now.Hour() < quietUntil || now.Hour() >= quietFrom {
		return nil
	}
	members, err := s.members(ctx)
	if err != nil {
		return err
	}
	for _, collect := range []func(context.Context, time.Time, []*member) error{s.reminders, s.scores, s.activity, s.lastWeek, s.suggestions} {
		if err := collect(ctx, now, members); err != nil {
			return err
		}
	}
	if _, err := s.DB.ExecContext(ctx, "DELETE FROM notification_log WHERE created<?", now.Add(-logLifetime).Unix()); err != nil {
		return err
	}
	for _, m := range members {
		if len(m.messages) == 0 {
			continue
		}
		if err := s.Push.Send(ctx, m.id, m.combined()); err != nil {
			slog.Warn("Nie udało się dostarczyć powiadomienia", "module", "push", "error", err)
		}
	}
	return nil
}

func (s Service) members(ctx context.Context) ([]*member, error) {
	rows, err := s.DB.QueryContext(ctx, `SELECT u.id,u.name,COALESCE(NULLIF(u.locale,''),p.locale,'pl')
 FROM users u CROSS JOIN household_preferences p WHERE u.active ORDER BY u.id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var members []*member
	for rows.Next() {
		m := &member{}
		if err := rows.Scan(&m.id, &m.name, &m.locale); err != nil {
			return nil, err
		}
		members = append(members, m)
	}
	if err := errors.Join(rows.Err(), rows.Close()); err != nil {
		return nil, err
	}
	for _, m := range members {
		if m.Preferences, err = read(ctx, s.DB, m.id); err != nil {
			return nil, err
		}
	}
	return members, nil
}

// claim records an event before it is sent, so it is announced at most once.
func (s Service) claim(ctx context.Context, now time.Time, kind, key string) (bool, error) {
	result, err := s.DB.ExecContext(ctx, "INSERT INTO notification_log VALUES (?,?,?) ON CONFLICT DO NOTHING", kind, key, now.Unix())
	if err != nil {
		return false, err
	}
	n, err := result.RowsAffected()
	return n == 1, err
}

func (s Service) reminders(ctx context.Context, now time.Time, members []*member) error {
	rows, err := s.DB.QueryContext(ctx, `SELECT id,sender,recipient_name,text FROM reminders r
 WHERE status='done' AND resolved>=? AND NOT EXISTS(SELECT 1 FROM notification_log WHERE kind='reminder-done' AND key=r.id)
 ORDER BY resolved`, now.Add(-eventWindow).UTC().Format(timestamp))
	if err != nil {
		return err
	}
	defer rows.Close()
	type done struct{ id, sender, name, text string }
	var found []done
	for rows.Next() {
		var d done
		if err := rows.Scan(&d.id, &d.sender, &d.name, &d.text); err != nil {
			return err
		}
		found = append(found, d)
	}
	if err := errors.Join(rows.Err(), rows.Close()); err != nil {
		return err
	}
	for _, d := range found {
		fresh, err := s.claim(ctx, now, "reminder-done", d.id)
		if err != nil {
			return err
		}
		for _, m := range members {
			if fresh && m.ReminderDone && m.id == d.sender {
				m.add("/przypomnienia/"+d.id, m.say("Przypomnienie wykonane", "Reminder done"), d.name+" · "+d.text)
			}
		}
	}
	return nil
}

func (s Service) scores(ctx context.Context, now time.Time, members []*member) error {
	dates := scoring.Dates(now)
	summary, err := scoring.ReadSummary(ctx, s.DB, dates)
	if err != nil {
		return err
	}
	target := 0.0
	if summary.Target != nil {
		target = *summary.Target
	}
	score := func(m *member) float64 { return summary.Members[m.id].Goal }
	for _, actor := range members {
		if target <= 0 {
			break
		}
		// Claim every passed threshold and announce only the highest new one.
		reached := 0
		for _, percent := range []int{50, 75, 100} {
			if score(actor)*100 < target*float64(percent) {
				break
			}
			fresh, err := s.claim(ctx, now, "progress", fmt.Sprintf("%s:%s:%d", dates.WeekStart, actor.id, percent))
			if err != nil {
				return err
			}
			if fresh {
				reached = percent
			}
		}
		for _, m := range members {
			if m == actor || reached == 0 {
				continue
			}
			result := m.points(score(actor)) + "/" + m.points(target)
			switch {
			case reached == 100 && m.GoalReached:
				m.add("/tydzien", m.say("Cel zdobyty 🎉", "Goal reached 🎉"),
					fmt.Sprintf(m.say("%s ma komplet punktów w tym tygodniu: %s", "%s has every point for this week: %s"), actor.name, result))
			case reached < 100 && m.Progress:
				m.add("/tydzien", m.say("Postępy domowników", "Household progress"),
					fmt.Sprintf(m.say("%s ma już %d%% celu (%s pkt)", "%s is at %d%% of the goal (%s pts)"), actor.name, reached, result))
			}
		}
	}
	gap := target / 2
	if target <= 0 {
		gap = 10
	}
	for _, m := range members {
		if m.Behind {
			var leader *member
			for _, other := range members {
				if other != m && (leader == nil || score(other) > score(leader)) {
					leader = other
				}
			}
			if leader != nil && score(leader) > 0 && score(leader)-score(m) >= gap {
				fresh, err := s.claim(ctx, now, "behind", dates.WeekStart+":"+m.id)
				if err != nil {
					return err
				}
				if fresh {
					m.add("/tydzien", m.say("Zostajesz w tyle!", "You're falling behind!"),
						fmt.Sprintf(m.say("%s prowadzi o %s pkt", "%s leads by %s pts"), leader.name, m.points(score(leader)-score(m))))
				}
			}
		}
		missing := target - score(m)
		if m.GoalClose && now.Weekday() == time.Sunday && now.Hour() >= 16 && missing > 0 && missing <= target/4 {
			fresh, err := s.claim(ctx, now, "goal-close", dates.WeekStart+":"+m.id)
			if err != nil {
				return err
			}
			if fresh {
				body := fmt.Sprintf(m.say("Brakuje Ci %s pkt", "You need %s more pts"), m.points(missing))
				ideas, err := s.ideas(ctx, now, m, 1)
				if err != nil {
					return err
				}
				if len(ideas) > 0 {
					body += m.say(". Może: ", ". How about: ") + ideas[0] + "?"
				}
				m.add("/dzisiaj", m.say("Cel już blisko", "Almost there"), body)
			}
		}
	}
	return nil
}

func (s Service) activity(ctx context.Context, now time.Time, members []*member) error {
	dates := scoring.Dates(now)
	rows, err := s.DB.QueryContext(ctx, `SELECT c.id,c.user_id,COALESCE(c.created_by,c.user_id),c.task_name,c.points,c.created,
 COALESCE((SELECT sender FROM reminders r WHERE r.completion=c.id),'')
 FROM completions c WHERE c.created>=? AND c.week_start=? AND c.completed_at<=?
 AND NOT EXISTS(SELECT 1 FROM notification_log WHERE kind='activity' AND key=c.id)
 ORDER BY c.created,c.rowid`, now.Add(-eventWindow).UTC().Format(timestamp), dates.WeekStart, dates.Today)
	if err != nil {
		return err
	}
	defer rows.Close()
	type completion struct {
		id, creator, name, sender string
		points                    float64
		created                   time.Time
	}
	entries := map[string][]completion{}
	for rows.Next() {
		var c completion
		var user, created string
		if err := rows.Scan(&c.id, &user, &c.creator, &c.name, &c.points, &created, &c.sender); err != nil {
			return err
		}
		if c.created, err = time.Parse(time.RFC3339, created); err != nil {
			return err
		}
		entries[user] = append(entries[user], c)
	}
	if err := errors.Join(rows.Err(), rows.Close()); err != nil {
		return err
	}
	for _, actor := range members {
		batch := entries[actor.id]
		if len(batch) == 0 || now.Sub(batch[len(batch)-1].created) < activityPause && now.Sub(batch[0].created) < activityLimit {
			continue
		}
		for _, c := range batch {
			if _, err := s.claim(ctx, now, "activity", c.id); err != nil {
				return err
			}
		}
		for _, m := range members {
			if m == actor || !m.Activity {
				continue
			}
			var names []string
			total := 0.0
			for _, c := range batch {
				// Skip what this member logged or was just told about as a finished reminder.
				if c.creator == m.id || (c.sender == m.id && m.ReminderDone) {
					continue
				}
				names = append(names, c.name)
				total += c.points
			}
			if len(names) == 0 {
				continue
			}
			body := strings.Join(names[:min(3, len(names))], ", ")
			if len(names) > 3 {
				body += fmt.Sprintf(m.say(" i jeszcze %d", " and %d more"), len(names)-3)
			}
			m.add("/historia", fmt.Sprintf(m.say("%s: +%s pkt", "%s: +%s pts"), actor.name, m.points(total)), body)
		}
	}
	return nil
}

func (s Service) lastWeek(ctx context.Context, now time.Time, members []*member) error {
	if now.Weekday() != time.Monday {
		return nil
	}
	// Sunday closes the previous accounting week.
	dates := scoring.Dates(now.AddDate(0, 0, -1))
	var summary *scoring.Summary
	for _, m := range members {
		if !m.WeeklySummary {
			continue
		}
		fresh, err := s.claim(ctx, now, "weekly", dates.WeekStart+":"+m.id)
		if err != nil {
			return err
		}
		if !fresh {
			continue
		}
		if summary == nil {
			result, err := scoring.ReadSummary(ctx, s.DB, dates)
			if err != nil {
				return err
			}
			summary = &result
		}
		if summary.Week.Tasks == 0 {
			continue
		}
		ranking := slices.Clone(members)
		slices.SortStableFunc(ranking, func(a, b *member) int {
			return cmp.Or(cmp.Compare(summary.Members[b.id].Goal, summary.Members[a.id].Goal), cmp.Compare(a.name, b.name))
		})
		var parts []string
		for _, other := range ranking {
			name := other.name
			if other == m {
				name = m.say("Ty", "You")
			}
			parts = append(parts, name+" "+m.points(summary.Members[other.id].Goal)+m.say(" pkt", " pts"))
		}
		m.add("/tydzien", m.say("Podsumowanie tygodnia", "Last week"), strings.Join(parts, " · "))
	}
	return nil
}

func (s Service) suggestions(ctx context.Context, now time.Time, members []*member) error {
	for _, m := range members {
		if !m.Suggestions || now.Hour() != m.SuggestionsHour {
			continue
		}
		fresh, err := s.claim(ctx, now, "suggestions", now.Format(time.DateOnly)+":"+m.id)
		if err != nil {
			return err
		}
		if !fresh {
			continue
		}
		ideas, err := s.ideas(ctx, now, m, 3)
		if err != nil {
			return err
		}
		if len(ideas) > 0 {
			m.add("/dzisiaj", m.say("Do zrobienia", "To do"), strings.Join(ideas, ", "))
		}
	}
	return nil
}

// ideas lists tasks that are due or marked as needed, most urgent first.
func (s Service) ideas(ctx context.Context, now time.Time, m *member, limit int) ([]string, error) {
	ranked, err := s.Suggestions.Ranked(ctx, now, m.id)
	if err != nil {
		return nil, err
	}
	var names []string
	for _, task := range ranked {
		if len(names) < limit && task.Status.Name != "no_history" {
			names = append(names, task.Name)
		}
	}
	return names, nil
}
