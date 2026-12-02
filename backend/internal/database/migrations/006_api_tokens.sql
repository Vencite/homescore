CREATE TABLE api_tokens (
 user_id TEXT PRIMARY KEY REFERENCES users(id),
 digest BLOB NOT NULL UNIQUE,
 issued TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
