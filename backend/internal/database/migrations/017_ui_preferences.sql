CREATE TABLE user_ui_preferences (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL CHECK (revision BETWEEN 1 AND 9007199254740991),
  document TEXT NOT NULL CHECK (json_valid(document) AND json_type(document) = 'object')
);
