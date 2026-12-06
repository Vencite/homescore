package expenses

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"homescore/internal/money"
	"homescore/internal/web"
)

type filters struct {
	from, to, payer, participant, category, q string
}

func readFilters(query url.Values) (filters, error) {
	f := filters{query.Get("dateFrom"), query.Get("dateTo"), query.Get("payer"), query.Get("participant"), query.Get("category"), strings.TrimSpace(query.Get("q"))}
	if f.from != "" && !validDate(f.from) || f.to != "" && !validDate(f.to) || f.to != "" && f.from > f.to || len([]rune(f.q)) > 160 || len(f.payer) > 128 || len(f.participant) > 128 || len(f.category) > 128 {
		return f, invalid("filters")
	}
	return f, nil
}

func (f filters) where() (string, []any) {
	where := "e.household=?"
	args := []any{household}
	for _, part := range []struct{ condition, value string }{
		{"e.date>=?", f.from}, {"e.date<=?", f.to}, {"e.payer_id=?", f.payer},
		{"EXISTS(SELECT 1 FROM expense_allocations a WHERE a.expense_id=e.id AND a.member_id=?)", f.participant},
		{"instr(lower(e.title),lower(?))>0", f.q},
	} {
		if part.value != "" {
			where += " AND " + part.condition
			args = append(args, part.value)
		}
	}
	if f.category == "-" {
		where += " AND e.category_id IS NULL"
	} else if f.category != "" {
		where += " AND e.category_id=?"
		args = append(args, f.category)
	}
	return where, args
}

const ordering = " ORDER BY e.date DESC,e.created DESC,e.id DESC"

type cursor struct{ Date, Created, ID string }

func (s Service) list(_ http.ResponseWriter, r *http.Request) (any, error) {
	query := r.URL.Query()
	f, err := readFilters(query)
	if err != nil {
		return nil, err
	}
	limit := 50
	if raw := query.Get("limit"); raw != "" {
		limit, err = strconv.Atoi(raw)
		if err != nil || limit < 1 || limit > 100 {
			return nil, invalid("filters")
		}
	}
	where, args := f.where()
	if raw := query.Get("before"); raw != "" {
		if len(raw) > 512 {
			return nil, invalid("filters")
		}
		data, decodeErr := base64.RawURLEncoding.DecodeString(raw)
		var c cursor
		if decodeErr != nil || json.Unmarshal(data, &c) != nil || !validDate(c.Date) || !web.Text(c.ID, 128) {
			return nil, invalid("filters")
		}
		if _, err := time.Parse(time.RFC3339Nano, c.Created); err != nil {
			return nil, invalid("filters")
		}
		where += " AND (e.date,e.created,e.id)<(?,?,?)"
		args = append(args, c.Date, c.Created, c.ID)
	}
	items, err := web.List(s.DB.QueryContext(r.Context(), "SELECT "+expenseJSON+" FROM expenses e WHERE "+where+ordering+" LIMIT ?", append(args, limit+1)...))
	if err != nil {
		return nil, err
	}
	next := ""
	if len(items) > limit {
		var item expense
		if err = json.Unmarshal(items[limit-1], &item); err != nil {
			return nil, err
		}
		data, _ := json.Marshal(cursor{item.Date, item.Created, item.ID})
		next = base64.RawURLEncoding.EncodeToString(data)
		items = items[:limit]
	}
	return map[string]any{"items": items, "next": next}, nil
}

type memberTotal struct {
	Member    string `json:"member_id"`
	Paid      int64  `json:"paid_minor"`
	Allocated int64  `json:"allocated_minor"`
}
type categoryTotal struct {
	Category string `json:"category_id"`
	Amount   int64  `json:"amount_minor"`
}

func collect[T any](rows *sql.Rows, err error, scan func(*sql.Rows, *T) error) ([]T, error) {
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := []T{}
	for rows.Next() {
		var item T
		if err = scan(rows, &item); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

func (s Service) summary(_ http.ResponseWriter, r *http.Request) (any, error) {
	f, err := readFilters(r.URL.Query())
	if err != nil {
		return nil, err
	}
	ctx := r.Context()
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	where, args := f.where()
	var total int64
	if err = tx.QueryRowContext(ctx, "SELECT COALESCE(SUM(e.amount_minor),0) FROM expenses e WHERE "+where, args...).Scan(&total); err != nil {
		return nil, err
	}
	rows, err := tx.QueryContext(ctx, `WITH matching AS (SELECT id,payer_id,amount_minor FROM expenses e WHERE `+where+`)
 SELECT member,SUM(paid),SUM(allocated) FROM (
 SELECT payer_id AS member,amount_minor AS paid,0 AS allocated FROM matching UNION ALL
 SELECT a.member_id,0,a.amount_minor FROM expense_allocations a JOIN matching m ON m.id=a.expense_id
 ) GROUP BY member ORDER BY member`, args...)
	members, err := collect(rows, err, func(r *sql.Rows, m *memberTotal) error { return r.Scan(&m.Member, &m.Paid, &m.Allocated) })
	if err != nil {
		return nil, err
	}
	rows, err = tx.QueryContext(ctx, `SELECT COALESCE(category_id,''),SUM(amount_minor) FROM expenses e WHERE `+where+` GROUP BY category_id ORDER BY SUM(amount_minor) DESC,category_id`, args...)
	categories, err := collect(rows, err, func(r *sql.Rows, m *categoryTotal) error { return r.Scan(&m.Category, &m.Amount) })
	if err != nil {
		return nil, err
	}
	var previous *int64
	var previousMonth string
	if month, err := time.Parse(time.DateOnly, f.from); err == nil && month.Day() == 1 && f.to == month.AddDate(0, 1, -1).Format(time.DateOnly) && month.Year() > 1 {
		f.from = month.AddDate(0, -1, 0).Format(time.DateOnly)
		f.to = month.AddDate(0, 0, -1).Format(time.DateOnly)
		pwhere, pargs := f.where()
		var subtotal int64
		if err := tx.QueryRowContext(ctx, "SELECT COALESCE(SUM(amount_minor),0) FROM expenses e WHERE "+pwhere, pargs...).Scan(&subtotal); err != nil {
			return nil, err
		}
		previous = &subtotal
		previousMonth = f.from
	}
	return map[string]any{"total_minor": total, "previous_total_minor": previous, "previous_month": previousMonth, "members": members, "categories": categories}, tx.Commit()
}

func (s Service) currency(_ http.ResponseWriter, r *http.Request) (any, error) {
	ctx := r.Context()
	var code string
	var locked bool
	if err := s.DB.QueryRowContext(ctx, "SELECT expense_currency,expense_currency_locked FROM household_preferences WHERE id=1").Scan(&code, &locked); err != nil {
		return nil, err
	}
	members, err := web.List(s.DB.QueryContext(ctx, `SELECT json_object('id',id,'name',name,'active',json(CASE active WHEN 1 THEN 'true' ELSE 'false' END)) FROM users WHERE household=? ORDER BY name,id`, household))
	if err != nil {
		return nil, err
	}
	codes := money.Currencies()
	return map[string]any{"currency": code, "exponent": codes[code], "locked": locked, "supported": codes, "today": s.today(), "members": members}, nil
}

func (s Service) setCurrency(w http.ResponseWriter, r *http.Request) (any, error) {
	var in struct {
		Currency string `json:"currency"`
	}
	if err := web.Decode(w, r, &in); err != nil {
		return nil, err
	}
	if _, ok := money.Currencies()[in.Currency]; !ok {
		return nil, invalid("currency")
	}
	result, err := s.DB.ExecContext(r.Context(), `UPDATE household_preferences SET expense_currency=? WHERE id=1 AND (expense_currency_locked=0 OR expense_currency=?)`, in.Currency, in.Currency)
	if err != nil {
		return nil, err
	}
	count, err := result.RowsAffected()
	if err != nil {
		return nil, err
	}
	if count == 0 {
		return nil, conflict("expense_currency_locked")
	}
	return s.currency(w, r)
}

const categoryJSON = `json_object('id',id,'name',name,'active',json(CASE active WHEN 1 THEN 'true' ELSE 'false' END))`

func (s Service) categories(_ http.ResponseWriter, r *http.Request) (any, error) {
	return web.List(s.DB.QueryContext(r.Context(), "SELECT "+categoryJSON+" FROM expense_categories WHERE household=? ORDER BY active DESC,name,id", household))
}

func (s Service) category(w http.ResponseWriter, r *http.Request) (any, error) {
	id := r.PathValue("id")
	ctx := r.Context()
	var name string
	if r.Method != http.MethodDelete {
		var in struct {
			Name string `json:"name"`
		}
		if err := web.Decode(w, r, &in); err != nil {
			return nil, err
		}
		name = strings.TrimSpace(strings.ReplaceAll(in.Name, "\r\n", "\n"))
		if !web.Text(name, 120) {
			return nil, invalid("category")
		}
	}
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	if id == "" {
		id = rand.Text()
		_, err = tx.ExecContext(ctx, "INSERT INTO expense_categories(id,household,name) VALUES(?,?,?)", id, household, name)
	} else if r.Method == http.MethodDelete {
		var result sql.Result
		result, err = tx.ExecContext(ctx, "UPDATE expense_categories SET active=0 WHERE household=? AND id=?", household, id)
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
		return nil, tx.Commit()
	} else {
		_, err = tx.ExecContext(ctx, "UPDATE expense_categories SET name=? WHERE household=? AND id=?", name, household, id)
	}
	if err != nil {
		return nil, err
	}
	item, err := web.One(tx.QueryRowContext(ctx, "SELECT "+categoryJSON+" FROM expense_categories WHERE household=? AND id=?", household, id))
	if err != nil {
		return nil, err
	}
	return item, tx.Commit()
}

func currentCurrency(ctx context.Context, db reader) (string, int, error) {
	var currency string
	err := db.QueryRowContext(ctx, "SELECT expense_currency FROM household_preferences WHERE id=1").Scan(&currency)
	return currency, money.Currencies()[currency], err
}
