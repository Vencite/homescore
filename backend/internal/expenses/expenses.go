package expenses

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"homescore/internal/auth"
	"homescore/internal/money"
	"homescore/internal/web"
)

const household = "home"

type Service struct {
	DB       *sql.DB
	Location *time.Location
}

func (s Service) Register(mux web.Router, session *auth.Service) {
	mux.Handle("GET /api/expenses", session.Require(s.list))
	mux.Handle("POST /api/expenses", session.Require(s.save))
	mux.Handle("GET /api/expenses/{id}", session.Require(s.detail))
	mux.Handle("PATCH /api/expenses/{id}", session.Require(s.save))
	mux.Handle("DELETE /api/expenses/{id}", session.Require(s.remove))
	mux.Handle("GET /api/expenses/summary", session.Require(s.summary))
	mux.Handle("GET /api/expenses/currency", session.Require(s.currency))
	mux.Handle("PUT /api/expenses/currency", session.RequireOwner(s.setCurrency))
	mux.Handle("GET /api/expense-categories", session.Require(s.categories))
	mux.Handle("POST /api/expense-categories", session.Require(s.category))
	mux.Handle("PATCH /api/expense-categories/{id}", session.Require(s.category))
	mux.Handle("DELETE /api/expense-categories/{id}", session.Require(s.category))
	mux.Handle("GET /api/expenses/csv/export", session.Require(s.exportCSV))
	mux.Handle("GET /api/expenses/csv/template", session.Require(s.templateCSV))
	mux.Handle("POST /api/expenses/csv/preview", session.Require(s.csvImport))
	mux.Handle("POST /api/expenses/csv/import", session.Require(s.csvImport))
}

type allocation struct {
	Member string `json:"member_id"`
	Amount int64  `json:"amount_minor"`
}

type expense struct {
	ID       string           `json:"id"`
	Title    string           `json:"title"`
	Amount   int64            `json:"amount_minor"`
	Currency string           `json:"currency"`
	Date     string           `json:"date"`
	Payer    string           `json:"payer_id"`
	Category string           `json:"category_id"`
	Note     string           `json:"note"`
	Creator  string           `json:"created_by"`
	Editor   string           `json:"updated_by"`
	Created  string           `json:"created"`
	Updated  string           `json:"updated"`
	Revision int64            `json:"revision"`
	Shares   []allocation     `json:"allocations"`
	Location *expenseLocation `json:"location,omitempty"`
}

type input struct {
	Title    *string         `json:"title,omitempty"`
	Amount   *int64          `json:"amount_minor,omitempty"`
	Currency *string         `json:"currency,omitempty"`
	Date     *string         `json:"date,omitempty"`
	Payer    *string         `json:"payer_id,omitempty"`
	Category *string         `json:"category_id,omitempty"`
	Note     *string         `json:"note,omitempty"`
	Shares   *[]allocation   `json:"allocations,omitempty"`
	Equal    *[]string       `json:"equal_members,omitempty"`
	Revision int64           `json:"revision,omitempty"`
	Key      string          `json:"idempotency_key,omitempty"`
	Location json.RawMessage `json:"location,omitempty"`
}

type reader interface {
	QueryRowContext(context.Context, string, ...any) *sql.Row
	QueryContext(context.Context, string, ...any) (*sql.Rows, error)
}

const expenseJSON = `json_object('id',e.id,'title',e.title,'amount_minor',e.amount_minor,'currency',e.currency,'date',e.date,'payer_id',e.payer_id,
 'category_id',COALESCE(e.category_id,''),'note',e.note,'created_by',e.created_by,'updated_by',e.updated_by,'created',e.created,'updated',e.updated,
 'revision',e.revision,'location',json(e.location),'allocations',(SELECT json_group_array(json_object('member_id',member_id,'amount_minor',amount_minor) ORDER BY member_id)
 FROM expense_allocations WHERE expense_id=e.id))`

func readExpense(ctx context.Context, db reader, id string) (expense, error) {
	var out expense
	data, err := web.One(db.QueryRowContext(ctx, "SELECT "+expenseJSON+" FROM expenses e WHERE e.household=? AND e.id=?", household, id))
	if err == nil {
		err = json.Unmarshal(data, &out)
	}
	return out, err
}

func invalid(reason string) web.Error {
	return web.Error{Status: 400, Code: "invalid_expense", Reason: "expense_" + reason, Message: "Sprawdź dane wydatku."}
}
func conflict(code string) web.Error {
	return web.Error{Status: 409, Code: code, Reason: code, Message: "Dane wydatków zmieniły się."}
}
func (s Service) today() string { return time.Now().In(s.Location).Format(time.DateOnly) }
func validDate(value string) bool {
	_, err := time.Parse(time.DateOnly, value)
	return err == nil && value >= "0001-01-01"
}
func sortedShares(items []allocation) {
	slices.SortFunc(items, func(a, b allocation) int { return strings.Compare(a.Member, b.Member) })
}
func normalized(in *input) {
	for _, v := range []*string{in.Title, in.Note, in.Payer, in.Category, in.Date, in.Currency} {
		if v != nil {
			*v = strings.TrimSpace(strings.ReplaceAll(*v, "\r\n", "\n"))
		}
	}
	if in.Shares != nil {
		sortedShares(*in.Shares)
	}
	if in.Equal != nil {
		slices.Sort(*in.Equal)
	}
}
func digest(value any) string {
	packed, _ := json.Marshal(value)
	return fmt.Sprintf("%x", sha256.Sum256(packed))
}
func value[T any](pointer *T, fallback T) T {
	if pointer != nil {
		return *pointer
	}
	return fallback
}

func apply(in input, old expense, currency, actor, today string) (expense, error) {
	next := old
	if old.ID == "" {
		next = expense{Currency: currency, Date: today, Payer: actor}
	}
	next.Title = value(in.Title, next.Title)
	next.Amount = value(in.Amount, next.Amount)
	next.Currency = value(in.Currency, next.Currency)
	next.Date = value(in.Date, next.Date)
	next.Payer = value(in.Payer, next.Payer)
	next.Category = value(in.Category, next.Category)
	next.Note = value(in.Note, next.Note)
	if in.Location != nil {
		var err error
		next.Location, err = normalizeLocation(in.Location)
		if err != nil {
			return next, err
		}
	}
	if len([]rune(next.Title)) > 160 || len([]rune(next.Note)) > 2000 {
		return next, invalid("text")
	}
	if next.Amount <= 0 || next.Amount > money.MaxAmount || next.Currency != currency {
		return next, invalid("amount")
	}
	if !validDate(next.Date) || next.Date > today {
		return next, invalid("date")
	}
	switch {
	case in.Equal != nil && in.Shares != nil:
		return next, invalid("split")
	case in.Equal != nil:
		members := *in.Equal
		if len(members) == 0 || len(members) > 500 {
			return next, invalid("split")
		}
		next.Shares = make([]allocation, 0, len(members))
		share, remaining := next.Amount/int64(len(members)), next.Amount%int64(len(members))
		for i, member := range members {
			if member == "" || i > 0 && member == members[i-1] {
				return next, invalid("split")
			}
			amount := share
			if int64(i) < remaining {
				amount++
			}
			if amount > 0 {
				next.Shares = append(next.Shares, allocation{member, amount})
			}
		}
	case in.Shares != nil:
		next.Shares = *in.Shares
	case old.ID == "" || len(old.Shares) == 1 && old.Shares[0].Member == old.Payer && old.Shares[0].Amount == old.Amount:
		next.Shares = []allocation{{next.Payer, next.Amount}}
	}
	if len(next.Shares) == 0 || len(next.Shares) > 500 {
		return next, invalid("split")
	}
	var sum int64
	for i, share := range next.Shares {
		if share.Member == "" || i > 0 && share.Member == next.Shares[i-1].Member || share.Amount <= 0 || share.Amount > next.Amount-sum {
			return next, invalid("split")
		}
		sum += share.Amount
	}
	if sum != next.Amount {
		return next, invalid("split")
	}
	return next, nil
}

func validateReferences(ctx context.Context, tx *sql.Tx, next, old expense, equal *[]string) error {
	members := map[string]bool{}
	rows, err := tx.QueryContext(ctx, "SELECT id,active FROM users WHERE household=?", household)
	if err != nil {
		return err
	}
	for rows.Next() {
		var id string
		var active bool
		if err := rows.Scan(&id, &active); err != nil {
			rows.Close()
			return err
		}
		members[id] = active
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}
	if !members[next.Payer] && (old.ID == "" || next.Payer != old.Payer) {
		return invalid("member")
	}
	retained := map[string]bool{}
	for _, share := range old.Shares {
		retained[share.Member] = true
	}
	for _, share := range next.Shares {
		if !members[share.Member] && !retained[share.Member] {
			return invalid("member")
		}
	}
	if equal != nil {
		for _, id := range *equal {
			if !members[id] && !retained[id] {
				return invalid("member")
			}
		}
	}
	if next.Category != "" && next.Category != old.Category {
		var active bool
		err := tx.QueryRowContext(ctx, "SELECT active FROM expense_categories WHERE household=? AND id=?", household, next.Category).Scan(&active)
		if errors.Is(err, sql.ErrNoRows) || err == nil && !active {
			return invalid("category")
		}
		if err != nil {
			return err
		}
	}
	return nil
}

func writeExpense(ctx context.Context, tx *sql.Tx, next, old expense, actor string) (expense, error) {
	now := time.Now().UTC().Format("2006-01-02T15:04:05.000000000Z")
	if old.ID == "" {
		next.ID = rand.Text()
		_, err := tx.ExecContext(ctx, `INSERT INTO expenses(id,household,title,amount_minor,currency,date,payer_id,category_id,note,created_by,updated_by,created,updated,location)
  VALUES(?,?,?,?,?,?,?,NULLIF(?,''),?,?,?,?,?,?)`, next.ID, household, next.Title, next.Amount, next.Currency, next.Date, next.Payer, next.Category, next.Note, actor, actor, now, now, asLocationColumn(next.Location))
		if err != nil {
			return next, err
		}
	} else {
		_, err := tx.ExecContext(ctx, `UPDATE expenses SET title=?,amount_minor=?,date=?,payer_id=?,category_id=NULLIF(?,''),note=?,updated_by=?,updated=?,location=?,revision=revision+1 WHERE id=? AND household=?`,
			next.Title, next.Amount, next.Date, next.Payer, next.Category, next.Note, actor, now, asLocationColumn(next.Location), next.ID, household)
		if err != nil {
			return next, err
		}
		if asLocationColumn(old.Location) != asLocationColumn(next.Location) {
			// Replace historical replay metadata when a member removes or edits location.
			if _, err = tx.ExecContext(ctx, `UPDATE expense_requests SET response=json_remove(response,'$.location') WHERE expense_id=?`, next.ID); err != nil {
				return next, err
			}
		}
		if _, err = tx.ExecContext(ctx, "DELETE FROM expense_allocations WHERE expense_id=?", next.ID); err != nil {
			return next, err
		}
	}
	for _, share := range next.Shares {
		if _, err := tx.ExecContext(ctx, "INSERT INTO expense_allocations VALUES(?,?,?)", next.ID, share.Member, share.Amount); err != nil {
			return next, err
		}
	}
	if _, err := tx.ExecContext(ctx, `UPDATE household_preferences SET expense_currency_locked=1 WHERE id=1 AND expense_currency_locked=0`); err != nil {
		return next, err
	}
	if old.ID == "" {
		if _, err := tx.ExecContext(ctx, "INSERT INTO expense_csv_refs VALUES(?,?,?)", household, next.ID, next.ID); err != nil {
			return next, err
		}
	}
	return readExpense(ctx, tx, next.ID)
}

func (s Service) detail(_ http.ResponseWriter, r *http.Request) (any, error) {
	return readExpense(r.Context(), s.DB, r.PathValue("id"))
}

func (s Service) save(w http.ResponseWriter, r *http.Request) (any, error) {
	var in input
	if err := web.Decode(w, r, &in); err != nil {
		return nil, err
	}
	normalized(&in)
	if in.Location != nil {
		location, err := normalizeLocation(in.Location)
		if err != nil {
			return nil, err
		}
		in.Location, _ = json.Marshal(location)
	}
	ctx, actor := r.Context(), auth.Current(r).ID
	id := r.PathValue("id")
	if id == "" && (!web.Text(in.Key, 128) || in.Revision != 0) || id != "" && (in.Revision < 1 || in.Key != "") {
		return nil, invalid("revision_key")
	}
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	var old expense
	fingerprint := digest(in)
	if id == "" {
		var previous string
		var savedID, response sql.NullString
		err = tx.QueryRowContext(ctx, "SELECT fingerprint,expense_id,response FROM expense_requests WHERE household=? AND actor=? AND key=?", household, actor, in.Key).Scan(&previous, &savedID, &response)
		switch {
		case err == nil && previous != fingerprint:
			return nil, conflict("idempotency_conflict")
		case err == nil && !savedID.Valid:
			return nil, sql.ErrNoRows
		case err == nil:
			return json.RawMessage(response.String), nil
		case !errors.Is(err, sql.ErrNoRows):
			return nil, err
		}
	} else {
		old, err = readExpense(ctx, tx, id)
		if err != nil {
			return nil, err
		}
		if old.Revision != in.Revision {
			return nil, conflict("expense_stale")
		}
	}
	var currency string
	if err = tx.QueryRowContext(ctx, "SELECT expense_currency FROM household_preferences WHERE id=1").Scan(&currency); err != nil {
		return nil, err
	}
	next, err := apply(in, old, currency, actor, s.today())
	if err != nil {
		return nil, err
	}
	if err = validateReferences(ctx, tx, next, old, in.Equal); err != nil {
		return nil, err
	}
	var total int64
	if err := tx.QueryRowContext(ctx, "SELECT COALESCE(SUM(amount_minor),0) FROM expenses WHERE household=?", household).Scan(&total); err != nil {
		return nil, err
	}
	if next.Amount > money.MaxTotal-total+old.Amount {
		return nil, invalid("aggregate")
	}
	next, err = writeExpense(ctx, tx, next, old, actor)
	if err != nil {
		return nil, err
	}
	if id == "" {
		packed, _ := json.Marshal(next)
		if _, err = tx.ExecContext(ctx, "INSERT INTO expense_requests VALUES(?,?,?,?,?,?)", household, actor, in.Key, fingerprint, next.ID, string(packed)); err != nil {
			return nil, err
		}
	}
	return next, tx.Commit()
}

func (s Service) remove(w http.ResponseWriter, r *http.Request) (any, error) {
	var in struct {
		Revision int64 `json:"revision"`
	}
	if err := web.Decode(w, r, &in); err != nil {
		return nil, err
	}
	if in.Revision < 1 {
		return nil, invalid("revision_key")
	}
	ctx := r.Context()
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	old, err := readExpense(ctx, tx, r.PathValue("id"))
	if err != nil {
		return nil, err
	}
	if old.Revision != in.Revision {
		return nil, conflict("expense_stale")
	}
	if _, err = tx.ExecContext(ctx, "DELETE FROM expenses WHERE household=? AND id=?", household, old.ID); err != nil {
		return nil, err
	}
	return nil, tx.Commit()
}
