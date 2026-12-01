CREATE TABLE tasks_next (
  id TEXT PRIMARY KEY,
  room TEXT REFERENCES rooms(id),
  category TEXT NOT NULL REFERENCES categories(id),
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 160),
  description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 2000),
  points REAL NOT NULL CHECK (points > 0 AND points <= 100),
  task_type TEXT NOT NULL CHECK (task_type IN ('quick', 'normal', 'big', 'seasonal')),
  cadence_type TEXT NOT NULL CHECK (cadence_type IN ('interval', 'on_demand')),
  interval_days INTEGER NOT NULL CHECK (interval_days BETWEEN 0 AND 36500 AND (cadence_type = 'on_demand' OR interval_days >= 1)),
  counts_toward_weekly_goal INTEGER NOT NULL DEFAULT 1,
  priority INTEGER NOT NULL DEFAULT 0 CHECK (priority BETWEEN 0 AND 1000000),
  is_active INTEGER NOT NULL DEFAULT 1,
  archived_at TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL REFERENCES users(id),
  min_gap_days INTEGER NOT NULL DEFAULT 0 CHECK (min_gap_days BETWEEN 0 AND 36500),
  estimated_minutes INTEGER NOT NULL DEFAULT 0 CHECK (estimated_minutes BETWEEN 0 AND 1440),
  aliases TEXT NOT NULL DEFAULT '' CHECK (length(aliases) <= 300),
  need_since TEXT
);
INSERT INTO tasks_next (id,room,category,name,description,points,task_type,cadence_type,interval_days,counts_toward_weekly_goal,priority,is_active,archived_at,created_by)
SELECT id,room,category,name,description,points,task_type,cadence_type,interval_days,counts_toward_weekly_goal,priority,is_active,archived_at,created_by FROM tasks;

CREATE TABLE completions_next (
  id TEXT PRIMARY KEY,
  task TEXT REFERENCES tasks_next(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  completed_at TEXT NOT NULL,
  week_start TEXT NOT NULL,
  counts_toward_goal INTEGER NOT NULL,
  created TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  points REAL NOT NULL,
  task_name TEXT NOT NULL,
  room TEXT REFERENCES rooms(id),
  room_name TEXT NOT NULL,
  room_icon TEXT NOT NULL,
  category TEXT NOT NULL REFERENCES categories(id),
  category_name TEXT NOT NULL,
  category_kind TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT ''
);

INSERT INTO completions_next SELECT * FROM completions ORDER BY rowid;
DROP TABLE completions;
DROP TABLE tasks;
ALTER TABLE tasks_next RENAME TO tasks;
ALTER TABLE completions_next RENAME TO completions;
CREATE INDEX completions_date ON completions(completed_at,created);
CREATE INDEX completions_task_date ON completions(task,completed_at);
CREATE INDEX completions_week ON completions(week_start,completed_at);
