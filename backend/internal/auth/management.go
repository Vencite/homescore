package auth

import (
	"context"
	"database/sql"
	"encoding/json"
	"net/http"

	"golang.org/x/crypto/bcrypt"
	"homescore/internal/web"
)

var forbidden = web.Error{Status: http.StatusForbidden, Message: "Ta zmiana wymaga konta administratora."}

func (s *Service) manageMember(w http.ResponseWriter, r *http.Request) (any, error) {
	if Current(r).Role != "owner" {
		return nil, forbidden
	}
	id := r.PathValue("id")
	deleting := r.Method == http.MethodDelete
	if deleting && id == Current(r).ID {
		return nil, web.BadRequest("Konto administratora musi pozostać aktywne.")
	}
	var hash []byte
	if !deleting {
		var input struct {
			Password string `json:"password"`
		}
		if err := web.Decode(w, r, &input); err != nil {
			return nil, err
		}
		var err error
		hash, err = passwordHash(input.Password)
		if err != nil {
			return nil, err
		}
	}
	tx, err := s.DB.BeginTx(r.Context(), nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	if err := changeAccess(r.Context(), tx, id, hash, deleting); err != nil {
		return nil, err
	}
	return nil, tx.Commit()
}

func passwordHash(password string) ([]byte, error) {
	if len([]rune(password)) < 12 || len(password) > 72 {
		return nil, web.BadRequest("Podaj hasło o długości co najmniej 12 znaków i maksymalnie 72 bajtów.")
	}
	return bcrypt.GenerateFromPassword([]byte(password), passwordCost)
}

func changeAccess(ctx context.Context, tx *sql.Tx, id string, hash []byte, deleting bool) error {
	var res sql.Result
	var err error
	if deleting {
		res, err = tx.ExecContext(ctx, "UPDATE users SET active=0,email='',password_hash=X'',avatar=NULL,avatar_type=NULL,avatar_version=NULL WHERE active AND role='member' AND id=?", id)
	} else {
		res, err = tx.ExecContext(ctx, "UPDATE users SET password_hash=? WHERE active AND id=?", hash, id)
	}
	if err != nil {
		return err
	}
	n, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if n != 1 {
		return sql.ErrNoRows
	}
	if _, err = tx.ExecContext(ctx, "DELETE FROM sessions WHERE user_id=?", id); err != nil {
		return err
	}
	if _, err = tx.ExecContext(ctx, "DELETE FROM api_tokens WHERE user_id=?", id); err != nil {
		return err
	}
	return nil
}

func (s *Service) preferences(w http.ResponseWriter, r *http.Request) (any, error) {
	if Current(r).Role != "owner" {
		return nil, forbidden
	}
	var input struct {
		Category *string         `json:"category"`
		Locale   json.RawMessage `json:"locale"`
	}
	if err := web.Decode(w, r, &input); err != nil {
		return nil, err
	}
	locale, err := optionalLocale(input.Locale)
	if err != nil {
		return nil, err
	}
	if input.Category == nil && locale == nil {
		return nil, web.BadRequest("Wybierz kategorię lub wyłącz dodatkowy wynik.")
	}
	res, err := s.DB.ExecContext(r.Context(), `UPDATE household_preferences
		SET excluded_category=CASE WHEN ? IS NULL THEN excluded_category ELSE NULLIF(?,'') END,
		    locale=COALESCE(?,locale)
		WHERE id=1 AND (? IS NULL OR ?='' OR EXISTS(SELECT 1 FROM categories WHERE id=? AND is_active AND NOT deleted))`,
		input.Category, input.Category, locale, input.Category, input.Category, input.Category)
	if err != nil {
		return nil, err
	}
	n, err := res.RowsAffected()
	if err != nil {
		return nil, err
	}
	if n != 1 {
		return nil, web.BadRequest("Ta kategoria jest niedostępna.")
	}
	return nil, nil
}

var invalidLocale = web.Error{Status: http.StatusBadRequest, Code: "invalid_request", Reason: "invalid_locale", Message: "Wybierz obsługiwany język."}

func supportedLocale(locale string) bool { return locale == "pl" || locale == "en" }

func optionalLocale(raw json.RawMessage) (*string, error) {
	if len(raw) == 0 {
		return nil, nil
	}
	var value string
	if err := json.Unmarshal(raw, &value); err != nil || !supportedLocale(value) {
		return nil, invalidLocale
	}
	return &value, nil
}

func (s *Service) profileLocale(w http.ResponseWriter, r *http.Request) (any, error) {
	var input struct {
		Locale *string `json:"locale"`
	}
	if err := web.Decode(w, r, &input); err != nil {
		return nil, err
	}
	if input.Locale == nil || (*input.Locale != "" && !supportedLocale(*input.Locale)) {
		return nil, invalidLocale
	}
	_, err := s.DB.ExecContext(r.Context(), "UPDATE users SET locale=NULLIF(?,'') WHERE id=? AND active", *input.Locale, Current(r).ID)
	return nil, err
}
