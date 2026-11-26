-- Phase 5: public read-only share links. Content lives in R2 under "<id>/".
CREATE TABLE IF NOT EXISTS shares (
  id TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  delete_token_hash TEXT NOT NULL,
  report_count INTEGER NOT NULL DEFAULT 0,
  hidden INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS shares_expires ON shares (expires_at);
-- One report per IP per share.
CREATE TABLE IF NOT EXISTS share_reports (
  share_id TEXT NOT NULL,
  ip_key TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (share_id, ip_key)
);
