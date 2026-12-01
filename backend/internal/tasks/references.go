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

func (s Service) registerReferences(mux *http.ServeMux, require func(web.Handler) http.Handler) {
	for table, extra := range map[string]string{"rooms": "icon", "categories": "kind"} {
		// Table and column names are selected here, independently of request data.
		fields := "json_object('id',id,'name',name,'sort_order',sort_order,'is_active',json(CASE is_active WHEN 1 THEN 'true' ELSE 'false' END),'" + extra + "'," + extra + ")"
		updateWhere := " WHERE id=?"
		if table == "categories" {
			fields = strings.TrimSuffix(fields, ")") + ",'builtin',json(CASE builtin WHEN 1 THEN 'true' ELSE 'false' END))"
			updateWhere += " AND NOT builtin"
		}
		mux.Handle("GET /api/"+table, require(func(_ http.ResponseWriter, r *http.Request) (any, error) {
			return web.List(s.DB.QueryContext(r.Context(), "SELECT "+fields+" FROM "+table+" WHERE (? OR is_active) ORDER BY is_active DESC,sort_order,name,id", r.URL.Query().Get("all") == "true"))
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
			if value != nil && len(*value) > 120 {
				return nil, web.BadRequest("Nieprawidłowa ikona lub rodzaj kategorii.")
			}
			ctx := r.Context()
			id := r.PathValue("id")
			if id == "" {
				id = rand.Text()
				if input.Name == nil || (extra == "kind" && value == nil) {
					return nil, web.BadRequest("Uzupełnij nazwę i rodzaj kategorii.")
				}
				_, err := s.DB.ExecContext(ctx, "INSERT INTO "+table+" (id,name,"+extra+",sort_order,is_active) VALUES (?,?,COALESCE(?,''),COALESCE(?,0),COALESCE(?,1))", id, input.Name, value, input.SortOrder, input.Active)
				if err != nil {
					return nil, err
				}
			} else {
				result, err := s.DB.ExecContext(ctx, "UPDATE "+table+" SET name=COALESCE(?,name),"+extra+"=COALESCE(?,"+extra+"),sort_order=COALESCE(?,sort_order),is_active=COALESCE(?,is_active)"+updateWhere, input.Name, value, input.SortOrder, input.Active, id)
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
