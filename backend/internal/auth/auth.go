package auth

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net"
	"net/http"
	"net/mail"
	"strings"
	"sync"
	"time"

	"homescore/internal/money"
	"homescore/internal/web"

	"golang.org/x/crypto/bcrypt"
)

const cookieName = "homescore_session"
const devSkipCookie = "homescore_dev_skip"
const passwordCost = 12

type Service struct {
	DB            *sql.DB
	SecureCookies bool
	// DevLogin signs in the owner without a password. Loopback only, never in production.
	DevLogin   bool
	MailKey    string
	MailLog    func(string, string, string, string)
	mailLimits mailLimits
	resetJobs  chan struct{}

	loginMutex sync.Mutex
	loginAfter time.Time
}

type User struct {
	tokenScopes []string
	ID          string `json:"id"`
	Email       string `json:"email,omitempty"`
	Name        string `json:"name"`
	Avatar      string `json:"avatar,omitempty"`
	Role        string `json:"role"`
	Locale      string `json:"locale,omitempty"`
}

type credentials struct {
	Email    string `json:"email"`
	Password string `json:"password"`
	Remember bool   `json:"remember"`
}

type accountInput struct {
	Email     string `json:"email"`
	Password  string `json:"password"`
	Name      string `json:"name"`
	Household string `json:"household"`
}

func (s *Service) Register(mux web.Router) {
	s.resetJobs = make(chan struct{}, 4)
	mux.Handle("GET /api/settings/mail", s.RequireOwner(s.mailSettings))
	mux.Handle("PUT /api/settings/mail", s.RequireOwner(s.mailSettings))
	mux.Handle("POST /api/settings/mail/test", s.RequireOwner(s.testMail))
	mux.Handle("POST /api/password-reset/request", web.Handler(sessionOnly(s.requestReset)))
	mux.Handle("POST /api/password-reset/confirm", web.Handler(sessionOnly(s.confirmReset)))
	mux.Handle("GET /api/session", web.Handler(s.session))
	mux.Handle("POST /api/setup", web.Handler(sessionOnly(s.setup)))
	mux.Handle("POST /api/login", web.Handler(sessionOnly(s.login)))
	mux.Handle("POST /api/logout", web.Handler(sessionOnly(s.logout)))
	mux.Handle("GET /api/tokens", s.Require(s.apiToken))
	mux.Handle("POST /api/tokens", s.Require(s.apiToken))
	mux.Handle("DELETE /api/tokens/{id}", s.Require(s.apiToken))
	mux.Handle("GET /api/members", s.Require(s.members))
	mux.Handle("POST /api/members", s.Require(s.addMember))
	mux.Handle("PUT /api/members/{id}/password", s.Require(s.manageMember))
	mux.Handle("DELETE /api/members/{id}", s.Require(s.manageMember))
	mux.Handle("PATCH /api/members/{id}/profile", s.Require(s.profile))
	mux.Handle("PUT /api/household/preferences", s.Require(s.preferences))
	mux.Handle("PUT /api/profile/locale", s.Require(sessionOnly(s.profileLocale)))
	mux.Handle("GET /api/profile/ui-preferences", s.Require(sessionOnly(s.uiPreferences)))
	mux.Handle("PUT /api/profile/ui-preferences", s.Require(sessionOnly(s.uiPreferences)))
	mux.Handle("PATCH /api/profile", s.Require(s.profile))
	mux.HandleFunc("GET /api/avatars/{id}/{version}", s.avatar)
}

var unauthorized = web.Error{Status: http.StatusUnauthorized, Message: "Zaloguj się, aby kontynuować."}

type userKey struct{}

func Current(r *http.Request) User { return r.Context().Value(userKey{}).(User) }

func (s *Service) Require(handler web.Handler) http.Handler {
	return web.Handler(func(w http.ResponseWriter, r *http.Request) (any, error) {
		if r.Header.Get("Authorization") != "" {
			user, err := s.bearer(r)
			if err != nil {
				return nil, err
			}
			return handler(w, r.WithContext(context.WithValue(r.Context(), userKey{}, user)))
		}
		user, err := s.authenticate(r)
		if err != nil {
			return nil, err
		}
		if (r.Method != http.MethodGet && r.Method != http.MethodHead) || r.Header.Get("X-HomeScore-User") != "" {
			if err := checkActor(r, user); err != nil {
				return nil, err
			}
		}
		return handler(w, r.WithContext(context.WithValue(r.Context(), userKey{}, user)))
	})
}

func (s *Service) RequireOwner(handler web.Handler) http.Handler {
	return s.Require(sessionOnly(func(w http.ResponseWriter, r *http.Request) (any, error) {
		if Current(r).Role != "owner" {
			return nil, forbidden
		}
		return handler(w, r)
	}))
}

// RequireSession accepts a member's browser session and rejects Bearer tokens.
func (s *Service) RequireSession(handler web.Handler) http.Handler {
	return s.Require(sessionOnly(handler))
}

// SessionHash identifies the browser session behind a request.
func SessionHash(r *http.Request) ([]byte, bool) { return cookieHash(r) }

func checkActor(r *http.Request, user User) error {
	if r.Header.Get("X-HomeScore-User") != user.ID {
		return web.Error{Status: http.StatusPreconditionFailed, Message: "Sesja zmieniła się. Sprawdź konto i zapisz ponownie."}
	}
	return nil
}

func cookieHash(r *http.Request) ([]byte, bool) {
	cookie, err := r.Cookie(cookieName)
	if err != nil || len(cookie.Value) != 64 {
		return nil, false
	}
	digest := sha256.Sum256([]byte(cookie.Value))
	return digest[:], true
}

type credentialReader interface {
	QueryRowContext(context.Context, string, ...any) *sql.Row
}

// Recheck validates the same credential and actor against the write transaction.
func Recheck(r *http.Request, tx *sql.Tx) (User, error) {
	if r.Header.Get("Authorization") != "" {
		return authenticateBearer(r, tx)
	}
	user, err := authenticateSession(r, tx)
	if err != nil {
		return user, err
	}
	return user, checkActor(r, user)
}

func (s *Service) authenticate(r *http.Request) (User, error) {
	return authenticateSession(r, s.DB)
}

func authenticateSession(r *http.Request, db credentialReader) (User, error) {
	hash, ok := cookieHash(r)
	if !ok {
		return User{}, unauthorized
	}
	var user User
	err := db.QueryRowContext(r.Context(), `
		SELECT u.id, u.email, u.name, COALESCE(u.avatar_version,''), u.role, COALESCE(u.locale,'')
		FROM sessions s JOIN users u ON u.id=s.user_id WHERE u.active AND s.token_hash=? AND s.expires>?`,
		hash, time.Now().Unix()).Scan(&user.ID, &user.Email, &user.Name, &user.Avatar, &user.Role, &user.Locale)
	if errors.Is(err, sql.ErrNoRows) {
		return User{}, unauthorized
	}
	return user, err
}

func sessionOnly(handler web.Handler) web.Handler {
	return func(w http.ResponseWriter, r *http.Request) (any, error) {
		if r.Header.Get("Authorization") != "" {
			return nil, web.Error{Status: 403, Message: "Ta operacja wymaga sesji."}
		}
		return handler(w, r)
	}
}

// devLogin allows autologin only for a direct local request that did not opt out by logging out.
func (s *Service) devLogin(r *http.Request) bool {
	if !s.DevLogin || !loopback(r) {
		return false
	}
	skip, err := r.Cookie(devSkipCookie)
	return err != nil || skip.Value != "1"
}

// loopback accepts only direct local requests, so a forwarded public request cannot use dev login.
func loopback(r *http.Request) bool {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	ip := net.ParseIP(host)
	return err == nil && ip != nil && ip.IsLoopback() &&
		r.Header.Get("X-Forwarded-For") == "" && r.Header.Get("Forwarded") == "" && localHost(r.Host)
}

// localHost accepts only the loopback names, so a DNS-rebinding page cannot
// reach dev login through a hostname that resolves to 127.0.0.1.
func localHost(hostport string) bool {
	host, _, err := net.SplitHostPort(hostport)
	if err != nil {
		host = hostport
	}
	return host == "localhost" || host == "127.0.0.1"
}

// devSession signs in the owner for local development when the password is not at hand.
func (s *Service) devSession(w http.ResponseWriter, r *http.Request) (User, error) {
	var user User
	err := s.DB.QueryRowContext(r.Context(), `
		SELECT id, email, name, COALESCE(avatar_version,''), role, COALESCE(locale,'')
		FROM users WHERE active AND role='owner' LIMIT 1`).
		Scan(&user.ID, &user.Email, &user.Name, &user.Avatar, &user.Role, &user.Locale)
	if errors.Is(err, sql.ErrNoRows) {
		return User{}, unauthorized
	}
	if err != nil {
		return User{}, err
	}
	tx, err := s.DB.BeginTx(r.Context(), nil)
	if err != nil {
		return User{}, err
	}
	defer tx.Rollback()
	cookie, err := s.createSession(r, tx, user.ID, true)
	if err != nil {
		return User{}, err
	}
	if err := tx.Commit(); err != nil {
		return User{}, err
	}
	http.SetCookie(w, cookie)
	return user, nil
}

func (s *Service) session(w http.ResponseWriter, r *http.Request) (any, error) {
	var user User
	var err error
	if r.Header.Get("Authorization") != "" {
		user, err = s.bearer(r)
		if err != nil {
			return nil, err
		}
	} else {
		user, err = s.authenticate(r)
		if errors.Is(err, unauthorized) && s.devLogin(r) {
			// Without an owner there is nothing to sign in; keep the guest response for first-run setup.
			user, err = s.devSession(w, r)
			if err != nil && !errors.Is(err, unauthorized) {
				return nil, err
			}
		}
	}
	if errors.Is(err, unauthorized) {
		var setup bool
		err := s.DB.QueryRowContext(r.Context(), "SELECT NOT EXISTS(SELECT 1 FROM users)").Scan(&setup)
		if setup && err == nil {
			return map[string]any{"needsSetup": true, "expense_currencies": money.Currencies()}, nil
		}
		return map[string]bool{"needsSetup": setup}, err
	}
	if err != nil {
		return nil, err
	}
	var household, locale string
	if err := s.DB.QueryRowContext(r.Context(), "SELECT h.name, p.locale FROM households h JOIN household_preferences p ON p.id=1 WHERE h.id='home'").Scan(&household, &locale); err != nil {
		return nil, err
	}
	details := map[string]string{"id": "home", "name": household}
	if r.Header.Get("Authorization") == "" {
		if !supportedLocale(user.Locale) {
			user.Locale = ""
		}
		if !supportedLocale(locale) {
			locale = "pl"
		}
		details["locale"] = locale
	}
	return map[string]any{"user": user, "household": details}, nil
}

func (s *Service) setup(w http.ResponseWriter, r *http.Request) (any, error) {
	var input struct {
		accountInput
		Locale          json.RawMessage `json:"locale"`
		ExpenseCurrency *string         `json:"expense_currency"`
	}
	if err := web.Decode(w, r, &input); err != nil {
		return nil, err
	}
	if !web.Text(input.Household, 120) {
		return nil, web.BadRequest("Podaj nazwę gospodarstwa.")
	}
	locale, err := optionalLocale(input.Locale)
	if err != nil {
		return nil, err
	}
	closed := web.Error{Status: http.StatusConflict, Message: "Gospodarstwo zostało już skonfigurowane."}
	var exists bool
	if err := s.DB.QueryRowContext(r.Context(), "SELECT EXISTS(SELECT 1 FROM users)").Scan(&exists); err != nil {
		return nil, err
	}
	if exists {
		return nil, closed
	}
	user, hash, err := newAccount(input.accountInput, "owner")
	if err != nil {
		return nil, err
	}
	tx, err := s.DB.BeginTx(r.Context(), nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	result, err := tx.ExecContext(r.Context(), "INSERT INTO households VALUES ('home', ?) ON CONFLICT DO NOTHING", strings.TrimSpace(input.Household))
	if err != nil {
		return nil, err
	}
	if count, err := result.RowsAffected(); err != nil || count == 0 {
		if err != nil {
			return nil, err
		}
		return nil, closed
	}
	if locale != nil {
		if _, err := tx.ExecContext(r.Context(), "UPDATE household_preferences SET locale=? WHERE id=1", *locale); err != nil {
			return nil, err
		}
	}
	if input.ExpenseCurrency != nil {
		if _, ok := money.Currencies()[*input.ExpenseCurrency]; !ok {
			return nil, web.Error{Status: 400, Reason: "expense_currency", Message: "Nieobsługiwana waluta."}
		}
		if _, err := tx.ExecContext(r.Context(), "UPDATE household_preferences SET expense_currency=? WHERE id=1", *input.ExpenseCurrency); err != nil {
			return nil, err
		}
	}
	// Only first-run setup can identify untouched seed names without guessing.
	english := locale != nil && *locale == "en"
	if _, err := tx.ExecContext(r.Context(), `UPDATE categories SET system_name=1,
		name=CASE WHEN ? THEN CASE id WHEN 'cleaning' THEN 'Cleaning' WHEN 'cooking' THEN 'Cooking'
		WHEN 'pets' THEN 'Pets' WHEN 'other' THEN 'Other' END ELSE name END
		WHERE builtin AND id IN ('cleaning','cooking','pets','other')`, english); err != nil {
		return nil, err
	}

	if err := insertUser(r.Context(), tx, user, hash); err != nil {
		return nil, err
	}
	cookie, err := s.createSession(r, tx, user.ID, false)
	if err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	http.SetCookie(w, cookie)
	if s.DevLogin {
		http.SetCookie(w, &http.Cookie{Name: devSkipCookie, Value: "", Path: "/", MaxAge: -1})
	}
	return user, nil
}

func newAccount(input accountInput, role string) (User, []byte, error) {
	email := strings.ToLower(strings.TrimSpace(input.Email))
	address, err := mail.ParseAddress(email)
	if err != nil || address.Address != email || !web.Text(email, 254) {
		return User{}, nil, web.BadRequest("Podaj poprawny adres email.")
	}
	if !web.Text(input.Name, 120) || len([]rune(input.Password)) < 12 || len(input.Password) > 72 {
		return User{}, nil, web.BadRequest("Podaj imię i hasło o długości co najmniej 12 znaków i maksymalnie 72 bajtów.")
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(input.Password), passwordCost)
	return User{ID: rand.Text(), Email: email, Name: strings.TrimSpace(input.Name), Role: role}, hash, err
}

type executor interface {
	ExecContext(context.Context, string, ...any) (sql.Result, error)
}

func insertUser(ctx context.Context, db executor, user User, hash []byte) error {
	_, err := db.ExecContext(ctx, "INSERT INTO users (id,household,role,email,name,password_hash) VALUES (?,'home',?,?,?,?)", user.ID, user.Role, user.Email, user.Name, hash)
	return err
}

func (s *Service) cookie(r *http.Request, token string, maxAge int) *http.Cookie {
	return &http.Cookie{Name: cookieName, Value: token, Path: "/", HttpOnly: true, Secure: s.SecureCookies || r.TLS != nil, SameSite: http.SameSiteStrictMode, MaxAge: maxAge}
}

func (s *Service) createSession(r *http.Request, db executor, userID string, remember bool) (*http.Cookie, error) {
	token := hex.EncodeToString(randBytes())
	digest := sha256.Sum256([]byte(token))
	duration := 12 * time.Hour
	var maxAge int
	if remember {
		duration = 30 * 24 * time.Hour
		maxAge = int(duration.Seconds())
	}
	now := time.Now()
	if _, err := db.ExecContext(r.Context(), "DELETE FROM sessions WHERE expires<=?", now.Unix()); err != nil {
		return nil, err
	}
	_, err := db.ExecContext(r.Context(), "INSERT INTO sessions VALUES (?,?,?)", digest[:], userID, now.Add(duration).Unix())
	return s.cookie(r, token, maxAge), err
}

func randBytes() []byte {
	token := make([]byte, 32)
	rand.Read(token)
	return token
}

func (s *Service) login(w http.ResponseWriter, r *http.Request) (any, error) {
	var input credentials
	if err := web.Decode(w, r, &input); err != nil {
		return nil, err
	}
	invalid := web.Error{Status: http.StatusUnauthorized, Reason: "invalid_credentials", Message: "Sprawdź email i hasło."}
	if len(input.Password) > 72 || !web.Text(input.Email, 254) {
		return nil, invalid
	}
	if !s.allowLogin(time.Now()) {
		return nil, web.Error{Status: http.StatusTooManyRequests, Message: "Zbyt wiele prób logowania. Spróbuj za chwilę."}
	}
	var id string
	var hash []byte
	err := s.DB.QueryRowContext(r.Context(), "SELECT id,password_hash FROM users WHERE active AND email=?", strings.ToLower(strings.TrimSpace(input.Email))).Scan(&id, &hash)
	if errors.Is(err, sql.ErrNoRows) {
		// Match the cost of checking an existing account.
		hash = []byte("$2a$12$4r6DaWzYZ44ndWzTBrUsEeE.5LYWylsye6S70fw7qrPa7bn5D6fBq")
	} else if err != nil {
		return nil, err
	}
	if bcrypt.CompareHashAndPassword(hash, []byte(input.Password)) != nil || id == "" {
		return nil, invalid
	}
	tx, err := s.DB.BeginTx(r.Context(), nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	if previous, ok := cookieHash(r); ok {
		if _, err := tx.ExecContext(r.Context(), "DELETE FROM sessions WHERE token_hash=?", previous); err != nil {
			return nil, err
		}
	}
	// SQLite can store manually imported hashes as TEXT. Compare the verified bytes in the transaction.
	var valid bool
	if err := tx.QueryRowContext(r.Context(), `
		SELECT EXISTS(SELECT 1 FROM users WHERE id=? AND active AND CAST(password_hash AS BLOB)=?)`,
		id, hash).Scan(&valid); err != nil {
		return nil, err
	}
	if !valid {
		return nil, invalid
	}
	cookie, err := s.createSession(r, tx, id, input.Remember)
	if err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	http.SetCookie(w, cookie)
	if s.DevLogin {
		// Signing in again re-enables autologin after an earlier logout.
		http.SetCookie(w, &http.Cookie{Name: devSkipCookie, Value: "", Path: "/", MaxAge: -1})
	}
	return nil, nil
}

func (s *Service) allowLogin(now time.Time) bool {
	s.loginMutex.Lock()
	defer s.loginMutex.Unlock()
	const interval = 3 * time.Second
	next := now
	if s.loginAfter.After(next) {
		next = s.loginAfter
	}
	if next.Sub(now) >= 5*interval {
		return false
	}
	s.loginAfter = next.Add(interval)
	return true
}

func (s *Service) logout(w http.ResponseWriter, r *http.Request) (any, error) {
	user, err := s.authenticate(r)
	if err == nil {
		if err := checkActor(r, user); err != nil {
			return nil, err
		}
	} else if !errors.Is(err, unauthorized) {
		return nil, err
	}
	if hash, ok := cookieHash(r); ok {
		if _, err := s.DB.ExecContext(r.Context(), "DELETE FROM sessions WHERE token_hash=?", hash); err != nil {
			return nil, err
		}
	}
	http.SetCookie(w, s.cookie(r, "", -1))
	if s.DevLogin {
		// Keep an explicit logout meaningful while autologin is on.
		http.SetCookie(w, &http.Cookie{Name: devSkipCookie, Value: "1", Path: "/", HttpOnly: true,
			Secure: s.SecureCookies || r.TLS != nil, SameSite: http.SameSiteStrictMode, MaxAge: 12 * 60 * 60})
	}
	return nil, nil
}
