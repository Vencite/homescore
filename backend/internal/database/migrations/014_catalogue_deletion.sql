ALTER TABLE tasks ADD COLUMN deleted INTEGER NOT NULL DEFAULT 0 CHECK(deleted IN (0,1));
ALTER TABLE rooms ADD COLUMN deleted INTEGER NOT NULL DEFAULT 0 CHECK(deleted IN (0,1));
ALTER TABLE reminders ADD COLUMN cancellation_reason TEXT NOT NULL DEFAULT '';

DROP TRIGGER reminders_completion_deleted;
CREATE TRIGGER reminders_completion_deleted AFTER DELETE ON completions
BEGIN
 UPDATE reminders
 SET status=CASE WHEN (SELECT active FROM users WHERE id=recipient)
                       AND NOT EXISTS(SELECT 1 FROM tasks WHERE id=task AND deleted)
                 THEN 'pending' ELSE 'cancelled' END,
     cancellation_reason=CASE WHEN EXISTS(SELECT 1 FROM tasks WHERE id=task AND deleted)
                              THEN 'catalog_task_deleted' ELSE '' END,
     resolved=CASE WHEN (SELECT active FROM users WHERE id=recipient)
                     AND NOT EXISTS(SELECT 1 FROM tasks WHERE id=task AND deleted)
              THEN NULL ELSE strftime('%Y-%m-%dT%H:%M:%fZ','now') END,
     updated=strftime('%Y-%m-%dT%H:%M:%fZ','now'),completion=NULL
 WHERE completion=OLD.id;
END;
