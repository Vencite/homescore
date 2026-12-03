ALTER TABLE tasks ADD COLUMN scope TEXT NOT NULL DEFAULT 'shared' CHECK (scope IN ('shared','personal'));
ALTER TABLE tasks ADD COLUMN active_months INTEGER NOT NULL DEFAULT 0 CHECK (active_months BETWEEN 0 AND 4095);

CREATE TABLE task_needs (
  task TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  marked_at TEXT NOT NULL,
  PRIMARY KEY (task,user_id)
) WITHOUT ROWID;

CREATE TABLE task_coverage (
  parent TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  child TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  PRIMARY KEY (parent,child),
  CHECK (parent <> child)
) WITHOUT ROWID;
CREATE INDEX task_coverage_child ON task_coverage(child);

CREATE TABLE completion_coverage (
  completion TEXT NOT NULL REFERENCES completions(id) ON DELETE CASCADE,
  child TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  scope TEXT NOT NULL CHECK (scope IN ('shared','personal')),
  PRIMARY KEY (completion,child)
) WITHOUT ROWID;
CREATE INDEX completion_coverage_child ON completion_coverage(child);
CREATE INDEX completions_task_subject ON completions(task,user_id,completed_at DESC,created DESC);

CREATE VIEW task_executions AS
SELECT task, user_id, completed_at, created, rowid AS sequence, NULL AS covered_by, NULL AS coverage_scope
FROM completions WHERE task IS NOT NULL
UNION ALL
SELECT c.child, l.user_id, l.completed_at, l.created, l.rowid, l.task_name, c.scope
FROM completion_coverage c JOIN completions l ON l.id=c.completion;
