package auth

import (
	"crypto/rand"
	"database/sql"
	"errors"
	"io"
	"net/http"
	"strings"

	"homescore/internal/web"
)

func (s *Service) members(_ http.ResponseWriter, r *http.Request) (any, error) {
	return web.List(s.DB.QueryContext(r.Context(), `
		SELECT json_object('id',id,'user',id,'role',role,'household','home','active',json('true'),
			'expand',json_object('user',json_object('id',id,'email',email,'name',name,'role',role,'avatar',avatar_version)))
		FROM users WHERE active ORDER BY CASE role WHEN 'owner' THEN 0 ELSE 1 END`))
}

func (s *Service) addMember(w http.ResponseWriter, r *http.Request) (any, error) {
	if Current(r).Role != "owner" {
		return nil, web.Error{Status: http.StatusForbidden, Message: "Tylko administrator może dodać domownika."}
	}
	var input accountInput
	if err := web.Decode(w, r, &input); err != nil {
		return nil, err
	}
	user, hash, err := newAccount(input, "member")
	if err != nil {
		return nil, err
	}
	err = insertUser(r.Context(), s.DB, user, hash)
	return user, err
}

func (s *Service) profile(w http.ResponseWriter, r *http.Request) (any, error) {
	id := Current(r).ID
	if target := r.PathValue("id"); target != "" && target != id {
		if Current(r).Role != "owner" {
			return nil, forbidden
		}
		var member string
		if err := s.DB.QueryRowContext(r.Context(), "SELECT id FROM users WHERE id=? AND role='member' AND active", target).Scan(&member); err != nil {
			return nil, err
		}
		id = member
	}
	const maxAvatar = 5 << 20
	r.Body = http.MaxBytesReader(w, r.Body, maxAvatar+(64<<10))
	if err := r.ParseMultipartForm(maxAvatar + (64 << 10)); err != nil {
		return nil, web.BadRequest("Nieprawidłowy formularz lub plik większy niż 5 MB.")
	}
	defer r.MultipartForm.RemoveAll()
	name := strings.TrimSpace(r.PostFormValue("name"))
	if !web.Text(name, 120) {
		return nil, web.BadRequest("Podaj imię, maksymalnie 120 znaków.")
	}
	file, _, err := r.FormFile("avatar")
	if errors.Is(err, http.ErrMissingFile) {
		_, err = s.DB.ExecContext(r.Context(), "UPDATE users SET name=? WHERE active AND id=?", name, id)
		return nil, err
	}
	if err != nil {
		return nil, web.BadRequest("Nieprawidłowy plik awatara.")
	}
	defer file.Close()
	image, err := io.ReadAll(io.LimitReader(file, maxAvatar+1))
	if err != nil || len(image) > maxAvatar {
		return nil, web.BadRequest("Maksymalny rozmiar awatara to 5 MB.")
	}
	kind := http.DetectContentType(image)
	if kind != "image/png" && kind != "image/jpeg" && kind != "image/webp" {
		return nil, web.BadRequest("Dozwolone formaty awatara to PNG, JPEG i WebP.")
	}
	_, err = s.DB.ExecContext(r.Context(), "UPDATE users SET name=?,avatar=?,avatar_type=?,avatar_version=? WHERE active AND id=?", name, image, kind, rand.Text(), id)
	return nil, err
}

func (s *Service) avatar(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if r.Header.Get("Authorization") != "" {
		web.WriteError(w, forbidden)
		return
	}
	if _, err := s.authenticate(r); err != nil {
		web.WriteError(w, unauthorized)
		return
	}
	var image []byte
	var kind string
	err := s.DB.QueryRowContext(r.Context(), "SELECT avatar,avatar_type FROM users WHERE id=? AND avatar_version=?", r.PathValue("id"), r.PathValue("version")).Scan(&image, &kind)
	if errors.Is(err, sql.ErrNoRows) {
		web.WriteError(w, web.Error{Status: 404, Message: "Nie znaleziono awatara."})
		return
	}
	if err != nil {
		web.WriteError(w, web.Error{Status: 500, Message: "Nie udało się odczytać awatara."})
		return
	}
	w.Header().Set("Content-Type", kind)
	w.Write(image)
}
