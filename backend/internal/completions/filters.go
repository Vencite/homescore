package completions

import (
	"net/http"

	"homescore/internal/web"
)

// Use the most recent snapshot for each ID, including references removed from the live catalogue.
func (s Service) filters(_ http.ResponseWriter, r *http.Request) (any, error) {
	return web.One(s.DB.QueryRowContext(r.Context(), `
		WITH rooms AS (
			SELECT room AS id,room_name AS name,room_icon AS icon,
				row_number() OVER (PARTITION BY room ORDER BY completed_at DESC,created DESC,rowid DESC) AS position
			FROM completions WHERE room IS NOT NULL
		), categories AS (
			SELECT category AS id,category_name AS name,category_kind AS kind,
				row_number() OVER (PARTITION BY category ORDER BY completed_at DESC,created DESC,rowid DESC) AS position
			FROM completions
		)
		SELECT json_object(
			'rooms', (SELECT json_group_array(json_object('id',id,'name',name,'icon',icon) ORDER BY name,id) FROM rooms WHERE position=1),
			'categories', (SELECT json_group_array(json_object('id',id,'name',name,'kind',kind) ORDER BY name,id) FROM categories WHERE position=1)
		)`))
}
