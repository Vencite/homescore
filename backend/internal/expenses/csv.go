package expenses

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/csv"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"

	"homescore/internal/auth"
	"homescore/internal/money"
	"homescore/internal/web"
)

var csvHeader = []string{"expense_ref", "date", "title", "currency", "amount", "payer_ref", "payer_name", "category", "note", "allocation_member_ref", "allocation_member_name", "allocation_amount"}

var csvLocationHeader = []string{"place_label", "latitude", "longitude", "accuracy_m", "captured_at"}

const csvLimit = 2 << 20
const rowLimit = 5000

func formula(value string) bool {
	if strings.HasPrefix(value, "\t") || strings.HasPrefix(value, "\r") || strings.HasPrefix(value, "\n") {
		return true
	}
	value = strings.TrimLeftFunc(value, unicode.IsSpace)
	return value != "" && strings.ContainsRune("=+-@＝＋－＠", []rune(value)[0])
}

func escape(value string) string {
	if strings.HasPrefix(value, "'") || formula(value) {
		return "'" + value
	}
	return value
}
func unescape(value string) string {
	if tail, ok := strings.CutPrefix(value, "'"); ok && (strings.HasPrefix(tail, "'") || formula(tail)) {
		return tail
	}
	return value
}

func sendCSV(w http.ResponseWriter, records [][]string) (any, error) {
	var buffer bytes.Buffer
	writer := csv.NewWriter(&buffer)
	if err := writer.WriteAll(records); err != nil {
		return nil, err
	}
	if buffer.Len() > csvLimit {
		return nil, invalid("csv_limit")
	}
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="homescore-expenses-v1.csv"`)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	_, _ = w.Write(buffer.Bytes())
	return web.Sent, nil
}

func (s Service) templateCSV(w http.ResponseWriter, r *http.Request) (any, error) {
	currency, digits, err := currentCurrency(r.Context(), s.DB)
	if err != nil {
		return nil, err
	}
	actor := auth.Current(r)
	sample := money.Decimal(1250, digits)
	return sendCSV(w, [][]string{csvHeader, {"example", s.today(), "", currency, sample, actor.ID, escape(actor.Name), "", "", actor.ID, escape(actor.Name), sample}})
}

func (s Service) exportCSV(w http.ResponseWriter, r *http.Request) (any, error) {
	f, err := readFilters(r.URL.Query())
	if err != nil {
		return nil, err
	}
	where, args := f.where()
	rows, err := s.DB.QueryContext(r.Context(), `SELECT e.id,e.date,e.title,e.currency,e.amount_minor,e.payer_id,p.name,COALESCE(c.name,''),e.note,a.member_id,m.name,a.amount_minor,e.location
 FROM expenses e JOIN expense_allocations a ON a.expense_id=e.id JOIN users p ON p.id=e.payer_id JOIN users m ON m.id=a.member_id
 LEFT JOIN expense_categories c ON c.id=e.category_id WHERE `+where+ordering+",a.member_id LIMIT ?", append(args, rowLimit+1)...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	includeLocation := r.URL.Query().Get("includeLocation") == "true"
	header := csvHeader
	if includeLocation {
		header = append(slices.Clone(csvHeader), csvLocationHeader...)
	}
	records := [][]string{header}
	codes := money.Currencies()
	for rows.Next() {
		var rec [12]string
		var amount, share int64
		var stored sql.NullString
		if err = rows.Scan(&rec[0], &rec[1], &rec[2], &rec[3], &amount, &rec[5], &rec[6], &rec[7], &rec[8], &rec[9], &rec[10], &share, &stored); err != nil {
			return nil, err
		}
		rec[4] = money.Decimal(amount, codes[rec[3]])
		rec[11] = money.Decimal(share, codes[rec[3]])
		for _, i := range []int{2, 6, 7, 8, 10} {
			rec[i] = escape(rec[i])
		}
		row := rec[:]
		if includeLocation {
			var location *expenseLocation
			if stored.Valid {
				if err = json.Unmarshal([]byte(stored.String), &location); err != nil {
					return nil, err
				}
			}
			row = append(row, csvLocationFields(location)...)
		}
		records = append(records, row)
		if len(records) > rowLimit+1 {
			return nil, invalid("csv_limit")
		}
	}
	if err = rows.Err(); err != nil {
		return nil, err
	}
	return sendCSV(w, records)
}

type csvMapping struct {
	Members    map[string]string          `json:"members"`
	Categories map[string]categoryMapping `json:"categories"`
}
type categoryMapping struct {
	ID   string `json:"id,omitempty"`
	Name string `json:"name,omitempty"`
}
type csvGroup struct {
	Line     int
	Head     []string
	Shares   [][]string
	Location []string
}
type csvProblem struct {
	Row   int    `json:"row"`
	Field string `json:"field"`
	Value string `json:"value"`
}
type csvPlan struct {
	Ref          string
	Item         expense
	CategoryName string
}
type csvReport struct {
	Rows         int          `json:"rows"`
	Ready        int          `json:"ready"`
	Duplicates   int          `json:"duplicates"`
	Total        int64        `json:"total_minor"`
	Currency     string       `json:"currency"`
	Issues       []csvProblem `json:"issues"`
	Confirmation string       `json:"confirmation,omitempty"`
}

func csvRequest(w http.ResponseWriter, r *http.Request) ([]byte, csvMapping, string, error) {
	var mapping csvMapping
	r.Body = http.MaxBytesReader(w, r.Body, csvLimit+(256<<10))
	if err := r.ParseMultipartForm(csvLimit); err != nil {
		return nil, mapping, "", invalid("csv_file")
	}
	if r.MultipartForm != nil {
		defer r.MultipartForm.RemoveAll()
	}
	file, _, err := r.FormFile("file")
	if err != nil {
		return nil, mapping, "", invalid("csv_file")
	}
	defer file.Close()
	raw, err := io.ReadAll(io.LimitReader(file, csvLimit+1))
	if err != nil || len(raw) > csvLimit || !utf8.Valid(raw) {
		return nil, mapping, "", invalid("csv_file")
	}
	if rawMapping := r.FormValue("mapping"); rawMapping != "" {
		dec := json.NewDecoder(strings.NewReader(rawMapping))
		dec.DisallowUnknownFields()
		if len(rawMapping) > 128<<10 || dec.Decode(&mapping) != nil || dec.Decode(new(any)) != io.EOF {
			return nil, mapping, "", invalid("csv_file")
		}
	}
	return raw, mapping, r.FormValue("confirmation"), nil
}

func groupCSV(raw []byte) ([]csvGroup, int, error) {
	text := strings.TrimPrefix(string(raw), "\ufeff")
	header, _, _ := strings.Cut(text, "\n")
	reader := csv.NewReader(strings.NewReader(text))
	if strings.Count(header, ";") > strings.Count(header, ",") {
		reader.Comma = ';'
	}
	fields, err := reader.Read()
	withLocation := slices.Equal(fields, append(slices.Clone(csvHeader), csvLocationHeader...))
	if err != nil || !slices.Equal(fields, csvHeader) && !withLocation {
		return nil, 0, invalid("csv_file")
	}
	groups := []csvGroup{}
	indexes := map[string]int{}
	count := 0
	for {
		row, err := reader.Read()
		if errors.Is(err, io.EOF) {
			break
		}
		count++
		if err != nil || count > rowLimit {
			return nil, count, invalid("csv_file")
		}
		line, _ := reader.FieldPos(0)
		row[0] = strings.TrimSpace(row[0])
		if !web.Text(row[0], 128) {
			return nil, count, invalid("csv_file")
		}
		for _, i := range []int{2, 6, 7, 8, 10} {
			row[i] = strings.TrimSpace(unescape(row[i]))
		}
		index, ok := indexes[row[0]]
		if !ok {
			index = len(groups)
			indexes[row[0]] = index
			group := csvGroup{Line: line, Head: row[:9]}
			if withLocation {
				group.Location = row[len(csvHeader):]
			}
			groups = append(groups, group)
		}
		if !slices.Equal(groups[index].Head, row[:9]) || withLocation && !slices.Equal(groups[index].Location, row[len(csvHeader):]) {
			return nil, count, invalid("csv_file")
		}
		groups[index].Shares = append(groups[index].Shares, row[9:len(csvHeader)])
	}
	if count == 0 {
		return nil, 0, invalid("csv_file")
	}
	return groups, count, nil
}

type csvReference struct {
	ID, Name string
	Active   bool
}

func csvReferences(ctx context.Context, tx *sql.Tx, table string) ([]csvReference, error) {
	rows, err := tx.QueryContext(ctx, "SELECT id,name,active FROM "+table+" WHERE household=?", household)
	return collect(rows, err, func(r *sql.Rows, v *csvReference) error { return r.Scan(&v.ID, &v.Name, &v.Active) })
}

func resolveMember(refs []csvReference, mapping map[string]string, id, name string) (string, bool) {
	mapped, ok := mapping[id]
	if !ok {
		mapped, ok = mapping[name]
	}
	if ok {
		id = mapped
	}
	for _, candidate := range refs {
		if candidate.ID == id {
			return id, true
		}
	}
	if ok {
		return "", false
	}
	match := ""
	for _, candidate := range refs {
		if strings.EqualFold(candidate.Name, name) {
			if match != "" {
				return "", false
			}
			match = candidate.ID
		}
	}
	return match, match != ""
}

func resolveCategory(refs []csvReference, mapping map[string]categoryMapping, label string) (id, name string, ok bool) {
	if label == "" {
		return "", "", true
	}
	selection, chosen := mapping[label]
	if chosen && selection.ID != "" && selection.Name != "" {
		return "", "", false
	}
	if chosen && selection.ID != "" {
		for _, candidate := range refs {
			if candidate.ID == selection.ID {
				return selection.ID, "", true
			}
		}
		return "", "", false
	}
	target := label
	if chosen {
		target = strings.TrimSpace(selection.Name)
	}
	for _, candidate := range refs {
		if strings.EqualFold(candidate.Name, target) {
			if id != "" {
				return "", "", false
			}
			id = candidate.ID
		}
	}
	if id != "" {
		return id, "", true
	}
	if chosen && web.Text(target, 120) {
		return "", target, true
	}
	return "", "", false
}

func sameExpense(a, b expense) bool {
	return a.Title == b.Title && a.Amount == b.Amount && a.Currency == b.Currency && a.Date == b.Date && a.Payer == b.Payer && a.Category == b.Category && a.Note == b.Note && slices.Equal(a.Shares, b.Shares)
}

func (s Service) planCSV(ctx context.Context, tx *sql.Tx, groups []csvGroup, count int, mapping csvMapping, actor string) (csvReport, []csvPlan, error) {
	code, digits, err := currentCurrency(ctx, tx)
	report := csvReport{Rows: count, Currency: code, Issues: []csvProblem{}}
	if err != nil {
		return report, nil, err
	}
	members, err := csvReferences(ctx, tx, "users")
	if err != nil {
		return report, nil, err
	}
	categories, err := csvReferences(ctx, tx, "expense_categories")
	if err != nil {
		return report, nil, err
	}
	plans := []csvPlan{}
	var current int64
	if err = tx.QueryRowContext(ctx, "SELECT COALESCE(SUM(amount_minor),0) FROM expenses WHERE household=?", household).Scan(&current); err != nil {
		return report, nil, err
	}
	active := map[string]bool{}
	for _, member := range members {
		active[member.ID] = member.Active
	}
	categoryActive := map[string]bool{}
	for _, category := range categories {
		categoryActive[category.ID] = category.Active
	}
	for _, group := range groups {
		issue := func(field, value string) { report.Issues = append(report.Issues, csvProblem{group.Line, field, value}) }
		h := group.Head
		payer, ok := resolveMember(members, mapping.Members, h[5], h[6])
		if !ok {
			issue("payer", first(h[5], h[6]))
			continue
		}
		category, newName, ok := resolveCategory(categories, mapping.Categories, h[7])
		if !ok {
			issue("category", h[7])
			continue
		}
		amount, err := money.Parse(h[4], digits)
		if err != nil {
			issue("amount", "")
			continue
		}
		shares := make([]allocation, 0, len(group.Shares))
		for _, part := range group.Shares {
			member, ok := resolveMember(members, mapping.Members, part[0], part[1])
			if !ok {
				issue("member", first(part[0], part[1]))
				break
			}
			share, err := money.Parse(part[2], digits)
			if err != nil {
				issue("amount", "")
				break
			}
			shares = append(shares, allocation{member, share})
		}
		if len(shares) != len(group.Shares) {
			continue
		}
		in := input{Title: &h[2], Date: &h[1], Currency: &h[3], Amount: &amount, Payer: &payer, Category: &category, Note: &h[8], Shares: &shares}
		normalized(&in)
		next, err := apply(in, expense{}, code, actor, s.today())
		if err != nil {
			issue("expense", "")
			continue
		}
		next.Location, err = csvLocation(group.Location)
		if err != nil {
			issue("location", "")
			continue
		}
		var existing sql.NullString
		err = tx.QueryRowContext(ctx, "SELECT expense_id FROM expense_csv_refs WHERE household=? AND ref=?", household, h[0]).Scan(&existing)
		if err == nil {
			if existing.Valid && newName == "" {
				old, err := readExpense(ctx, tx, existing.String)
				if err != nil {
					return report, nil, err
				}
				if sameExpense(next, old) && (group.Location == nil || asLocationColumn(next.Location) == asLocationColumn(old.Location)) {
					report.Duplicates++
					continue
				}
			}
			issue("conflict", h[0])
			continue
		}
		if !errors.Is(err, sql.ErrNoRows) {
			return report, nil, err
		}
		if !active[payer] {
			issue("payer", first(h[5], h[6]))
			continue
		}
		if category != "" && !categoryActive[category] {
			issue("category", h[7])
			continue
		}
		invalidMember := false
		for _, share := range shares {
			if !active[share.Member] {
				issue("member", share.Member)
				invalidMember = true
				break
			}
		}
		if invalidMember {
			continue
		}
		if next.Amount > money.MaxTotal-current-report.Total {
			issue("amount", "")
			continue
		}
		report.Total += next.Amount
		plans = append(plans, csvPlan{h[0], next, newName})
	}
	report.Ready = len(plans)
	return report, plans, nil
}

func first(a, b string) string {
	if a != "" {
		return a
	}
	return b
}

func (s Service) csvImport(w http.ResponseWriter, r *http.Request) (any, error) {
	raw, mapping, key, err := csvRequest(w, r)
	if err != nil {
		return nil, err
	}
	groups, rows, err := groupCSV(raw)
	if err != nil {
		return nil, err
	}
	ctx, actor := r.Context(), auth.Current(r).ID
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	report, plans, err := s.planCSV(ctx, tx, groups, rows, mapping, actor)
	if err != nil {
		return nil, err
	}
	if len(report.Issues) == 0 {
		report.Confirmation = digest([]any{actor, raw, mapping, report, plans})
	}
	if r.Pattern == "POST /api/expenses/csv/preview" {
		return report, nil
	}
	if len(report.Issues) > 0 || key == "" {
		return nil, conflict("expense_csv_changed")
	}
	fingerprint := digest([]any{raw, mapping})
	if report.Confirmation != key {
		var confirmed string
		err := tx.QueryRowContext(ctx, "SELECT fingerprint FROM expense_csv_batches WHERE household=? AND actor=? AND confirmation=?", household, actor, key).Scan(&confirmed)
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			return nil, err
		}
		if len(plans) > 0 || confirmed != fingerprint {
			return nil, conflict("expense_csv_changed")
		}
		return map[string]int{"created": 0, "duplicates": report.Duplicates}, nil
	}
	created := map[string]string{}
	for _, plan := range plans {
		if plan.CategoryName != "" {
			nameKey := strings.ToLower(plan.CategoryName)
			id, found := created[nameKey]
			if !found {
				// The preview has already resolved existing references inside this transaction.
				id = randCategoryID(plan.CategoryName, report.Confirmation)
				if _, err = tx.ExecContext(ctx, "INSERT INTO expense_categories(id,household,name) VALUES(?,?,?)", id, household, plan.CategoryName); err != nil {
					return nil, err
				}
				created[nameKey] = id
			}
			plan.Item.Category = id
		}
		saved, err := writeExpense(ctx, tx, plan.Item, expense{}, actor)
		if err != nil {
			return nil, err
		}
		if plan.Ref != saved.ID {
			if _, err = tx.ExecContext(ctx, "INSERT INTO expense_csv_refs VALUES(?,?,?)", household, plan.Ref, saved.ID); err != nil {
				return nil, err
			}
		}
	}
	if _, err = tx.ExecContext(ctx, "INSERT INTO expense_csv_batches VALUES(?,?,?,?) ON CONFLICT DO NOTHING", household, actor, key, fingerprint); err != nil {
		return nil, err
	}
	return map[string]int{"created": len(plans), "duplicates": report.Duplicates}, tx.Commit()
}

func randCategoryID(name, confirmation string) string {
	return fmt.Sprintf("csv-%s", digest([]string{name, confirmation})[:24])
}
