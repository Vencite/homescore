ALTER TABLE completions ADD COLUMN created_by TEXT REFERENCES users(id);
