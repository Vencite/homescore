ALTER TABLE categories ADD COLUMN deleted INTEGER NOT NULL DEFAULT 0;
CREATE TABLE household_preferences (
  id INTEGER PRIMARY KEY CHECK(id=1),
  excluded_category TEXT REFERENCES categories(id)
);
INSERT INTO household_preferences VALUES (1,'cooking');
