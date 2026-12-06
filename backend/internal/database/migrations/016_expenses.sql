ALTER TABLE household_preferences ADD COLUMN expense_currency TEXT NOT NULL DEFAULT 'PLN';
ALTER TABLE household_preferences ADD COLUMN expense_currency_locked INTEGER NOT NULL DEFAULT 0 CHECK (expense_currency_locked IN (0,1));

CREATE TABLE expense_categories (
  id TEXT PRIMARY KEY,
  household TEXT NOT NULL REFERENCES households(id),
  name TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  UNIQUE (household,name)
);
CREATE TABLE expenses (
  id TEXT PRIMARY KEY,
  household TEXT NOT NULL REFERENCES households(id),
  title TEXT NOT NULL DEFAULT '',
  amount_minor INTEGER NOT NULL CHECK (amount_minor BETWEEN 1 AND 1000000000000),
  currency TEXT NOT NULL,
  date TEXT NOT NULL,
  payer_id TEXT NOT NULL REFERENCES users(id),
  category_id TEXT REFERENCES expense_categories(id),
  note TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL REFERENCES users(id),
  updated_by TEXT NOT NULL REFERENCES users(id),
  created TEXT NOT NULL,
  updated TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
  location TEXT CHECK (location IS NULL OR (json_valid(location) AND json_type(location)='object'))
);
CREATE INDEX expense_dates ON expenses(household,date DESC,created DESC,id DESC);
CREATE INDEX expense_payers ON expenses(household,payer_id,date);
CREATE INDEX expense_categories_used ON expenses(household,category_id,date);
CREATE TABLE expense_allocations (
  expense_id TEXT NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
  member_id TEXT NOT NULL REFERENCES users(id),
  amount_minor INTEGER NOT NULL CHECK (amount_minor BETWEEN 1 AND 1000000000000),
  PRIMARY KEY(expense_id,member_id)
);
CREATE INDEX expense_allocation_member ON expense_allocations(member_id,expense_id);

-- Keep retry identities after deletion without retaining the deleted expense.
CREATE TABLE expense_requests (
  household TEXT NOT NULL REFERENCES households(id),
  actor TEXT NOT NULL REFERENCES users(id),
  key TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  expense_id TEXT REFERENCES expenses(id) ON DELETE SET NULL,
  response TEXT,
  PRIMARY KEY(household,actor,key)
);
CREATE TRIGGER expense_request_erase BEFORE DELETE ON expenses BEGIN
  UPDATE expense_requests SET response=NULL WHERE expense_id=OLD.id;
END;
CREATE INDEX expense_request_expense ON expense_requests(expense_id);
CREATE TABLE expense_csv_refs (
  household TEXT NOT NULL REFERENCES households(id),
  ref TEXT NOT NULL,
  expense_id TEXT REFERENCES expenses(id) ON DELETE SET NULL,
  PRIMARY KEY(household,ref)
);
CREATE INDEX expense_csv_expense ON expense_csv_refs(expense_id);
CREATE TABLE expense_csv_batches (
  household TEXT NOT NULL REFERENCES households(id),
  actor TEXT NOT NULL REFERENCES users(id),
  confirmation TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  PRIMARY KEY(household,actor,confirmation)
);
