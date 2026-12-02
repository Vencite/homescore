ALTER TABLE api_tokens RENAME TO single_api_tokens;
CREATE TABLE api_tokens (
 id TEXT PRIMARY KEY,
 user_id TEXT NOT NULL REFERENCES users(id),
 name TEXT NOT NULL,
 digest BLOB NOT NULL UNIQUE,
 scopes TEXT NOT NULL,
 issued TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 expires TEXT
);
CREATE INDEX api_tokens_account ON api_tokens(user_id);
INSERT INTO api_tokens(id,user_id,name,digest,scopes,issued)
SELECT lower(hex(randomblob(16))),user_id,'Hermes',digest,'["read","completions:write"]',issued FROM single_api_tokens;
DROP TABLE single_api_tokens;
