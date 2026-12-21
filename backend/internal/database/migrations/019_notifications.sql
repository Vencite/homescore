CREATE TABLE notification_preferences (
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 document TEXT NOT NULL CHECK(json_valid(document) AND json_type(document)='object')
);
CREATE TABLE notification_log (
 kind TEXT NOT NULL,
 key TEXT NOT NULL,
 created INTEGER NOT NULL,
 PRIMARY KEY(kind,key)
) WITHOUT ROWID;
