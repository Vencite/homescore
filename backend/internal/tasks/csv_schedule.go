package tasks

import (
	"slices"
	"strconv"
	"strings"
)

func csvSchedule(row csvRow, t *taskValues) string {
	scope := strings.TrimSpace(row.fields["scope"])
	if scope != "" {
		t.Scope = scope
	}
	if t.Scope != "shared" && t.Scope != "personal" {
		return "scope"
	}
	if t.Scope == "personal" && t.NeedsDone {
		return "needs_done"
	}
	var months []int
	for _, raw := range csvLinks(row.fields["active_months"]) {
		month, err := strconv.Atoi(raw)
		if err != nil {
			return "active_months"
		}
		months = append(months, month)
	}
	mask, ok := monthMask(months)
	if !ok {
		return "active_months"
	}
	t.Months = mask
	ref := strings.TrimSpace(row.fields["task_ref"])
	if len(ref) > 12 || !csvInteger.MatchString(ref) {
		return "task_ref"
	}
	if len(csvLinks(row.fields["covers"])) > 100 {
		return "covers"
	}
	return ""
}

func csvComparisonValues(task Task, v2 bool) taskValues {
	values := valuesFromTask(task)
	if v2 && values.Scope == "personal" {
		values.NeedsDone = false
	}
	return values
}

func csvLinks(raw string) []string {
	if strings.TrimSpace(raw) == "" {
		return nil
	}
	list := strings.Split(raw, "|")
	for i := range list {
		list[i] = strings.TrimSpace(list[i])
	}
	return list
}

type csvCoveragePlan struct {
	Parent   int
	Children []int
}

func planCSVLinks(plan *csvPlan, rows []csvRow, candidates []csvCandidate, peers map[taskKey][]int, state map[int]string) {
	plan.targets = map[int]string{}
	references := map[string]int{}
	outgoing := map[int][]string{}
	mark := func(i int, field, reason string) {
		row := &plan.review.Rows[i]
		row.Status = "invalid"
		row.Issues = append(row.Issues, csvIssue{Row: row.Row, Field: field, Reason: reason})
	}
	for i, row := range plan.review.Rows {
		if row.Status != "new" && row.Status != "skip" {
			continue
		}
		canonical := peers[candidates[i].key][0]
		ref := strings.TrimSpace(rows[i].fields["task_ref"])
		if other, ok := references[ref]; ok && other != canonical {
			mark(i, "task_ref", "file_conflict")
			mark(other, "task_ref", "file_conflict")
			continue
		}
		references[ref] = canonical
		links := csvLinks(rows[i].fields["covers"])
		slices.Sort(links)
		if i == canonical {
			outgoing[i] = links
		} else if !slices.Equal(outgoing[canonical], links) {
			mark(i, "covers", "file_conflict")
			mark(canonical, "covers", "file_conflict")
		}
		if current := candidates[i].current; current != nil {
			plan.targets[canonical] = current.ID
			state[row.Row] = csvDigest(state[row.Row], current.Covers)
		}
	}
	for i, row := range plan.review.Rows {
		if row.Status != "new" && row.Status != "skip" || peers[candidates[i].key][0] != i {
			continue
		}
		parent := candidates[i]
		children := []int{}
		seen := map[int]bool{}
		valid := true
		for _, ref := range outgoing[i] {
			child, ok := references[ref]
			if !ok || child == i || seen[child] || len(outgoing[child]) > 0 {
				valid = false
				break
			}
			candidate := candidates[child]
			status := plan.review.Rows[child].Status
			if status != "new" && status != "skip" || !parent.value.Active || !candidate.value.Active ||
				candidate.value.Cadence != "interval" || parent.value.Scope != candidate.value.Scope ||
				parent.value.Months != candidate.value.Months || candidate.current != nil && len(candidate.current.Covers) > 0 {
				valid = false
				break
			}
			seen[child] = true
			children = append(children, child)
		}
		if !valid {
			mark(i, "covers", "invalid_coverage")
			continue
		}
		if parent.current != nil {
			actual := make([]string, 0, len(parent.current.Covers))
			for _, child := range parent.current.Covers {
				actual = append(actual, child.ID)
			}
			desired := make([]string, 0, len(children))
			for _, child := range children {
				desired = append(desired, plan.targets[child])
			}
			slices.Sort(actual)
			slices.Sort(desired)
			if !slices.Equal(actual, desired) {
				mark(i, "covers", "v2_existing_conflict")
			}
		} else if len(children) > 0 {
			plan.links = append(plan.links, csvCoveragePlan{i, children})
		}
	}
}
