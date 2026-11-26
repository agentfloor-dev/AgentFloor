-- Last time background housekeeping ran (replaces a cron trigger).
CREATE TABLE IF NOT EXISTS maintenance (key TEXT PRIMARY KEY, ran_at INTEGER NOT NULL);
