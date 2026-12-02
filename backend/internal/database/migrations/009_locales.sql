ALTER TABLE household_preferences ADD COLUMN locale TEXT NOT NULL DEFAULT 'pl' CHECK (locale IN ('pl', 'en'));
ALTER TABLE users ADD COLUMN locale TEXT CHECK (locale IN ('pl', 'en'));
ALTER TABLE categories ADD COLUMN system_name INTEGER NOT NULL DEFAULT 0 CHECK (system_name IN (0, 1));
