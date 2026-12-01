-- Longest recording each meeting may have, fixed at /start from the visitor's holder tier
-- (15 min for everyone, 30 for Holders, 45 for Supporters). Older rows keep the 15-minute default.
ALTER TABLE meeting_sessions ADD COLUMN max_seconds INTEGER NOT NULL DEFAULT 900;
