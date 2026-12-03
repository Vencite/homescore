package tasks

import (
	"bytes"
	"encoding/csv"
	"fmt"
	"strings"
	"testing"
)

func TestCSVSpreadsheetText(t *testing.T) {
	for _, raw := range []string{"=formula", " +text", "\ttext", "\rtext", "\ntext", "@text", "−text", "'text", "''=text", " ＠text", "Żółć, \"tekst\"\nlinia"} {
		var output bytes.Buffer
		writer := csv.NewWriter(&output)
		if err := writer.Write([]string{csvVersion, "name", "category", "points", "description"}); err != nil {
			t.Fatal(err)
		}
		cell := escapeCell(raw)
		if spreadsheetRisk(raw) && (cell == raw || !strings.HasPrefix(cell, "'")) {
			t.Fatalf("unescaped %q", raw)
		}
		if err := writer.Write([]string{"1", "Fixture", "Other", "2.5", cell}); err != nil {
			t.Fatal(err)
		}
		writer.Flush()
		if err := writer.Error(); err != nil {
			t.Fatal(err)
		}
		rows, issue := readCSV(output.Bytes(), "")
		if issue != nil || len(rows) != 1 {
			t.Fatalf("unexpected CSV issue %+v", issue)
		}
		if got := csvText(rows[0].fields, "description"); got != raw {
			t.Fatalf("round-trip %q became %q", raw, got)
		}
		if got := decodeCell(cell, false); got != cell {
			t.Fatalf("unversioned text changed: %q", got)
		}
	}
}

func TestCSVRowLimit(t *testing.T) {
	var file strings.Builder
	file.WriteString("name,category,points\n")
	for i := range csvMaxRows {
		fmt.Fprintf(&file, "Synthetic task %d,Other,2.5\n", i+1)
	}
	if len(file.String()) >= csvMaxBytes {
		t.Fatal("fixture exceeds upload limit")
	}
	rows, issue := readCSV([]byte(file.String()), "comma")
	if issue != nil || len(rows) != csvMaxRows {
		t.Fatalf("limit-sized file failed: %+v", issue)
	}
	file.WriteString("Extra,Other,2.5\n")
	if _, issue = readCSV([]byte(file.String()), "comma"); issue == nil || issue.Reason != "row_limit" || issue.Row != csvMaxRows+2 {
		t.Fatalf("unexpected row limit response: %+v", issue)
	}
}
