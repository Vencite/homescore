CREATE TABLE mail_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    settings TEXT NOT NULL,
    secret BLOB,
    last_test TEXT NOT NULL DEFAULT '',
    test_result TEXT NOT NULL DEFAULT ''
);
CREATE TABLE password_resets (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    digest BLOB NOT NULL UNIQUE,
    expires INTEGER NOT NULL
);
CREATE TRIGGER invalidate_password_reset AFTER UPDATE OF password_hash, email, active ON users
BEGIN
    DELETE FROM password_resets WHERE user_id = OLD.id;
END;
