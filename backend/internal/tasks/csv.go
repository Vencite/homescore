package tasks

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/csv"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"homescore/internal/auth"
	"homescore/internal/web"
)

const csvMaxBytes = 2 << 20
const csvMaxRows = 5000
const csvVersion = "homescore_csv_v1"
const csvV2 = "homescore_csv_v2"

var csvScheduleHeaders = []string{"scope", "active_months", "task_ref", "covers"}

var csvHeaders = []string{csvVersion, "name", "category", "room", "points", "description", "aliases",
	"task_type", "cadence_type", "interval_days", "min_gap_days", "estimated_minutes", "priority",
	"counts_toward_weekly_goal", "is_active", "needs_done", "category_builtin_kind"}
var csvDecimal = regexp.MustCompile(`^[0-9]+([.,][0-9]+)?$`)
var csvInteger = regexp.MustCompile(`^[0-9]+$`)
var builtinNames = map[string][]string{
	"cleaning": {"Cleaning", "Sprzątanie"}, "cooking": {"Cooking", "Gotowanie"},
	"pets": {"Pets", "Zwierzęta"}, "other": {"Other", "Inne"},
}

func csvNorm(s string) string { return strings.ToLower(strings.Join(strings.Fields(s), " ")) }

func spreadsheetRisk(value string) bool {
	trimmed := strings.TrimLeftFunc(value, func(r rune) bool {
		return unicode.IsSpace(r) || unicode.IsControl(r) || unicode.Is(unicode.Cf, r)
	})
	first, _ := utf8.DecodeRuneInString(trimmed)
	return strings.HasPrefix(value, "'") || strings.HasPrefix(value, "\t") ||
		strings.HasPrefix(value, "\r") || strings.HasPrefix(value, "\n") ||
		trimmed != "" && strings.ContainsRune("=+-@＝＋－＠", first)
}

func escapeCell(value string) string {
	if spreadsheetRisk(value) {
		return "'" + value
	}
	return value
}

func decodeCell(value string, versioned bool) string {
	if versioned && strings.HasPrefix(value, "'") && spreadsheetRisk(value[1:]) {
		return value[1:]
	}
	return value
}

func (s Service) exportCSV(w http.ResponseWriter, r *http.Request) (any, error) {
	filename := "homescore-tasks.csv"
	var output bytes.Buffer
	output.WriteString("\ufeff")
	writer := csv.NewWriter(&output)
	template := r.URL.Query().Get("template") == "true"
	version2 := r.URL.Query().Get("format") == "v2"
	var list []Task
	if !template {
		var err error
		list, err = s.List(r.Context(), r.URL.Query().Get("all") == "true", time.Now().In(s.Location), auth.Current(r).ID)
		if err != nil {
			return nil, err
		}
		version2 = version2 || slices.ContainsFunc(list, func(t Task) bool { return t.Scope != "shared" || t.monthMask != 0 || len(t.Covers) > 0 })
	}
	headers := csvHeaders
	if version2 {
		headers = append(slices.Clone(csvHeaders), csvScheduleHeaders...)
		headers[0] = csvV2
	}
	if err := writer.Write(headers); err != nil {
		return nil, err
	}
	if template {
		filename = "homescore-template.csv"
		record := []string{"1", "Water plants", "Other", "", "2.5", "", "", "normal", "interval", "7", "0", "0", "0", "true", "true", "false", "other"}
		if version2 {
			record[0] = "2"
			record = append(record, "shared", "", "1", "")
		}
		if err := writer.Write(record); err != nil {
			return nil, err
		}
	} else {
		refs := map[string]string{}
		for i, task := range list {
			refs[task.ID] = strconv.Itoa(i + 1)
		}
		for _, t := range list {
			room, kind := "", "named"
			if t.Expand.Room != nil {
				room = t.Expand.Room.Name
			}
			if t.Expand.Category.Builtin && t.Expand.Category.SystemName {
				kind = t.Expand.Category.Kind
			}
			record := []string{"1", escapeCell(t.Name), escapeCell(t.Expand.Category.Name), escapeCell(room),
				strconv.FormatFloat(t.Points, 'f', -1, 64), escapeCell(t.Description), escapeCell(t.Aliases),
				t.Type, t.Cadence, strconv.Itoa(t.Interval), strconv.Itoa(t.MinGapDays), strconv.Itoa(t.EstimatedMinutes),
				strconv.Itoa(t.Priority), strconv.FormatBool(t.CountsTowardsGoal), strconv.FormatBool(t.Active),
				strconv.FormatBool(t.NeedsDone && t.Scope == "shared"), kind}
			if version2 {
				record[0] = "2"
				months, children := []string{}, []string{}
				for _, month := range t.ActiveMonths {
					months = append(months, strconv.Itoa(month))
				}
				for _, child := range t.Covers {
					children = append(children, refs[child.ID])
				}
				record = append(record, t.Scope, strings.Join(months, "|"), refs[t.ID], strings.Join(children, "|"))
			}
			if err := writer.Write(record); err != nil {
				return nil, err
			}
		}
	}
	writer.Flush()
	if err := writer.Error(); err != nil {
		return nil, err
	}
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="`+filename+`"`)
	_, _ = w.Write(output.Bytes())
	return web.Sent, nil
}

type csvIssue struct {
	Row    int     `json:"row"`
	Field  string  `json:"field"`
	Reason string  `json:"reason"`
	Value  *string `json:"value,omitempty"`
}

type csvSample struct {
	Row  int    `json:"row"`
	Name string `json:"name"`
}

type csvReport struct {
	New          int         `json:"new"`
	Skipped      int         `json:"skipped"`
	Invalid      int         `json:"invalid"`
	Sample       []csvSample `json:"sample"`
	Issues       []csvIssue  `json:"issues"`
	Confirmation string      `json:"confirmation,omitempty"`
}

type csvRow struct {
	number int
	fields map[string]string
}

func csvReader(data []byte, delimiter rune) (*csv.Reader, []string, error) {
	reader := csv.NewReader(bytes.NewReader(data))
	reader.Comma = delimiter
	header, err := reader.Read()
	for i := range header {
		header[i] = strings.TrimSpace(header[i])
	}
	return reader, header, err
}

func readCSV(data []byte, delimiter string) ([]csvRow, *csvIssue) {
	data = bytes.TrimPrefix(data, []byte("\ufeff"))
	if !utf8.Valid(data) || bytes.ContainsRune(data, 0) {
		return nil, &csvIssue{Row: 1, Reason: "encoding"}
	}
	comma, commaHeader, commaErr := csvReader(data, ',')
	semi, semiHeader, semiErr := csvReader(data, ';')
	hasRequired := func(h []string) bool {
		return slices.Contains(h, "name") && slices.Contains(h, "category") && slices.Contains(h, "points")
	}
	reader, header, err := comma, commaHeader, commaErr
	switch delimiter {
	case "comma":
	case "semicolon":
		reader, header, err = semi, semiHeader, semiErr
	default:
		if hasRequired(commaHeader) && hasRequired(semiHeader) {
			return nil, &csvIssue{Row: 1, Reason: "delimiter"}
		}
		if hasRequired(semiHeader) || len(semiHeader) > len(commaHeader) {
			reader, header, err = semi, semiHeader, semiErr
		}
	}
	if err != nil {
		return nil, &csvIssue{Row: 1, Reason: "malformed"}
	}
	seen := map[string]bool{}
	version2 := slices.Contains(header, csvV2)
	for _, field := range header {
		allowed := slices.Contains(csvHeaders, field)
		if version2 {
			allowed = field != csvVersion && (allowed || field == csvV2 || slices.Contains(csvScheduleHeaders, field))
		}
		if !allowed || seen[field] {
			return nil, &csvIssue{Row: 1, Reason: "header"}
		}
		seen[field] = true
	}
	requiredFields := []string{"name", "category", "points"}
	if version2 {
		requiredFields = append(requiredFields, csvScheduleHeaders...)
	}
	for _, required := range requiredFields {
		if !seen[required] {
			return nil, &csvIssue{Row: 1, Field: required, Reason: "required_header"}
		}
	}
	var rows []csvRow
	for {
		record, err := reader.Read()
		if err == io.EOF {
			break
		}
		if err != nil {
			var parse *csv.ParseError
			row := 1
			if errors.As(err, &parse) {
				row = parse.StartLine
			}
			return nil, &csvIssue{Row: row, Reason: "malformed"}
		}
		row, _ := reader.FieldPos(0)
		if len(rows) == csvMaxRows {
			return nil, &csvIssue{Row: row, Reason: "row_limit"}
		}
		fields := make(map[string]string, len(header))
		for i, field := range header {
			if len(record[i]) > 8000 {
				return nil, &csvIssue{Row: row, Field: field, Reason: "invalid"}
			}
			fields[field] = record[i]
		}
		if reader.Comma == ';' && csvDecimal.MatchString(strings.TrimSpace(fields["points"])) {
			fields["points"] = strings.ReplaceAll(fields["points"], ",", ".")
		}
		rows = append(rows, csvRow{row, fields})
	}
	return rows, nil
}

type csvMappings map[string]map[string]string

type csvRequest struct {
	rows         []csvRow
	issue        *csvIssue
	mapping      csvMappings
	confirmation string
	version2     bool
	reconcile    *csvReconcile
	fileHash     [32]byte
	delimiter    string
}

func readCSVRequest(w http.ResponseWriter, r *http.Request) (csvRequest, error) {
	var input csvRequest
	mediaType, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if mediaType != "multipart/form-data" {
		return input, csvError(415, "csv_request")
	}
	r.Body = http.MaxBytesReader(w, r.Body, csvMaxBytes+(1<<20))
	if err := r.ParseMultipartForm(csvMaxBytes + (1 << 20)); err != nil {
		var limit *http.MaxBytesError
		if errors.As(err, &limit) {
			return input, csvError(413, "csv_size")
		}
		return input, csvError(400, "csv_request")
	}
	defer r.MultipartForm.RemoveAll()
	for field, values := range r.MultipartForm.Value {
		if len(values) != 1 || (field != "mapping" && field != "delimiter" && field != "confirmation" && field != "reconcile") {
			return input, csvError(400, "csv_request")
		}
	}
	if len(r.MultipartForm.File) != 1 || len(r.MultipartForm.File["file"]) != 1 {
		return input, csvError(400, "csv_request")
	}
	file, header, err := r.FormFile("file")
	if err != nil {
		return input, csvError(400, "csv_request")
	}
	defer file.Close()
	if header.Size > csvMaxBytes {
		return input, csvError(413, "csv_size")
	}
	data, err := io.ReadAll(io.LimitReader(file, csvMaxBytes+1))
	if err != nil {
		return input, err
	}
	if len(data) > csvMaxBytes {
		return input, csvError(413, "csv_size")
	}
	delimiter := r.PostFormValue("delimiter")
	if delimiter != "" && delimiter != "comma" && delimiter != "semicolon" {
		return input, csvError(400, "csv_request")
	}
	if mapping := r.PostFormValue("mapping"); mapping != "" {
		if err := json.Unmarshal([]byte(mapping), &input.mapping); err != nil {
			return input, csvError(400, "csv_request")
		}
		for field, values := range input.mapping {
			if (field != "room" && field != "category") || len(values) > csvMaxRows {
				return input, csvError(400, "csv_request")
			}
			for name, id := range values {
				if len(name) > 8000 || id == "" || len(id) > 160 {
					return input, csvError(400, "csv_request")
				}
			}
		}
	}
	if raw := r.MultipartForm.Value["reconcile"]; len(raw) != 0 {
		reconcile, err := decodeCSVReconcile(raw[0])
		if err != nil {
			return input, err
		}
		input.reconcile = reconcile
	}
	input.rows, input.issue = readCSV(data, delimiter)
	if len(input.rows) > 0 {
		_, input.version2 = input.rows[0].fields[csvV2]
		if input.version2 && input.reconcile == nil {
			input.reconcile = &csvReconcile{Version: 1}
		}
	}
	input.fileHash, input.delimiter = sha256.Sum256(data), delimiter
	input.confirmation = r.PostFormValue("confirmation")
	return input, nil
}

func csvError(status int, reason string) web.Error {
	messages := map[string]string{
		"csv_request": "Nieprawidłowe żądanie CSV.", "csv_size": "Plik CSV może mieć najwyżej 2 MiB.",
		"csv_invalid": "Popraw błędy w podglądzie CSV.", "csv_changed": "Dane katalogu lub pliku zmieniły się. Odśwież podgląd.",
	}
	return web.Error{Status: status, Code: reason, Message: messages[reason]}
}

func (s Service) previewCSV(w http.ResponseWriter, r *http.Request) (any, error) {
	input, err := readCSVRequest(w, r)
	if err != nil {
		return nil, err
	}
	if input.reconcile != nil {
		return previewReconciliation(r, s.DB, input, time.Now().In(s.Location))
	}
	report, _, err := planCSV(r.Context(), s.DB, input, time.Now().In(s.Location), auth.Current(r).ID)
	return report, err
}

func (s Service) importCSV(w http.ResponseWriter, r *http.Request) (any, error) {
	input, err := readCSVRequest(w, r)
	if err != nil {
		return nil, err
	}
	ctx := r.Context()
	// The SQLite writer lock is acquired at BEGIN IMMEDIATE, before reading duplicates.
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	now := time.Now().In(s.Location)
	if input.reconcile != nil {
		return applyReconciliation(r, tx, input, now)
	}
	report, creates, err := planCSV(ctx, tx, input, now, auth.Current(r).ID)
	if err != nil {
		return nil, err
	}
	if report.Invalid > 0 {
		return nil, csvError(409, "csv_invalid")
	}
	if input.confirmation == "" || input.confirmation != report.Confirmation {
		return nil, csvError(409, "csv_changed")
	}
	for _, task := range creates {
		if err := insertTask(ctx, tx, rand.Text(), task, auth.Current(r).ID, now); err != nil {
			return nil, err
		}
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return struct {
		Created int `json:"created"`
		Skipped int `json:"skipped"`
	}{len(creates), report.Skipped}, nil
}

type csvReference struct {
	id, name, kind string
	active, system bool
}

func csvRefs(ctx context.Context, db taskReader, query string) ([]csvReference, error) {
	rows, err := db.QueryContext(ctx, query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var refs []csvReference
	for rows.Next() {
		var ref csvReference
		if err := rows.Scan(&ref.id, &ref.name, &ref.kind, &ref.active, &ref.system); err != nil {
			return nil, err
		}
		refs = append(refs, ref)
	}
	return refs, rows.Err()
}

func resolveCSVRef(refs []csvReference, name, builtinKind, mappedID string) (string, string) {
	var matches []csvReference
	for _, ref := range refs {
		switch {
		case mappedID != "":
			if ref.id != mappedID {
				continue
			}
		case builtinKind == "named":
			if ref.system || csvNorm(ref.name) != csvNorm(name) {
				continue
			}
		case builtinKind != "":
			if ref.kind != builtinKind || !ref.system || !slices.ContainsFunc(builtinNames[ref.kind], func(alias string) bool {
				return csvNorm(alias) == csvNorm(name)
			}) {
				continue
			}
		default:
			matchesName := csvNorm(ref.name) == csvNorm(name)
			if ref.system {
				for _, alias := range builtinNames[ref.kind] {
					matchesName = matchesName || csvNorm(alias) == csvNorm(name)
				}
			}
			if !matchesName {
				continue
			}
		}
		matches = append(matches, ref)
	}
	if len(matches) == 0 {
		return "", "reference_missing"
	}
	if len(matches) > 1 {
		return "", "reference_ambiguous"
	}
	if !matches[0].active {
		return "", "reference_inactive"
	}
	return matches[0].id, ""
}

func csvText(fields map[string]string, field string) string {
	return decodeCell(fields[field], fields[csvVersion] == "1" || fields[csvV2] == "2")
}

func parseCSVTask(row csvRow) (taskInput, string) {
	f := row.fields
	if version, ok := f[csvVersion]; ok && version != "1" {
		return taskInput{}, csvVersion
	}
	if version, ok := f[csvV2]; ok && version != "2" {
		return taskInput{}, csvV2
	}
	input := taskInput{}
	name, description, aliases := csvText(f, "name"), csvText(f, "description"), csvText(f, "aliases")
	input.Name = &name
	if _, ok := f["description"]; ok {
		input.Description = &description
	}
	if _, ok := f["aliases"]; ok {
		input.Aliases = &aliases
	}
	rawPoints := strings.TrimSpace(f["points"])
	points, err := strconv.ParseFloat(rawPoints, 64)
	if err != nil || !csvDecimal.MatchString(rawPoints) || strings.Contains(rawPoints, ",") {
		return taskInput{}, "points"
	}
	input.Points = &points
	for _, field := range []struct {
		name   string
		target **string
	}{{"task_type", &input.Type}, {"cadence_type", &input.Cadence}} {
		if raw := strings.TrimSpace(f[field.name]); raw != "" {
			*field.target = &raw
		}
	}
	for _, field := range []struct {
		name   string
		target **int
	}{
		{"interval_days", &input.Interval}, {"min_gap_days", &input.MinGap}, {"estimated_minutes", &input.Minutes}, {"priority", &input.Priority},
	} {
		if raw := strings.TrimSpace(f[field.name]); raw != "" {
			n, err := strconv.Atoi(raw)
			if err != nil || !csvInteger.MatchString(raw) || (field.name == "interval_days" && n > 36500) {
				return taskInput{}, field.name
			}
			*field.target = &n
		}
	}
	for _, field := range []struct {
		name   string
		target **bool
	}{
		{"counts_toward_weekly_goal", &input.Counts}, {"is_active", &input.Active}, {"needs_done", &input.Need},
	} {
		switch raw := strings.ToLower(strings.TrimSpace(f[field.name])); raw {
		case "true", "1", "false", "0":
			b := raw == "true" || raw == "1"
			*field.target = &b
		case "":
		default:
			return taskInput{}, field.name
		}
	}
	return input, ""
}

func csvTask(row csvRow, room, category string) (taskValues, string) {
	input, invalid := parseCSVTask(row)
	if invalid != "" {
		return taskValues{}, invalid
	}
	input.Room, input.Category = &room, &category
	task := taskForCreate(input)
	return task, task.invalidField()
}

type taskKey struct{ name, category, room string }

func equivalentCSV(a, b taskValues) bool {
	a.Name, b.Name = csvNorm(a.Name), csvNorm(b.Name)
	return a == b
}

func planCSV(ctx context.Context, db taskReader, input csvRequest, now time.Time, actor string) (csvReport, []taskValues, error) {
	report := csvReport{Issues: []csvIssue{}, Sample: []csvSample{}}
	if input.issue != nil {
		report.Invalid = 1
		report.Issues = append(report.Issues, *input.issue)
		return report, nil, nil
	}
	rooms, err := csvRefs(ctx, db, "SELECT id,name,'',is_active,0 FROM rooms WHERE NOT deleted")
	if err != nil {
		return report, nil, err
	}
	categories, err := csvRefs(ctx, db, "SELECT id,name,kind,is_active,builtin AND system_name FROM categories WHERE NOT deleted")
	if err != nil {
		return report, nil, err
	}
	existing, err := listTasks(ctx, db, true, now, actor)
	if err != nil {
		return report, nil, err
	}
	index := map[taskKey][]taskValues{}
	for _, t := range existing {
		key := taskKey{csvNorm(t.Name), t.Category, t.Room}
		index[key] = append(index[key], valuesFromTask(t))
	}
	var creates []taskValues
	all := make([]taskValues, 0, len(input.rows))
	for _, row := range input.rows {
		before := len(report.Issues)
		categoryName, roomName := csvText(row.fields, "category"), csvText(row.fields, "room")
		kind := strings.TrimSpace(row.fields["category_builtin_kind"])
		category, room := "", ""
		if strings.TrimSpace(categoryName) == "" {
			report.Issues = append(report.Issues, csvIssue{Row: row.number, Field: "category", Reason: "required"})
		} else if kind != "" && kind != "named" && builtinNames[kind] == nil {
			report.Issues = append(report.Issues, csvIssue{Row: row.number, Field: "category_builtin_kind", Reason: "invalid"})
		} else {
			id, reason := resolveCSVRef(categories, categoryName, kind, input.mapping["category"][categoryName])
			category = id
			if reason != "" {
				report.Issues = append(report.Issues, csvIssue{row.number, "category", reason, &categoryName})
			}
		}
		if strings.TrimSpace(roomName) != "" {
			id, reason := resolveCSVRef(rooms, roomName, "", input.mapping["room"][roomName])
			room = id
			if reason != "" {
				report.Issues = append(report.Issues, csvIssue{row.number, "room", reason, &roomName})
			}
		}
		task, invalid := csvTask(row, room, category)
		if invalid != "" {
			report.Issues = append(report.Issues, csvIssue{Row: row.number, Field: invalid, Reason: "invalid"})
		}
		if len(report.Issues) > before {
			report.Invalid++
			continue
		}
		all = append(all, task)
		key := taskKey{csvNorm(task.Name), task.Category, task.Room}
		matches := index[key]
		switch {
		case len(matches) == 0:
			index[key] = []taskValues{task}
			creates = append(creates, task)
			report.New++
			if len(report.Sample) < 8 {
				report.Sample = append(report.Sample, csvSample{row.number, task.Name})
			}
		case len(matches) == 1 && equivalentCSV(matches[0], task):
			report.Skipped++
		default:
			reason := "duplicate_conflict"
			if len(matches) > 1 {
				reason = "duplicate_ambiguous"
			}
			report.Issues = append(report.Issues, csvIssue{Row: row.number, Field: "name", Reason: reason})
			report.Invalid++
		}
	}
	if report.Invalid == 0 {
		encoded, err := json.Marshal([]any{input.fileHash, input.delimiter, input.mapping, all})
		if err != nil {
			return report, nil, err
		}
		hash := sha256.Sum256(encoded)
		report.Confirmation = hex.EncodeToString(hash[:])
	}
	return report, creates, nil
}
