package expenses

import (
	"fmt"
	"strings"
	"testing"
)

func TestExpenseCSVTextAndRowLimit(t *testing.T) {
	for _, value := range []string{"=1+1", "+sum", " -10", "@command", "\tnote", "'text", "''", "ordinary", ""} {
		if result := unescape(escape(value)); result != value {
			t.Fatalf("%q round-tripped as %q", value, result)
		}
	}
	var file strings.Builder
	file.WriteString(strings.Join(csvHeader, ",") + "\n")
	for row := 0; row <= rowLimit; row++ {
		fmt.Fprintf(&file, "ref%d,2026-01-01,,EUR,0.01,p,Person,,,p,Person,0.01\n", row)
	}
	if _, _, err := groupCSV([]byte(file.String())); err == nil {
		t.Fatal("accepted over-limit CSV")
	}
}
