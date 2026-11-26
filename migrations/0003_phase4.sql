-- Web search cache (24h), monthly Tavily usage, and searches per team task.
CREATE TABLE IF NOT EXISTS search_cache (query TEXT PRIMARY KEY, created_at INTEGER NOT NULL, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS search_usage (month TEXT PRIMARY KEY, count INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS task_searches (task_id TEXT PRIMARY KEY, used INTEGER NOT NULL DEFAULT 0);
