-- Meeting sessions: one meeting quota unit each, refunded if transcription fails.
CREATE TABLE IF NOT EXISTS meeting_sessions (
  id TEXT PRIMARY KEY,
  visitor_key TEXT NOT NULL,
  ip_key TEXT NOT NULL,
  day TEXT NOT NULL,
  steps_used INTEGER NOT NULL DEFAULT 0,
  max_steps INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  transcribed INTEGER NOT NULL DEFAULT 0,
  refunded INTEGER NOT NULL DEFAULT 0
);
