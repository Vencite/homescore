package auth

import (
	"database/sql"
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
		if len([]rune(input.Password)) < 12 || len(input.Password) > 72 {
			return nil, web.BadRequest("Podaj hasło o długości co najmniej 12 znaków i maksymalnie 72 bajtów.")
		}
		var err error
		hash, err = bcrypt.GenerateFromPassword([]byte(input.Password), passwordCost)
		if err != nil {
			return nil, err
		}
	}
	tx, err := s.DB.BeginTx(r.Context(), nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	var res sql.Result
	if deleting {
		res, err = tx.ExecContext(r.Context(), "UPDATE users SET active=0,email='',password_hash=X'',avatar=NULL,avatar_type=NULL,avatar_version=NULL WHERE active AND role='member' AND id=?", id)
	} else {
		res, err = tx.ExecContext(r.Context(), "UPDATE users SET password_hash=? WHERE active AND id=?", hash, id)
	}
	if err != nil {
		return nil, err
	}
	n, err := res.RowsAffected()
	if err != nil {
		return nil, err
	}
	if n != 1 {
		return nil, sql.ErrNoRows
	}
	if _, err = tx.ExecContext(r.Context(), "DELETE FROM sessions WHERE user_id=?", id); err != nil {
		return nil, err
	}
	if _, err = tx.ExecContext(r.Context(), "DELETE FROM api_tokens WHERE user_id=?", id); err != nil {
		return nil, err
	}
	return nil, tx.Commit()
}

func (s *Service) preferences(w http.ResponseWriter, r *http.Request) (any, error) {
	if Current(r).Role != "owner" {
		return nil, forbidden
	}
	var input struct {
		Category *string `json:"category"`
	}
	if err := web.Decode(w, r, &input); err != nil {
		return nil, err
	}
	if input.Category == nil {
		return nil, web.BadRequest("Wybierz kategorię lub wyłącz dodatkowy wynik.")
	}
	res, err := s.DB.ExecContext(r.Context(), `UPDATE household_preferences SET excluded_category=NULLIF(?,'') WHERE id=1 AND (?='' OR EXISTS(SELECT 1 FROM categories WHERE id=? AND is_active AND NOT deleted))`, *input.Category, *input.Category, *input.Category)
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
