CREATE TABLE reminders (
 id TEXT PRIMARY KEY,
 household TEXT NOT NULL REFERENCES households(id),
 sender TEXT NOT NULL REFERENCES users(id),
 recipient TEXT NOT NULL REFERENCES users(id),
 sender_name TEXT NOT NULL,
 recipient_name TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('text','catalogue')),
 text TEXT NOT NULL,
 task TEXT REFERENCES tasks(id),
 note TEXT NOT NULL,
 due TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','done','dismissed','cancelled')),
 created TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 updated TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 resolved TEXT,
 completion TEXT UNIQUE REFERENCES completions(id) DEFERRABLE INITIALLY DEFERRED,
 CHECK(completion IS NULL OR status='done'),
 CHECK(sender <> recipient),
 CHECK((kind='text' AND task IS NULL AND note='') OR (kind='catalogue' AND task IS NOT NULL))
);
CREATE INDEX reminders_received ON reminders(recipient,status,due,created,id);
CREATE INDEX reminders_sent ON reminders(sender,status,due,created,id);
CREATE INDEX reminders_sender_created ON reminders(sender,created);
CREATE TABLE reminder_requests (
 sender TEXT NOT NULL REFERENCES users(id),
 request_key TEXT NOT NULL,
 payload_hash BLOB NOT NULL,
 reminder TEXT NOT NULL REFERENCES reminders(id),
 PRIMARY KEY(sender,request_key)
);
CREATE TRIGGER reminders_recipient_inactive AFTER UPDATE OF active ON users
WHEN OLD.active AND NOT NEW.active
BEGIN
 UPDATE reminders SET status='cancelled',resolved=strftime('%Y-%m-%dT%H:%M:%fZ','now'),updated=strftime('%Y-%m-%dT%H:%M:%fZ','now')
 WHERE recipient=NEW.id AND status='pending';
END;
CREATE TRIGGER reminders_completion_deleted AFTER DELETE ON completions
BEGIN
 UPDATE reminders
 SET status=CASE WHEN (SELECT active FROM users WHERE id=recipient) THEN 'pending' ELSE 'cancelled' END,
     resolved=CASE WHEN (SELECT active FROM users WHERE id=recipient) THEN NULL ELSE strftime('%Y-%m-%dT%H:%M:%fZ','now') END,
     updated=strftime('%Y-%m-%dT%H:%M:%fZ','now'),completion=NULL
 WHERE completion=OLD.id;
END;
