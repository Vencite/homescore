ALTER TABLE completions RENAME TO previous_completions;
CREATE TABLE completions (
  id TEXT PRIMARY KEY,
  task TEXT REFERENCES tasks(id),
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

INSERT INTO completions (id,task,user_id,completed_at,week_start,counts_toward_goal,created,points,task_name,room,room_name,room_icon,category,category_name,category_kind,note)
SELECT id,task,user_id,completed_at,date(completed_at,'-6 days','weekday 1'),1,created,points,task_name,room,room_name,room_icon,category,category_name,category_kind,note
FROM previous_completions ORDER BY rowid;
DROP TABLE previous_completions;
CREATE INDEX completions_date ON completions(completed_at,created);
CREATE INDEX completions_task_date ON completions(task,completed_at);
CREATE INDEX completions_week ON completions(week_start,completed_at);
CREATE TABLE completion_requests (
  user_id TEXT NOT NULL REFERENCES users(id),
  request_key TEXT NOT NULL,
  payload_hash BLOB NOT NULL,
  completion_id TEXT NOT NULL,
  PRIMARY KEY (user_id, request_key)
);
ALTER TABLE weekly_goals RENAME TO previous_weekly_goals;
CREATE TABLE weekly_goals (
  week_start TEXT PRIMARY KEY,
  target_points REAL NOT NULL CHECK (target_points >= 0),
  created TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
INSERT INTO weekly_goals SELECT * FROM previous_weekly_goals;
DROP TABLE previous_weekly_goals;
