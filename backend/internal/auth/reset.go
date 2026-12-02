package auth

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"errors"
	"net"
	"net/http"
	"net/url"
	"strings"
	"time"

	"homescore/internal/mailer"
	"homescore/internal/web"
)

var mailUnavailable = web.Error{Status: 503, Code: "mail_unavailable", Message: "Odzyskiwanie przez e-mail jest niedostępne. Skontaktuj się z administratorem."}
var invalidReset = web.Error{Status: 400, Code: "invalid_reset_token", Message: "Link jest nieprawidłowy lub wygasł."}

func remoteIP(r *http.Request) string {
	ip, _, _ := net.SplitHostPort(r.RemoteAddr)
	return ip
}

func (s *Service) requestReset(w http.ResponseWriter, r *http.Request) (any, error) {
	var input struct {
		Email string `json:"email"`
	}
	if err := web.Decode(w, r, &input); err != nil {
		return nil, err
	}
	email := strings.ToLower(strings.TrimSpace(input.Email))
	if !addressOK(email) {
		return nil, web.BadRequest("Podaj poprawny adres email.")
	}
	settings, secret, err := readMail(r.Context(), s.DB)
	if err != nil {
		return nil, err
	}
	if _, keyErr := mailer.Decrypt(s.MailKey, secret); !settings.Enabled || !validMail(settings.Config) || keyErr != nil {
		return nil, mailUnavailable
	}
	select {
	case s.resetJobs <- struct{}{}:
	default:
		return nil, nil
	}
	if !s.mailLimits.allow(time.Second, "request:global") ||
		!s.mailLimits.allow(time.Minute, "request:ip:"+remoteIP(r), "request:email:"+email) {
		<-s.resetJobs
		return nil, nil
	}
	go func() {
		defer func() { <-s.resetJobs }()
		ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
		defer cancel()
		// re-check the queue against a newer saved configuration before delivering anything
		current, secret, err := readMail(ctx, s.DB)
		if err != nil || current.Revision != settings.Revision || !current.Enabled || !validMail(current.Config) {
			return
		}
		password, keyErr := mailer.Decrypt(s.MailKey, secret)
		if keyErr != nil {
			return
		}
		if result := s.sendReset(ctx, current.Config, password, email); result != "" && result != "accepted" && s.MailLog != nil {
			s.MailLog("error", "mail", rand.Text(), result)
		}
	}()
	return nil, nil
}

func (s *Service) sendReset(ctx context.Context, config mailer.Config, password, email string) string {
	var token [32]byte
	rand.Read(token[:])
	digest := sha256.Sum256(token[:])
	now := time.Now()
	if _, err := s.DB.ExecContext(ctx, "DELETE FROM password_resets WHERE expires<=?", now.Unix()); err != nil {
		return "storage"
	}
	var id string
	err := s.DB.QueryRowContext(ctx, `INSERT INTO password_resets(user_id,digest,expires)
 SELECT id,?,? FROM users WHERE email=? AND active
 ON CONFLICT(user_id) DO UPDATE SET digest=excluded.digest,expires=excluded.expires RETURNING user_id`,
		digest[:], now.Add(30*time.Minute).Unix(), email).Scan(&id)
	if errors.Is(err, sql.ErrNoRows) {
		return ""
	}
	if err != nil {
		return "storage"
	}
	var locale string
	if err := s.DB.QueryRowContext(ctx, `SELECT COALESCE(users.locale,household_preferences.locale,'pl')
 FROM users CROSS JOIN household_preferences JOIN password_resets ON password_resets.user_id=users.id
 WHERE users.id=? AND password_resets.digest=?`, id, digest[:]).Scan(&locale); err != nil {
		return "storage"
	}
	link, _ := url.Parse(config.BaseURL)
	link = link.JoinPath("password-reset")
	link.Fragment = "token=" + base64.RawURLEncoding.EncodeToString(token[:])
	result := mailer.Send(ctx, config, password, email, mailer.Message(config, email, locale, link.String()))
	switch result {
	case "dns", "tls", "auth", "smtp":
		// the replacement link was never delivered, so it must not stay valid
		if _, err := s.DB.ExecContext(ctx, "DELETE FROM password_resets WHERE user_id=? AND digest=?", id, digest[:]); err != nil {
			return "storage"
		}
	}
	return result
}

func (s *Service) confirmReset(w http.ResponseWriter, r *http.Request) (any, error) {
	var input struct {
		Token    string `json:"token"`
		Password string `json:"password"`
	}
	if err := web.Decode(w, r, &input); err != nil {
		return nil, err
	}
	if !s.mailLimits.allow(250*time.Millisecond, "confirm:global", "confirm:ip:"+remoteIP(r)) {
		w.Header().Set("Retry-After", "1")
		return nil, mailRateError
	}
	if len(input.Token) != 43 {
		return nil, invalidReset
	}
	token, err := base64.RawURLEncoding.Strict().DecodeString(input.Token)
	if err != nil {
		return nil, invalidReset
	}
	digest := sha256.Sum256(token)
	ctx := r.Context()
	var id string
	query := "SELECT user_id FROM password_resets WHERE digest=? AND expires>?"
	if err := s.DB.QueryRowContext(ctx, query, digest[:], time.Now().Unix()).Scan(&id); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, invalidReset
		}
		return nil, err
	}
	hash, err := passwordHash(input.Password)
	if invalid, ok := err.(web.Error); ok {
		invalid.Reason = "invalid_reset_password"
		return nil, invalid
	}
	if err != nil {
		return nil, err
	}
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	if err := tx.QueryRowContext(ctx, query, digest[:], time.Now().Unix()).Scan(&id); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, invalidReset
		}
		return nil, err
	}
	if err := changeAccess(ctx, tx, id, hash, false); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	http.SetCookie(w, s.cookie(r, "", -1))
	return nil, nil
}

func (s *Service) RecoverOwner(ctx context.Context, password string) error {
	hash, err := passwordHash(password)
	if err != nil {
		return err
	}
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var id string
	if err := tx.QueryRowContext(ctx, "SELECT id FROM users WHERE role='owner' AND active").Scan(&id); err != nil {
		return err
	}
	if err := changeAccess(ctx, tx, id, hash, false); err != nil {
		return err
	}
	return tx.Commit()
}
