CREATE TABLE push_key (
 id INTEGER PRIMARY KEY CHECK(id=1),
 private BLOB NOT NULL CHECK(length(private)=32)
);
CREATE TABLE push_subscriptions (
 endpoint TEXT PRIMARY KEY,
 session BLOB NOT NULL REFERENCES sessions(token_hash) ON DELETE CASCADE,
 p256dh BLOB NOT NULL,
 auth BLOB NOT NULL
);
CREATE INDEX push_subscriptions_session ON push_subscriptions(session);
ALTER TABLE reminders ADD COLUMN due_notified TEXT NOT NULL DEFAULT '';
