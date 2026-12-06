package main

import (
	"fmt"
	"net/http"
	"testing"
)

func TestExpenseCSVAtomicFailure(t *testing.T) {
	db, server, owner, call := expenseFixture(t)
	actor := expenseActor(t, owner, server.URL)
	fixture := []byte(fmt.Sprintf(`expense_ref,date,title,currency,amount,payer_ref,payer_name,category,note,allocation_member_ref,allocation_member_name,allocation_amount
first,2025-01-01,First fixture,EUR,0.01,%[1]s,Owner,,,%[1]s,Owner,0.01
second,2025-01-01,Abort fixture,EUR,0.01,%[1]s,Owner,,,%[1]s,Owner,0.01
`, actor))
	preview := expenseCSV(t, owner, server.URL, fixture, "preview", "", "", http.StatusOK)
	key := confirmation(t, preview)
	if _, err := db.Exec(`CREATE TRIGGER reject_expense BEFORE INSERT ON expenses WHEN NEW.title='Abort fixture' BEGIN SELECT RAISE(ABORT,'fixture'); END`); err != nil {
		t.Fatal(err)
	}
	expenseCSV(t, owner, server.URL, fixture, "import", key, "", http.StatusBadRequest)
	checkJSON(t, call(owner, "GET", "/api/expenses/summary", "", 200), `"total_minor":0`)
	if _, err := db.Exec("DROP TRIGGER reject_expense"); err != nil {
		t.Fatal(err)
	}
	checkJSON(t, expenseCSV(t, owner, server.URL, fixture, "import", key, "", http.StatusOK), `"created":2`)
}
