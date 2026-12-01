CREATE TABLE households (
  id TEXT PRIMARY KEY CHECK (id = 'home'),
  name TEXT NOT NULL
);
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  household TEXT NOT NULL REFERENCES households(id),
  role TEXT NOT NULL UNIQUE CHECK (role IN ('owner', 'member')),
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash BLOB NOT NULL,
  avatar BLOB,
  avatar_type TEXT,
  avatar_version TEXT
);
CREATE TABLE sessions (
  token_hash BLOB PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);
CREATE INDEX sessions_expiry ON sessions(expires);
CREATE TABLE rooms (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
  icon TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
  builtin INTEGER NOT NULL DEFAULT 0,
  kind TEXT NOT NULL CHECK (kind IN ('cleaning', 'cooking', 'pets', 'other')),
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1
);
INSERT INTO categories(id, name, kind, sort_order, builtin) VALUES
  ('cleaning', 'Sprzątanie', 'cleaning', 1, 1), ('cooking', 'Gotowanie', 'cooking', 2, 1),
  ('pets', 'Zwierzęta', 'pets', 3, 1), ('other', 'Inne', 'other', 4, 1);
CREATE TABLE tasks (
  id TEXT PRIMARY KEY,
  room TEXT NOT NULL REFERENCES rooms(id),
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
  created_by TEXT NOT NULL REFERENCES users(id)
);
CREATE TABLE completions (
  id TEXT PRIMARY KEY,
  task TEXT NOT NULL REFERENCES tasks(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  completed_at TEXT NOT NULL,
  created TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  points REAL NOT NULL,
  task_name TEXT NOT NULL,
  room TEXT NOT NULL REFERENCES rooms(id),
  room_name TEXT NOT NULL,
  room_icon TEXT NOT NULL,
  category TEXT NOT NULL REFERENCES categories(id),
  category_name TEXT NOT NULL,
  category_kind TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT ''
);
CREATE INDEX completions_date ON completions(completed_at, created);
CREATE INDEX completions_task_date ON completions(task, completed_at);
CREATE TABLE weekly_goals (
  week_start TEXT PRIMARY KEY,
  target_points REAL NOT NULL CHECK (target_points BETWEEN 0 AND 10000),
  created TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
