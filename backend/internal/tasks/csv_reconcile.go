package tasks

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"slices"
	"strings"
	"time"

	"homescore/internal/auth"
)

type csvStage struct {
	Kind string `json:"kind,omitempty"`
	Icon string `json:"icon,omitempty"`
}

type csvChoice struct {
	Action   string `json:"action"`
	Approval string `json:"approval"`
}

type csvReconcile struct {
	Version int                 `json:"version"`
	Map     map[string]string   `json:"map,omitempty"`
	Stage   map[string]csvStage `json:"stage,omitempty"`
	Exclude []int               `json:"exclude,omitempty"`
	Choices map[int]csvChoice   `json:"choices,omitempty"`
}

func decodeCSVReconcile(raw string) (*csvReconcile, error) {
	invalid := csvError(400, "csv_request")
	d := json.NewDecoder(strings.NewReader(raw))
	d.DisallowUnknownFields()
	var opts csvReconcile
	if d.Decode(&opts) != nil || d.Decode(new(any)) != io.EOF || opts.Version != 1 ||
		len(opts.Map)+len(opts.Stage) > 2*csvMaxRows || len(opts.Exclude) > csvMaxRows || len(opts.Choices) > csvMaxRows {
		return nil, invalid
	}
	for key, id := range opts.Map {
		if !validGroupKey(key) || id == "" || len(id) > 160 {
			return nil, invalid
		}
		if _, staged := opts.Stage[key]; staged {
			return nil, invalid
		}
	}
	for key, stage := range opts.Stage {
		if !validGroupKey(key) || len(stage.Kind) > 120 || len(stage.Icon) > 64 {
			return nil, invalid
		}
	}
	for _, row := range opts.Exclude {
		if row < 2 {
			return nil, invalid
		}
	}
	for row, choice := range opts.Choices {
		if row < 2 || (choice.Action != "update" && choice.Action != "skip") || !validGroupKey(choice.Approval) {
			return nil, invalid
		}
	}
	return &opts, nil
}

func validGroupKey(key string) bool {
	_, err := hex.DecodeString(key)
	return len(key) == sha256.Size*2 && err == nil
}

type csvRefGroup struct {
	Key       string   `json:"key"`
	Field     string   `json:"field"`
	Kind      string   `json:"kind,omitempty"`
	Name      string   `json:"name"`
	Variants  []string `json:"variants"`
	Rows      []int    `json:"rows"`
	Reason    string   `json:"reason"`
	CanCreate bool     `json:"can_create"`
	Mapped    string   `json:"mapped,omitempty"`
	Staged    bool     `json:"staged,omitempty"`
}

type csvChange struct {
	Field   string `json:"field"`
	Current any    `json:"current"`
	Desired any    `json:"desired"`
}

type csvReviewRow struct {
	csvSample
	Status   string      `json:"status"`
	Issues   []csvIssue  `json:"issues,omitempty"`
	Target   string      `json:"target,omitempty"`
	TaskName string      `json:"task_name,omitempty"`
	Room     string      `json:"room,omitempty"`
	Category string      `json:"category,omitempty"`
	Actions  []string    `json:"actions,omitempty"`
	Changes  []csvChange `json:"changes,omitempty"`
	Approval string      `json:"approval,omitempty"`
	Bulk     bool        `json:"bulk,omitempty"`
}

type csvReview struct {
	New          int            `json:"new"`
	Updated      int            `json:"updated"`
	Skipped      int            `json:"skipped"`
	Invalid      int            `json:"invalid"`
	FileIssue    *csvIssue      `json:"file_issue,omitempty"`
	Groups       []*csvRefGroup `json:"groups"`
	Rows         []csvReviewRow `json:"rows"`
	References   int            `json:"references"`
	Confirmation string         `json:"confirmation,omitempty"`
}

type plannedRef struct {
	Field, Name, Kind, Icon string
}

type resolvedRef struct {
	ID, Name, Kind string
	Active, System bool
}

type csvCandidate struct {
	key     taskKey
	value   taskValues
	refIDs  [2]string
	current *Task
}

type csvUpdate struct {
	id    string
	patch taskInput
}

type csvPlan struct {
	review     csvReview
	refs       map[string]plannedRef
	creates    []taskValues
	createRows []int
	links      []csvCoveragePlan
	targets    map[int]string
	updates    []csvUpdate
}

var csvSigningKey = rand.Text()

func csvJSON(values ...any) []byte {
	data, err := json.Marshal(values)
	if err != nil {
		panic(err) // Only typed CSV data and finite numbers reach this function.
	}
	return data
}

func csvGroupKey(field, name, kind string) string {
	hash := sha256.Sum256(csvJSON(field, name, kind))
	return hex.EncodeToString(hash[:])
}

func csvDigest(values ...any) string {
	hash := hmac.New(sha256.New, []byte(csvSigningKey))
	hash.Write(csvJSON(values...))
	return hex.EncodeToString(hash.Sum(nil))
}

func previewReconciliation(r *http.Request, db *sql.DB, input csvRequest, now time.Time) (csvReview, error) {
	tx, err := db.BeginTx(r.Context(), nil)
	if err != nil {
		return csvReview{}, err
	}
	defer tx.Rollback()
	plan, err := reconcileCSV(r.Context(), tx, input, auth.Current(r), now)
	return plan.review, err
}

func applyReconciliation(r *http.Request, tx *sql.Tx, input csvRequest, now time.Time) (any, error) {
	actor, err := auth.Recheck(r, tx)
	if err != nil {
		return nil, err
	}
	plan, err := reconcileCSV(r.Context(), tx, input, actor, now)
	if err != nil {
		return nil, err
	}
	if plan.review.FileIssue != nil {
		return nil, csvError(409, "csv_invalid")
	}
	if plan.review.Confirmation == "" || !hmac.Equal([]byte(input.confirmation), []byte(plan.review.Confirmation)) {
		return nil, csvError(409, "csv_changed")
	}
	ids := map[string]string{}
	for key, ref := range plan.refs {
		id := rand.Text()
		args := referenceInput{Name: &ref.Name, Kind: &ref.Kind, Icon: &ref.Icon}
		if err := insertReference(r.Context(), tx, referenceTable(ref.Field), id, args); err != nil {
			return nil, err
		}
		ids[key] = id
	}
	for index, task := range plan.creates {
		if id, ok := ids[task.Room]; ok {
			task.Room = id
		}
		if id, ok := ids[task.Category]; ok {
			task.Category = id
		}
		taskID := rand.Text()
		if input.version2 {
			plan.targets[plan.createRows[index]] = taskID
		}
		if err := insertTask(r.Context(), tx, taskID, task, actor.ID, now); err != nil {
			return nil, err
		}
	}
	for _, link := range plan.links {
		id := plan.targets[link.Parent]
		children := make([]string, 0, len(link.Children))
		for _, row := range link.Children {
			children = append(children, plan.targets[row])
		}
		if err := replaceCoverage(r.Context(), tx, id, children); err != nil {
			return nil, err
		}
		if err := validateCoverage(r.Context(), tx, id); err != nil {
			return nil, err
		}
	}
	for _, update := range plan.updates {
		ctx := r.Context()
		old, err := readSchedule(ctx, tx, update.id)
		if err != nil {
			return nil, err
		}
		if err := updateTask(ctx, tx, update.id, update.patch, now); err != nil {
			return nil, err
		}
		if err := updateSchedule(ctx, tx, update.id, actor.ID, old, taskPatch{taskInput: update.patch}, now); err != nil {
			return nil, err
		}
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return struct {
		Created    int `json:"created"`
		Updated    int `json:"updated"`
		Skipped    int `json:"skipped"`
		References int `json:"references"`
	}{len(plan.creates), len(plan.updates), plan.review.Skipped, len(plan.refs)}, nil
}

func referenceTable(field string) string {
	if field == "room" {
		return "rooms"
	}
	return "categories"
}

type csvRefPlanner struct {
	input    csvRequest
	refs     map[string][]csvReference
	snapshot map[string]resolvedRef
	groups   map[string]*csvRefGroup
	order    []*csvRefGroup
	stages   map[string]plannedRef
}

func (p *csvRefPlanner) resolve(field, name, kind string, row int) (string, string, string) {
	refs := p.refs[field]
	base, reason := resolveCSVRef(refs, name, kind, "")
	identity := csvNorm(name)
	if reason == "reference_ambiguous" && field == "category" {
		identity = name
	}
	key := csvGroupKey(field, identity, kind)
	mapped := p.input.reconcile.Map[key]
	if mapped == "" {
		mapped = p.input.mapping[field][name]
	}
	id := base
	if mapped != "" {
		id, reason = resolveCSVRef(refs, name, kind, mapped)
	}
	stage, staged := p.input.reconcile.Stage[key]
	if reason == "" && mapped == "" && !staged {
		return id, "", name
	}
	group := p.groups[key]
	if group == nil {
		canCreate := reason == "reference_missing" && mapped == "" && (kind == "" || kind == "named")
		// A staged custom category must resolve by name on a subsequent import.
		_, nameReason := resolveCSVRef(refs, name, "", "")
		canCreate = canCreate && nameReason == "reference_missing"
		displayName := strings.TrimSpace(name)
		if canCreate && normalizeReference(referenceTable(field), &referenceInput{Name: &displayName}) != nil {
			canCreate = false
			reason = "reference_name"
		}
		group = &csvRefGroup{Key: key, Field: field, Kind: kind, Name: displayName, Reason: reason, CanCreate: canCreate, Mapped: mapped}
		p.groups[key] = group
		p.order = append(p.order, group)
	}
	group.Rows = append(group.Rows, row)
	if !slices.Contains(group.Variants, name) {
		group.Variants = append(group.Variants, name)
	}
	if staged && group.CanCreate {
		spec := referenceInput{Name: &group.Name, Kind: &stage.Kind, Icon: &stage.Icon}
		validKind := field == "room" && stage.Kind == "" || field == "category" && validReferenceKind(stage.Kind)
		if !validKind || normalizeReference(referenceTable(field), &spec) != nil {
			group.Reason = "invalid_stage"
			return "", group.Reason, name
		}
		// Named and unqualified categories with the same normalized name describe one new reference.
		stageID := "csv:" + csvGroupKey(field, csvNorm(name), "")
		ref := plannedRef{field, group.Name, stage.Kind, stage.Icon}
		if previous, ok := p.stages[stageID]; ok {
			if previous.Kind != ref.Kind || previous.Icon != ref.Icon {
				group.Reason = "invalid_stage"
				return "", group.Reason, name
			}
			ref = previous
		}
		p.stages[stageID] = ref
		group.Staged = true
		return stageID, "", ref.Name
	}
	if id == "" {
		if group.Reason == "reference_name" {
			reason = group.Reason
		}
		return "", reason, name
	}
	return id, "", name
}

func reconcileCSV(ctx context.Context, db taskReader, input csvRequest, actor auth.User, now time.Time) (csvPlan, error) {
	plan := csvPlan{review: csvReview{FileIssue: input.issue, Rows: []csvReviewRow{}, Groups: []*csvRefGroup{}}, refs: map[string]plannedRef{}}
	if input.issue != nil {
		return plan, nil
	}
	p := csvRefPlanner{input: input, refs: map[string][]csvReference{}, snapshot: map[string]resolvedRef{}, groups: map[string]*csvRefGroup{}, stages: map[string]plannedRef{}}
	for field, query := range map[string]string{
		"room":     "SELECT id,name,'',is_active,0 FROM rooms",
		"category": "SELECT id,name,kind,is_active,builtin AND system_name FROM categories WHERE NOT deleted",
	} {
		refs, err := csvRefs(ctx, db, query)
		if err != nil {
			return plan, err
		}
		p.refs[field] = refs
		for _, ref := range refs {
			p.snapshot[field+":"+ref.id] = resolvedRef{ref.id, ref.name, ref.kind, ref.active, ref.system}
		}
	}
	tasks, err := listTasks(ctx, db, true, now, actor.ID)
	if err != nil {
		return plan, err
	}
	existing := map[taskKey][]*Task{}
	roomed := map[taskKey]bool{}
	for i := range tasks {
		t := &tasks[i]
		name := csvNorm(t.Name)
		key := taskKey{name, t.Category, t.Room}
		existing[key] = append(existing[key], t)
		if t.Room != "" {
			roomed[taskKey{name, t.Category, ""}] = true
		}
	}
	excluded := map[int]bool{}
	for _, row := range input.reconcile.Exclude {
		excluded[row] = true
	}
	byKey := map[taskKey][]int{}
	candidates := make([]csvCandidate, len(input.rows))
	relevantRefs := map[string]resolvedRef{}
	for i, source := range input.rows {
		row := csvReviewRow{csvSample: csvSample{source.number, csvText(source.fields, "name")}}
		plan.review.Rows = append(plan.review.Rows, row)
		review := &plan.review.Rows[i]
		if excluded[source.number] {
			review.Status = "excluded"
			continue
		}
		categoryName, roomName := csvText(source.fields, "category"), csvText(source.fields, "room")
		kind := strings.TrimSpace(source.fields["category_builtin_kind"])
		category, room := "", ""
		issue := func(field, reason string) {
			review.Issues = append(review.Issues, csvIssue{Row: source.number, Field: field, Reason: reason})
		}
		ref := func(field, name, kind string) string {
			id, reason, label := p.resolve(field, name, kind, source.number)
			if reason != "" {
				return ""
			}
			if snap, ok := p.snapshot[field+":"+id]; ok {
				relevantRefs[field+":"+id] = snap
				label = snap.Name
			}
			if field == "room" {
				review.Room = label
			} else {
				review.Category = label
			}
			return id
		}
		if strings.TrimSpace(categoryName) == "" {
			issue("category", "required")
		} else if kind != "" && kind != "named" && builtinNames[kind] == nil {
			issue("category_builtin_kind", "invalid")
		} else {
			category = ref("category", categoryName, kind)
		}
		unresolved := category == "" && len(review.Issues) == 0
		if strings.TrimSpace(roomName) != "" {
			room = ref("room", roomName, "")
			unresolved = unresolved || room == ""
		}
		values, invalid := parseCSVTask(source)
		values.Room, values.Category = &room, &category
		desired := taskForCreate(values)
		key := taskKey{csvNorm(row.Name), category, room}
		matches := existing[key]
		var current *Task
		if len(matches) == 1 && !unresolved {
			current = matches[0]
			if !input.version2 {
				desired = mergeCSVTask(values, valuesFromTask(*current))
			}
		}
		if invalid == "" && input.version2 {
			invalid = csvSchedule(source, &desired)
		}
		if invalid == "" {
			invalid = desired.invalidField()
		}
		if invalid != "" {
			issue(invalid, "invalid")
		}
		if unresolved || len(review.Issues) > 0 {
			review.Status = "invalid"
			continue
		}
		if _, roomProvided := source.fields["room"]; !roomProvided && len(matches) == 0 && roomed[key] {
			issue("room", "room_required")
			review.Status = "invalid"
			continue
		}
		candidates[i] = csvCandidate{key, desired, [2]string{room, category}, current}
		byKey[key] = append(byKey[key], i)
	}

	// Classify every row with the same identity before accepting any of its writes.
	conflicting := make(map[taskKey]bool)
	for key, peers := range byKey {
		first := candidates[peers[0]].value
		conflicting[key] = slices.ContainsFunc(peers[1:], func(peer int) bool {
			return !equivalentCSV(first, candidates[peer].value)
		})
	}
	targetState := make(map[int]string)
	for i, candidate := range candidates {
		row := &plan.review.Rows[i]
		if row.Status != "" {
			continue
		}
		peers := byKey[candidate.key]
		reason := ""
		switch {
		case conflicting[candidate.key]:
			reason = "file_conflict"
		case len(existing[candidate.key]) > 1:
			reason = "duplicate_ambiguous"
		}
		if reason != "" {
			row.Status = "invalid"
			row.Issues = []csvIssue{{Row: row.Row, Field: "name", Reason: reason}}
			continue
		}
		if candidate.current != nil {
			current := candidate.current
			row.Approval = csvDigest(actor.ID, input.fileHash, row.Row, current.ID, valuesFromTask(*current),
				current.ArchivedAt, current.needSince, candidate.value, p.snapshot["room:"+current.Room], p.snapshot["category:"+current.Category])
			targetState[row.Row] = row.Approval
		}
		switch {
		case i != peers[0]:
			row.Status = "skip"
		case candidate.current == nil:
			row.Status = "new"
			plan.creates = append(plan.creates, candidate.value)
			plan.createRows = append(plan.createRows, i)
			for _, id := range candidate.refIDs {
				if ref, ok := p.stages[id]; ok {
					plan.refs[id] = ref
				}
			}
		case equivalentCSV(csvComparisonValues(*candidate.current, input.version2), candidate.value):
			row.Status = "skip"
		case input.version2:
			row.Status = "invalid"
			row.Issues = []csvIssue{{Row: row.Row, Field: "name", Reason: "v2_existing_conflict"}}
		case invalidScheduleUpdate(*candidate.current, candidate.value):
			row.Status = "invalid"
			row.Issues = []csvIssue{{Row: row.Row, Field: "covers", Reason: "invalid_coverage"}}
		default:
			current := candidate.current
			patch, changes := csvTaskPatch(valuesFromTask(*current), candidate.value)
			row.Target, row.TaskName, row.Changes = current.ID, current.Name, changes
			row.Actions = []string{"update", "skip"}
			row.Bulk = !slices.ContainsFunc(changes, func(change csvChange) bool {
				return slices.Contains([]string{"is_active", "needs_done", "counts_toward_weekly_goal"}, change.Field)
			})
			choice := input.reconcile.Choices[row.Row]
			row.Status = "conflict"
			if choice.Approval == row.Approval {
				row.Status = choice.Action
				if choice.Action == "update" {
					plan.updates = append(plan.updates, csvUpdate{current.ID, patch})
				}
			}
		}
	}

	if input.version2 {
		planCSVLinks(&plan, input.rows, candidates, byKey, targetState)
	}
	plan.review.Groups = append(plan.review.Groups, p.order...)
	for _, row := range plan.review.Rows {
		switch row.Status {
		case "new":
			plan.review.New++
		case "update":
			plan.review.Updated++
		case "skip", "excluded":
			plan.review.Skipped++
		default:
			plan.review.Invalid++
		}
	}
	plan.review.References = len(plan.refs)
	if plan.review.Invalid == 0 && len(plan.creates)+len(plan.updates) > 0 {
		plan.review.Confirmation = csvDigest(actor.ID, actor.Role, input.fileHash, input.delimiter, input.mapping,
			input.reconcile, relevantRefs, targetState, plan.creates, plan.refs, plan.links, plan.targets)
	}
	return plan, nil
}
