package tasks

import (
	"crypto/rand"
	"database/sql"
	"net/http"
	"strings"

	"homescore/internal/web"
)

type referenceInput struct {
	Name      *string `json:"name"`
	Kind      *string `json:"kind"`
	Icon      *string `json:"icon"`
	SortOrder *int    `json:"sort_order"`
	Active    *bool   `json:"is_active"`
}

func (s Service) registerReferences(mux web.Router, require func(web.Handler) http.Handler) {
	mux.Handle("DELETE /api/categories/{id}", require(s.deleteCategory))
	for table, extra := range map[string]string{"rooms": "icon", "categories": "kind"} {
		// Table and column names are selected here, independently of request data.
		fields := "json_object('id',id,'name',name,'sort_order',sort_order,'is_active',json(CASE is_active WHEN 1 THEN 'true' ELSE 'false' END),'" + extra + "'," + extra + ")"
		updateWhere := " WHERE id=?"
		listWhere := " WHERE (? OR is_active)"
		if table == "categories" {
			fields = strings.TrimSuffix(fields, ")") + ",'icon',icon,'builtin',json(CASE builtin WHEN 1 THEN 'true' ELSE 'false' END),'system_name',json(CASE system_name WHEN 1 THEN 'true' ELSE 'false' END))"
			updateWhere += " AND NOT deleted"
			listWhere += " AND NOT deleted"
		}
		mux.Handle("GET /api/"+table, require(func(_ http.ResponseWriter, r *http.Request) (any, error) {
			return web.List(s.DB.QueryContext(r.Context(), "SELECT "+fields+" FROM "+table+listWhere+" ORDER BY is_active DESC,sort_order,name,id", r.URL.Query().Get("all") == "true"))
		}))
		mux.Handle("GET /api/"+table+"/{id}", require(func(_ http.ResponseWriter, r *http.Request) (any, error) {
			return web.One(s.DB.QueryRowContext(r.Context(), "SELECT "+fields+" FROM "+table+listWhere+" AND id=?", r.URL.Query().Get("all") == "true", r.PathValue("id")))
		}))
		save := require(func(w http.ResponseWriter, r *http.Request) (any, error) {
			var input referenceInput
			if err := web.Decode(w, r, &input); err != nil {
				return nil, err
			}
			if input.Name != nil {
				*input.Name = strings.TrimSpace(*input.Name)
			}
			value := input.Icon
			if extra == "kind" {
				value = input.Kind
			}
			if (value != nil && len(*value) > 120) || (input.Icon != nil && len(*input.Icon) > 64) {
				return nil, web.BadRequest("Nieprawidłowa ikona lub rodzaj kategorii.")
			}
			ctx := r.Context()
			id := r.PathValue("id")
			if id == "" {
				id = rand.Text()
				if input.Name == nil || (extra == "kind" && value == nil) {
					return nil, web.BadRequest("Uzupełnij nazwę i rodzaj kategorii.")
				}
				query := "INSERT INTO rooms (id,name,icon,sort_order,is_active) VALUES (?,?,COALESCE(?,''),COALESCE(?,0),COALESCE(?,1))"
				args := []any{id, input.Name, input.Icon, input.SortOrder, input.Active}
				if table == "categories" {
					query = "INSERT INTO categories(id,name,kind,sort_order,is_active,icon) VALUES (?,?,?,COALESCE(?,0),COALESCE(?,1),COALESCE(?,''))"
					args = []any{id, input.Name, input.Kind, input.SortOrder, input.Active, input.Icon}
				}
				_, err := s.DB.ExecContext(ctx, query, args...)
				if err != nil {
					return nil, err
				}
			} else {
				query := "UPDATE " + table + " SET name=COALESCE(?,name)," + extra + "=COALESCE(?," + extra + "),sort_order=COALESCE(?,sort_order),is_active=COALESCE(?,is_active)"
				args := []any{input.Name, value, input.SortOrder, input.Active}
				if table == "categories" {
					query = "UPDATE categories SET name=COALESCE(?,name),kind=CASE WHEN builtin THEN kind ELSE COALESCE(?,kind) END,sort_order=COALESCE(?,sort_order),is_active=CASE WHEN id='other' THEN 1 ELSE COALESCE(?,is_active) END,icon=COALESCE(?,icon),system_name=CASE WHEN ? IS NULL THEN system_name ELSE 0 END"
					args = append(args, input.Icon, input.Name)
				}
				result, err := s.DB.ExecContext(ctx, query+updateWhere, append(args, id)...)
				if err != nil {
					return nil, err
				}
				count, err := result.RowsAffected()
				if err != nil {
					return nil, err
				}
				if count == 0 {
					return nil, sql.ErrNoRows
				}
			}
			return web.One(s.DB.QueryRowContext(ctx, "SELECT "+fields+" FROM "+table+" WHERE id=?", id))
		})
		mux.Handle("POST /api/"+table, save)
		mux.Handle("PATCH /api/"+table+"/{id}", save)
	}
}

func (s Service) deleteCategory(_ http.ResponseWriter, r *http.Request) (any, error) {
	ctx, id := r.Context(), r.PathValue("id")
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	res, err := tx.ExecContext(ctx, "UPDATE categories SET deleted=1,is_active=0 WHERE id=? AND id!='other' AND NOT deleted", id)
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
	if _, err = tx.ExecContext(ctx, "UPDATE tasks SET category='other' WHERE category=?", id); err != nil {
		return nil, err
	}
	if _, err = tx.ExecContext(ctx, "UPDATE household_preferences SET excluded_category=NULL WHERE excluded_category=?", id); err != nil {
		return nil, err
	}
	return nil, tx.Commit()
}
