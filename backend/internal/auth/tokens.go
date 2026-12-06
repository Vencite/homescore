package auth

import (
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/http"
	"slices"
	"strings"
	"time"

	"homescore/internal/web"
)

const tokenFields = `json_object('id',id,'name',name,'scopes',json(scopes),'issued',issued,'expires',expires)`

func (s *Service) apiToken(w http.ResponseWriter, r *http.Request) (any, error) {
	ctx, user := r.Context(), Current(r).ID
	switch r.Method {
	case http.MethodGet:
		return web.List(s.DB.QueryContext(ctx, "SELECT "+tokenFields+" FROM api_tokens WHERE user_id=? ORDER BY issued DESC,id", user))
	case http.MethodDelete:
		result, err := s.DB.ExecContext(ctx, "DELETE FROM api_tokens WHERE user_id=? AND id=?", user, r.PathValue("id"))
		if err != nil {
			return nil, err
		}
		count, err := result.RowsAffected()
		if err == nil && count == 0 {
			return nil, sql.ErrNoRows
		}
		return nil, err
	}
	var input struct {
		Name    string   `json:"name"`
		Scopes  []string `json:"scopes"`
		Expires string   `json:"expires"`
	}
	if err := web.Decode(w, r, &input); err != nil {
		return nil, err
	}
	if !web.Text(input.Name, 80) {
		return nil, web.BadRequest("Podaj nazwę tokenu (maks. 80 znaków).")
	}
	scopes := []string{"read"}
	for _, scope := range input.Scopes {
		switch scope {
		case "read", "completions:write", "catalog:write", "goals:write", "reminders:read", "reminders:write", "expenses:read", "expenses:write":
			if !slices.Contains(scopes, scope) {
				scopes = append(scopes, scope)
			}
		default:
			return nil, web.BadRequest("Nieznany zakres tokenu.")
		}
	}
	if slices.Contains(scopes, "expenses:write") && !slices.Contains(scopes, "expenses:read") {
		return nil, web.BadRequest("Zapis wydatków wymaga odczytu wydatków.")
	}
	var expiry any
	if input.Expires != "" {
		date, err := time.Parse(time.RFC3339, input.Expires)
		if err != nil || !date.After(time.Now()) {
			return nil, web.BadRequest("Podaj przyszły termin wygaśnięcia w formacie RFC 3339.")
		}
		expiry = date.UTC().Format(time.RFC3339)
	}
	packed, err := json.Marshal(scopes)
	if err != nil {
		return nil, err
	}
	sessionHash, _ := cookieHash(r)
	raw, id := hex.EncodeToString(randBytes()), rand.Text()
	digest := sha256.Sum256([]byte(raw))
	result, err := s.DB.ExecContext(ctx, `INSERT INTO api_tokens(id,user_id,name,digest,scopes,expires)
 SELECT ?,id,?,?,?,? FROM users WHERE id=? AND active
 AND EXISTS(SELECT 1 FROM sessions WHERE user_id=users.id AND token_hash=? AND expires>?)`, id, strings.TrimSpace(input.Name), digest[:], string(packed), expiry, user, sessionHash, time.Now().Unix())
	if err != nil {
		return nil, err
	}
	count, err := result.RowsAffected()
	if err != nil {
		return nil, err
	}
	if count == 0 {
		return nil, unauthorized
	}
	return web.One(s.DB.QueryRowContext(ctx, "SELECT json_set("+tokenFields+",'$.token',?) FROM api_tokens WHERE id=?", raw, id))
}

func (s *Service) bearer(r *http.Request) (User, error) {
	return authenticateBearer(r, s.DB)
}

func authenticateBearer(r *http.Request, db credentialReader) (User, error) {
	scheme, raw, ok := strings.Cut(r.Header.Get("Authorization"), " ")
	if !ok || !strings.EqualFold(scheme, "Bearer") || len(raw) != 64 {
		return User{}, unauthorized
	}
	digest := sha256.Sum256([]byte(raw))
	var user User
	var packed string
	err := db.QueryRowContext(r.Context(), `SELECT u.id,u.name,u.role,t.scopes FROM api_tokens t JOIN users u ON u.id=t.user_id
 WHERE t.digest=? AND u.active AND (t.expires IS NULL OR t.expires>?)`, digest[:], time.Now().UTC().Format(time.RFC3339)).Scan(&user.ID, &user.Name, &user.Role, &packed)
	if errors.Is(err, sql.ErrNoRows) {
		return User{}, unauthorized
	}
	if err != nil {
		return User{}, err
	}
	if actor := r.Header.Get("X-HomeScore-User"); actor != "" && actor != user.ID {
		return User{}, forbidden
	}
	required := tokenScope(r.Pattern)
	var scopes []string
	if err := json.Unmarshal([]byte(packed), &scopes); err != nil {
		return User{}, err
	}
	if required == "" || !slices.Contains(scopes, required) || required == "expenses:write" && !slices.Contains(scopes, "expenses:read") {
		return User{}, web.Error{Status: 403, Message: "Token nie ma dostępu do tej operacji."}
	}
	user.tokenScopes = scopes
	return user, nil
}

func AllowsScope(r *http.Request, scope string) bool {
	return r.Header.Get("Authorization") == "" || slices.Contains(Current(r).tokenScopes, scope)
}

func tokenScope(pattern string) string {
	switch pattern {
	case "GET /api/expenses", "GET /api/expenses/{id}", "GET /api/expenses/summary", "GET /api/expense-categories", "GET /api/expenses/currency", "GET /api/expenses/csv/export", "GET /api/expenses/csv/template":
		return "expenses:read"
	case "POST /api/expenses", "PATCH /api/expenses/{id}", "DELETE /api/expenses/{id}", "POST /api/expense-categories", "PATCH /api/expense-categories/{id}", "DELETE /api/expense-categories/{id}", "POST /api/expenses/csv/preview", "POST /api/expenses/csv/import":
		return "expenses:write"
	case "GET /api/reminders", "GET /api/reminders/{id}":
		return "reminders:read"
	case "POST /api/reminders", "PATCH /api/reminders/{id}", "POST /api/reminders/{id}/resolve", "POST /api/reminders/{id}/cancel":
		return "reminders:write"
	case "GET /api/catalog/workload", "GET /api/session", "GET /api/tasks/csv", "GET /api/tasks", "GET /api/tasks/{id}", "GET /api/categories", "GET /api/categories/{id}",
		"GET /api/rooms", "GET /api/rooms/{id}", "GET /api/recommendations", "GET /api/scores", "GET /api/weekly-goals/{week}",
		"GET /api/completions", "GET /api/completions/{id}":
		return "read"
	case "POST /api/completions", "PATCH /api/completions/{id}", "DELETE /api/completions/{id}":
		return "completions:write"
	case "POST /api/tasks/csv/preview", "POST /api/tasks/csv/import", "POST /api/tasks", "PATCH /api/tasks/{id}", "DELETE /api/tasks/{id}", "DELETE /api/rooms/{id}", "POST /api/categories", "PATCH /api/categories/{id}", "DELETE /api/categories/{id}", "POST /api/rooms", "PATCH /api/rooms/{id}":
		return "catalog:write"
	case "PUT /api/weekly-goals/{week}":
		return "goals:write"
	default:
		return ""
	}
}
