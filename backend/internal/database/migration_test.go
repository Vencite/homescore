package database

import (
	"path/filepath"
	"testing"
)

func TestUpgradeCompletionSnapshots(t *testing.T) {
	ctx := t.Context()
	file := filepath.Join(t.TempDir(), "homescore.sqlite")
	db, err := connect(file)
	if err != nil {
		t.Fatal(err)
	}
	initial, err := migrations.ReadFile("migrations/001_initial.sql")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = db.ExecContext(ctx, string(initial)); err != nil {
		t.Fatal(err)
	}
	_, err = db.ExecContext(ctx, `
 CREATE TABLE schema_migrations(name TEXT PRIMARY KEY);
 INSERT INTO schema_migrations VALUES('001_initial.sql');
 INSERT INTO households VALUES('home','Dom');
 INSERT INTO users (id,household,role,email,name,password_hash) VALUES ('u','home','owner','u@example.com','U','fixture');
 INSERT INTO rooms (id,name) VALUES ('r','Kuchnia');
 INSERT INTO tasks (id,room,category,name,points,task_type,cadence_type,interval_days,counts_toward_weekly_goal,created_by)
 VALUES ('t','r','cleaning','Nowa nazwa',20,'quick','interval',7,0,'u');
 INSERT INTO completions (id,task,user_id,completed_at,points,task_name,room,room_name,room_icon,category,category_name,category_kind,note)
 VALUES('old','t','u','2024-12-29',1.25,'Stara nazwa','r','Stary pokój','','pets','Zwierzęta','pets','Zachowana');
 INSERT INTO weekly_goals(week_start,target_points) VALUES ('2024-12-23',18);
 `)
	if err != nil {
		t.Fatal(err)
	}
	second, err := migrations.ReadFile("migrations/002_completion_weeks.sql")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = db.ExecContext(ctx, string(second)); err != nil {
		t.Fatal(err)
	}
	if _, err = db.ExecContext(ctx, `INSERT INTO schema_migrations VALUES('002_completion_weeks.sql');
	 INSERT INTO completion_requests VALUES ('u','legacy',x'AB','old')`); err != nil {
		t.Fatal(err)
	}
	if err = db.Close(); err != nil {
		t.Fatal(err)
	}
	db, err = Open(ctx, file)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	var week, name, category, note string
	var points, target float64
	var eligible bool
	err = db.QueryRowContext(ctx, `SELECT week_start,task_name,category_kind,note,points,counts_toward_goal,
 (SELECT target_points FROM weekly_goals WHERE week_start=completions.week_start) FROM completions WHERE id='old'`).Scan(&week, &name, &category, &note, &points, &eligible, &target)
	if err != nil {
		t.Fatal(err)
	}
	if week != "2024-12-23" || name != "Stara nazwa" || category != "pets" || note != "Zachowana" || points != 1.25 || !eligible || target != 18 {
		t.Fatalf("historical data changed: %s %s %s %s %v %v %v", week, name, category, note, points, eligible, target)
	}
	var room, typ, logID string
	err = db.QueryRowContext(ctx, `SELECT room,task_type,(SELECT completion_id FROM completion_requests WHERE request_key='legacy') FROM tasks WHERE id='t'`).Scan(&room, &typ, &logID)
	if err != nil {
		t.Fatal(err)
	}
	if room != "r" || typ != "quick" || logID != "old" {
		t.Fatalf("catalog or replay record changed: %s %s %s", room, typ, logID)
	}
	var householdLocale, categoryName string
	var inherited, systemName bool
	err = db.QueryRowContext(ctx, `SELECT p.locale, u.locale IS NULL, c.name, c.system_name
		FROM household_preferences p, users u, categories c WHERE p.id=1 AND u.id='u' AND c.id='other'`).
		Scan(&householdLocale, &inherited, &categoryName, &systemName)
	if err != nil || householdLocale != "pl" || !inherited || categoryName != "Inne" || systemName {
		t.Fatalf("legacy language or built-in name changed: %q %v %q %v: %v", householdLocale, inherited, categoryName, systemName, err)
	}

	var liveTask, liveRoom bool
	err = db.QueryRowContext(ctx, "SELECT NOT t.deleted,NOT r.deleted FROM tasks t JOIN rooms r ON r.id=t.room WHERE t.id='t'").Scan(&liveTask, &liveRoom)
	if err != nil || !liveTask || !liveRoom {
		t.Fatalf("existing catalogue disappeared after upgrade: %v %v (%v)", liveTask, liveRoom, err)
	}

	var violations int
	if err = db.QueryRowContext(ctx, "SELECT COUNT(*) FROM pragma_foreign_key_check").Scan(&violations); err != nil || violations != 0 {
		t.Fatalf("foreign keys: %d %v", violations, err)
	}

}
