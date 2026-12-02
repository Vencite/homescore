package auth

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"net"
	"net/http"
	"net/mail"
	"net/url"
	"regexp"
	"strings"
	"sync"
	"time"

	"homescore/internal/mailer"
	"homescore/internal/web"
)

type mailLimits struct {
	sync.Mutex
	until map[string]time.Time
}

func (l *mailLimits) allow(interval time.Duration, keys ...string) bool {
	l.Lock()
	defer l.Unlock()
	now := time.Now()
	if l.until == nil {
		l.until = make(map[string]time.Time)
	}
	for key, until := range l.until {
		if !until.After(now) {
			delete(l.until, key)
		}
	}
	if len(l.until)+len(keys) > 2048 {
		return false
	}
	for _, key := range keys {
		if l.until[key].After(now) {
			return false
		}
	}
	for _, key := range keys {
		l.until[key] = now.Add(interval)
	}
	return true
}

var mailRateError = web.Error{Status: 429, Code: "rate_limited", Message: "Spróbuj ponownie później."}
var smtpHost = regexp.MustCompile(`^[a-zA-Z0-9][a-zA-Z0-9.-]*$`)

type mailSettings struct {
	mailer.Config
	HasPassword bool   `json:"hasPassword"`
	Configured  bool   `json:"configured"`
	LastTest    string `json:"lastTest"`
	TestResult  string `json:"testResult"`
	Revision    int    `json:"-"`
}

func readMail(ctx context.Context, db interface {
	QueryRowContext(context.Context, string, ...any) *sql.Row
}) (mailSettings, []byte, error) {
	settings := mailSettings{Config: mailer.Config{Port: 587, TLS: "starttls", Name: "HomeScore"}}
	var raw string
	var secret []byte
	err := db.QueryRowContext(ctx, "SELECT settings,secret,last_test,test_result,revision FROM mail_settings WHERE id=1").Scan(&raw, &secret, &settings.LastTest, &settings.TestResult, &settings.Revision)
	if errors.Is(err, sql.ErrNoRows) {
		return settings, nil, nil
	}
	if err != nil {
		return settings, nil, err
	}
	settings.HasPassword = len(secret) != 0
	return settings, secret, json.Unmarshal([]byte(raw), &settings.Config)
}

func addressOK(value string) bool {
	address, err := mail.ParseAddress(value)
	return web.Text(value, 254) && !strings.ContainsAny(value, "\r\n") && err == nil && address.Address == value
}

func validMail(c mailer.Config) bool {
	if c.Port < 1 || c.Port > 65535 || (c.TLS != "starttls" && c.TLS != "implicit") || len(c.Username) > 254 || strings.ContainsAny(c.Username, "\x00\r\n") || !web.Text(c.Name, 120) || strings.ContainsAny(c.Name, "\r\n") {
		return false
	}
	if !c.Enabled && c.Host == "" && c.From == "" && c.BaseURL == "" {
		return true
	}
	u, err := url.Parse(c.BaseURL)
	if err != nil || u.Hostname() == "" || u.User != nil || u.RawQuery != "" || u.ForceQuery || u.Fragment != "" || (u.Path != "" && u.Path != "/") {
		return false
	}
	host := u.Hostname()
	ip := net.ParseIP(host)
	if u.Scheme != "https" && !(u.Scheme == "http" && (host == "localhost" || (ip != nil && ip.IsLoopback()))) {
		return false
	}
	return len(c.Host) <= 253 && (smtpHost.MatchString(c.Host) || net.ParseIP(c.Host) != nil) &&
		addressOK(c.From) && len(c.BaseURL) <= 2048
}

func (s *Service) mailSettings(w http.ResponseWriter, r *http.Request) (any, error) {
	ctx := r.Context()
	if r.Method == http.MethodGet {
		settings, secret, err := readMail(ctx, s.DB)
		_, keyErr := mailer.Decrypt(s.MailKey, secret)
		settings.Configured = settings.Enabled && validMail(settings.Config) && keyErr == nil
		return settings, err
	}
	var input struct {
		mailer.Config
		Password       string `json:"password"`
		RemovePassword bool   `json:"removePassword"`
	}
	if err := web.Decode(w, r, &input); err != nil {
		return nil, err
	}
	if input.Name == "" {
		input.Name = "HomeScore"
	}
	if len(input.Password) > 1024 || strings.ContainsRune(input.Password, 0) || (input.RemovePassword && input.Password != "") ||
		!validMail(input.Config) {
		return nil, web.Error{Status: 400, Code: "invalid_request", Reason: "invalid_mail_settings", Message: "Nieprawidłowa konfiguracja SMTP."}
	}
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	stored, secret, err := readMail(ctx, tx)
	if err != nil {
		return nil, err
	}
	// shortcut: the saved password belongs to one server identity; never reuse it against another
	if input.Password == "" && !input.RemovePassword && len(secret) > 0 &&
		(stored.Host != input.Host || stored.Port != input.Port || stored.TLS != input.TLS || stored.Username != input.Username) {
		return nil, web.Error{Status: 400, Code: "invalid_request", Reason: "mail_password_binding", Message: "Zaktualizuj lub usuń hasło SMTP po zmianie serwera."}
	}
	switch {
	case input.RemovePassword:
		secret = nil
	case input.Password != "":
		secret, err = mailer.Encrypt(s.MailKey, input.Password)
		if err != nil {
			return nil, web.Error{Status: 503, Code: "mail_key_unavailable", Message: "Klucz SMTP jest niedostępny."}
		}
	}
	raw, err := json.Marshal(input.Config)
	if err != nil {
		return nil, err
	}
	previous, err := json.Marshal(stored.Config)
	if err != nil {
		return nil, err
	}
	changed := string(raw) != string(previous) || input.Password != "" || input.RemovePassword
	if _, err = tx.ExecContext(ctx, `INSERT INTO mail_settings(id,settings,secret,last_test,test_result,revision) VALUES(1,?,?, '', '',1)
		ON CONFLICT(id) DO UPDATE SET settings=excluded.settings,secret=excluded.secret,
		last_test=CASE WHEN ? THEN '' ELSE mail_settings.last_test END,
		test_result=CASE WHEN ? THEN '' ELSE mail_settings.test_result END,
		revision=CASE WHEN ? THEN mail_settings.revision+1 ELSE mail_settings.revision END`,
		string(raw), secret, changed, changed, changed); err != nil {
		return nil, err
	}
	return nil, tx.Commit()
}

func (s *Service) testMail(w http.ResponseWriter, r *http.Request) (any, error) {
	var input struct {
		Email string `json:"email"`
	}
	if err := web.Decode(w, r, &input); err != nil {
		return nil, err
	}
	ctx := r.Context()
	user := Current(r)
	if input.Email == "" {
		input.Email = user.Email
	}
	if !addressOK(input.Email) {
		return nil, web.BadRequest("Podaj poprawny adres email.")
	}
	settings, secret, err := readMail(ctx, s.DB)
	if err != nil {
		return nil, err
	}
	password, keyErr := mailer.Decrypt(s.MailKey, secret)
	if !settings.Enabled || !validMail(settings.Config) || keyErr != nil {
		return nil, mailUnavailable
	}
	if !s.mailLimits.allow(30*time.Second, "test") {
		w.Header().Set("Retry-After", "30")
		return nil, mailRateError
	}
	var locale string
	if err := s.DB.QueryRowContext(ctx, "SELECT COALESCE(users.locale,household_preferences.locale,'pl') FROM users CROSS JOIN household_preferences WHERE users.id=?", user.ID).Scan(&locale); err != nil {
		return nil, err
	}
	result := mailer.Send(ctx, settings.Config, password, input.Email, mailer.Message(settings.Config, input.Email, locale, ""))
	now := time.Now().UTC().Format(time.RFC3339)
	// shortcut: an in-flight test must not mark differently saved settings as tested
	_, err = s.DB.ExecContext(ctx, "UPDATE mail_settings SET last_test=?, test_result=? WHERE id=1 AND revision=?", now, result, settings.Revision)
	return map[string]string{"result": result, "lastTest": now}, err
}
