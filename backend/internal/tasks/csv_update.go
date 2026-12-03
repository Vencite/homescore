package tasks

// The already-resolved room and category form the identity, so neither the
// input spelling nor the mapping changes the matched task's name or references.
func mergeCSVTask(i taskInput, current taskValues) taskValues {
	t := current
	t.Description = valueOr(i.Description, t.Description)
	t.Aliases = valueOr(i.Aliases, t.Aliases)
	t.Points = valueOr(i.Points, t.Points)
	t.Type = valueOr(i.Type, t.Type)
	t.Cadence = valueOr(i.Cadence, t.Cadence)
	t.MinGap = valueOr(i.MinGap, t.MinGap)
	t.Minutes = valueOr(i.Minutes, t.Minutes)
	t.Priority = valueOr(i.Priority, t.Priority)
	t.Counts = valueOr(i.Counts, t.Counts)
	t.Active = valueOr(i.Active, t.Active)
	if t.Cadence == "on_demand" {
		t.Interval = 0
		t.NeedsDone = valueOr(i.Need, t.NeedsDone)
	} else {
		if t.Interval == 0 {
			t.Interval = 7
		}
		t.Interval = valueOr(i.Interval, t.Interval)
		t.NeedsDone = false
	}
	return t
}

func csvPatchField[T comparable](changes *[]csvChange, field string, current, desired T) *T {
	if current == desired {
		return nil
	}
	*changes = append(*changes, csvChange{field, current, desired})
	return &desired
}

func csvTaskPatch(current, desired taskValues) (taskInput, []csvChange) {
	var changes []csvChange
	patch := taskInput{
		Description: csvPatchField(&changes, "description", current.Description, desired.Description),
		Aliases:     csvPatchField(&changes, "aliases", current.Aliases, desired.Aliases),
		Points:      csvPatchField(&changes, "points", current.Points, desired.Points),
		Type:        csvPatchField(&changes, "task_type", current.Type, desired.Type),
		Cadence:     csvPatchField(&changes, "cadence_type", current.Cadence, desired.Cadence),
		Interval:    csvPatchField(&changes, "interval_days", current.Interval, desired.Interval),
		MinGap:      csvPatchField(&changes, "min_gap_days", current.MinGap, desired.MinGap),
		Minutes:     csvPatchField(&changes, "estimated_minutes", current.Minutes, desired.Minutes),
		Priority:    csvPatchField(&changes, "priority", current.Priority, desired.Priority),
		Counts:      csvPatchField(&changes, "counts_toward_weekly_goal", current.Counts, desired.Counts),
		Active:      csvPatchField(&changes, "is_active", current.Active, desired.Active),
		Need:        csvPatchField(&changes, "needs_done", current.NeedsDone, desired.NeedsDone),
	}
	return patch, changes
}
