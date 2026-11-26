-- Daily usage counters per visitor key / IP key and kind (task, chat, meeting, image)
CREATE TABLE IF NOT EXISTS usage_daily (
  key TEXT NOT NULL,
  day TEXT NOT NULL,
  kind TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (key, day, kind)
);

-- Global LLM spend per UTC day
CREATE TABLE IF NOT EXISTS budget_daily (
  day TEXT PRIMARY KEY,
  spend_usd REAL NOT NULL DEFAULT 0
);

-- Short-lived team task sessions (one quota unit each)
CREATE TABLE IF NOT EXISTS task_sessions (
  id TEXT PRIMARY KEY,
  visitor_key TEXT NOT NULL,
  steps_used INTEGER NOT NULL DEFAULT 0,
  max_steps INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
