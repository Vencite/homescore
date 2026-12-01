ALTER TABLE categories ADD COLUMN icon TEXT NOT NULL DEFAULT '';
PRAGMA defer_foreign_keys=ON;
CREATE TEMP TABLE saved_users AS SELECT * FROM users;
-- Dropping the old parent cascades to sessions. Restore them in the same transaction.
CREATE TEMP TABLE saved_sessions AS SELECT * FROM sessions;
DROP TABLE users;
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  household TEXT NOT NULL REFERENCES households(id),
  role TEXT NOT NULL CHECK(role IN ('owner','member')),
  email TEXT NOT NULL,
  name TEXT NOT NULL,
  password_hash BLOB NOT NULL,
  avatar BLOB,
  avatar_type TEXT,
  avatar_version TEXT,
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1))
);
INSERT INTO users(id, household, role, email, name, password_hash, avatar, avatar_type, avatar_version)
SELECT id, household, role, email, name, password_hash, avatar, avatar_type, avatar_version FROM saved_users;
DROP TABLE saved_users;
INSERT INTO sessions SELECT * FROM saved_sessions;
DROP TABLE saved_sessions;
CREATE UNIQUE INDEX users_active_role ON users(role) WHERE active=1;
CREATE UNIQUE INDEX users_active_email ON users(email) WHERE active=1;
