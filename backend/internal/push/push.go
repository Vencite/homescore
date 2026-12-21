// Package push delivers Web Push notifications to signed-in devices.
package push

import (
	"bytes"
	"context"
	"crypto/ecdh"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"homescore/internal/auth"
	"homescore/internal/web"
)

// maxDevices bounds the subscriptions one member can hold.
const maxDevices = 20

type Service struct {
	DB *sql.DB
	// Transport replaces the network in tests.
	Transport http.RoundTripper
}

type Message struct {
	Title string `json:"title"`
	Body  string `json:"body"`
	URL   string `json:"url"`
	Tag   string `json:"tag"`
}

type subscription struct {
	endpoint     string
	p256dh, auth []byte
}

func (s *Service) Register(mux web.Router, session *auth.Service) {
	mux.Handle("GET /api/push", session.RequireSession(s.publicKey))
	mux.Handle("PUT /api/push/subscription", session.RequireSession(s.subscribe))
	mux.Handle("POST /api/push/unsubscribe", session.RequireSession(s.unsubscribe))
}

// key returns the instance signing key and creates it on first use.
func (s *Service) key(ctx context.Context) (*ecdsa.PrivateKey, error) {
	var raw []byte
	err := s.DB.QueryRowContext(ctx, "SELECT private FROM push_key").Scan(&raw)
	if errors.Is(err, sql.ErrNoRows) {
		fresh, createErr := ecdh.P256().GenerateKey(rand.Reader)
		if createErr != nil {
			return nil, createErr
		}
		if _, err := s.DB.ExecContext(ctx, "INSERT INTO push_key VALUES (1,?) ON CONFLICT DO NOTHING", fresh.Bytes()); err != nil {
			return nil, err
		}
		err = s.DB.QueryRowContext(ctx, "SELECT private FROM push_key").Scan(&raw)
	}
	if err != nil {
		return nil, err
	}
	return ecdsa.ParseRawPrivateKey(elliptic.P256(), raw)
}

func (s *Service) publicKey(_ http.ResponseWriter, r *http.Request) (any, error) {
	key, err := s.key(r.Context())
	if err != nil {
		return nil, err
	}
	public, err := key.PublicKey.Bytes()
	if err != nil {
		return nil, err
	}
	return map[string]string{"publicKey": base64.RawURLEncoding.EncodeToString(public)}, nil
}

// allowedEndpoint keeps the server from posting to anything except the
// browser vendors' push services.
func allowedEndpoint(value string) bool {
	u, err := url.Parse(value)
	if err != nil || len(value) > 2048 || u.Scheme != "https" || u.User != nil || u.Port() != "" || u.Fragment != "" {
		return false
	}
	host := strings.ToLower(u.Hostname())
	return host == "fcm.googleapis.com" || host == "updates.push.services.mozilla.com" ||
		strings.HasSuffix(host, ".push.apple.com") || strings.HasSuffix(host, ".notify.windows.com")
}

func (s *Service) subscribe(w http.ResponseWriter, r *http.Request) (any, error) {
	var input struct {
		Endpoint string `json:"endpoint"`
		P256DH   string `json:"p256dh"`
		Auth     string `json:"auth"`
		Confirm  bool   `json:"confirm"`
	}
	if err := web.Decode(w, r, &input); err != nil {
		return nil, err
	}
	public, publicErr := base64.RawURLEncoding.DecodeString(input.P256DH)
	secret, secretErr := base64.RawURLEncoding.DecodeString(input.Auth)
	if publicErr == nil {
		_, publicErr = ecdh.P256().NewPublicKey(public)
	}
	if !allowedEndpoint(input.Endpoint) || publicErr != nil || secretErr != nil || len(secret) != 16 {
		return nil, web.Error{Status: 400, Reason: "push_subscription_invalid", Message: "Ta przeglądarka nie obsługuje powiadomień HomeScore."}
	}
	session, ok := auth.SessionHash(r)
	if !ok {
		return nil, web.Error{Status: 401, Message: "Zaloguj się, aby kontynuować."}
	}
	ctx, actor := r.Context(), auth.Current(r)
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	if _, err := tx.ExecContext(ctx, `INSERT INTO push_subscriptions(endpoint,session,p256dh,auth) VALUES (?,?,?,?)
 ON CONFLICT(endpoint) DO UPDATE SET session=excluded.session,p256dh=excluded.p256dh,auth=excluded.auth`,
		input.Endpoint, session, public, secret); err != nil {
		return nil, err
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM push_subscriptions WHERE endpoint IN (
 SELECT p.endpoint FROM push_subscriptions p JOIN sessions s ON s.token_hash=p.session
 WHERE s.user_id=? AND p.endpoint<>? ORDER BY p.rowid DESC LIMIT -1 OFFSET ?)`, actor.ID, input.Endpoint, maxDevices-1); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	if !input.Confirm {
		return nil, nil
	}
	locale, err := s.Locale(ctx, actor.ID)
	if err != nil {
		return nil, err
	}
	message := Message{Title: "HomeScore", Body: "Powiadomienia działają na tym urządzeniu.", URL: "/przypomnienia", Tag: "push-enabled"}
	if locale != "pl" {
		message.Body = "Notifications work on this device."
	}
	target := subscription{input.Endpoint, public, secret}
	if err := s.deliver(ctx, []subscription{target}, message); err != nil {
		if _, removeErr := s.DB.ExecContext(ctx, "DELETE FROM push_subscriptions WHERE endpoint=?", input.Endpoint); removeErr != nil {
			return nil, removeErr
		}
		return nil, web.Error{Status: 409, Reason: "push_delivery_failed", Message: "Serwer HomeScore nie może połączyć się z usługą powiadomień. Sprawdź jego dostęp do internetu."}
	}
	return nil, nil
}

func (s *Service) unsubscribe(w http.ResponseWriter, r *http.Request) (any, error) {
	var input struct {
		Endpoint string `json:"endpoint"`
	}
	if err := web.Decode(w, r, &input); err != nil {
		return nil, err
	}
	_, err := s.DB.ExecContext(r.Context(), `DELETE FROM push_subscriptions WHERE endpoint=?
 AND session IN (SELECT token_hash FROM sessions WHERE user_id=?)`, input.Endpoint, auth.Current(r).ID)
	return nil, err
}

// Locale returns the language a member reads notifications in.
func (s *Service) Locale(ctx context.Context, user string) (string, error) {
	var locale string
	err := s.DB.QueryRowContext(ctx, `SELECT COALESCE(NULLIF(u.locale,''),p.locale,'pl')
 FROM users u CROSS JOIN household_preferences p WHERE u.id=?`, user).Scan(&locale)
	return locale, err
}

// Send notifies every signed-in device of an active member.
func (s *Service) Send(ctx context.Context, user string, message Message) error {
	rows, err := s.DB.QueryContext(ctx, `SELECT p.endpoint,p.p256dh,p.auth FROM push_subscriptions p
 JOIN sessions s ON s.token_hash=p.session JOIN users u ON u.id=s.user_id
 WHERE u.id=? AND u.active AND s.expires>?`, user, time.Now().Unix())
	if err != nil {
		return err
	}
	defer rows.Close()
	var targets []subscription
	for rows.Next() {
		var target subscription
		if err := rows.Scan(&target.endpoint, &target.p256dh, &target.auth); err != nil {
			return err
		}
		targets = append(targets, target)
	}
	if err := errors.Join(rows.Err(), rows.Close()); err != nil {
		return err
	}
	return s.deliver(ctx, targets, message)
}

func (s *Service) deliver(ctx context.Context, targets []subscription, message Message) error {
	if len(targets) == 0 {
		return nil
	}
	message.Title, message.Body = shorten(message.Title, 120), shorten(message.Body, 300)
	payload, err := json.Marshal(message)
	if err != nil {
		return err
	}
	key, err := s.key(ctx)
	if err != nil {
		return err
	}
	client := &http.Client{Transport: s.Transport, Timeout: 8 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	var failures error
	for _, target := range targets {
		failures = errors.Join(failures, s.post(ctx, client, key, target, payload))
	}
	return failures
}

// Endpoint URLs are capabilities, so errors must not repeat them.
func (s *Service) post(ctx context.Context, client *http.Client, key *ecdsa.PrivateKey, target subscription, payload []byte) error {
	endpoint, err := url.Parse(target.endpoint)
	if err != nil {
		return errors.New("invalid push endpoint")
	}
	header, err := authorization(key, endpoint.Scheme+"://"+endpoint.Host, time.Now())
	if err != nil {
		return err
	}
	body, err := encrypt(target.p256dh, target.auth, payload)
	if err != nil {
		return err
	}
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, target.endpoint, bytes.NewReader(body))
	if err != nil {
		return errors.New("invalid push endpoint")
	}
	request.Header.Set("Authorization", header)
	request.Header.Set("Content-Encoding", "aes128gcm")
	request.Header.Set("Content-Type", "application/octet-stream")
	request.Header.Set("TTL", "86400")
	request.Header.Set("Urgency", "high")
	response, err := client.Do(request)
	if err != nil {
		return errors.New("push service unreachable: " + endpoint.Host)
	}
	defer response.Body.Close()
	_, _ = io.Copy(io.Discard, io.LimitReader(response.Body, 4096))
	if response.StatusCode >= 200 && response.StatusCode < 300 {
		return nil
	}
	if response.StatusCode == http.StatusNotFound || response.StatusCode == http.StatusGone {
		if _, err := s.DB.ExecContext(ctx, "DELETE FROM push_subscriptions WHERE endpoint=?", target.endpoint); err != nil {
			return err
		}
	}
	return errors.New("push service " + endpoint.Host + " returned " + response.Status)
}

func shorten(value string, limit int) string {
	if runes := []rune(value); len(runes) > limit {
		return string(runes[:limit-1]) + "…"
	}
	return value
}
