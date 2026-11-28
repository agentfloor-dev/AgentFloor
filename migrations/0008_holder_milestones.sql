-- The first time the official token's holder count reached each milestone (50, 100, 250, ...).
-- The office throws a party for a week after a new one.
CREATE TABLE IF NOT EXISTS holder_milestones (
  token TEXT NOT NULL,
  n INTEGER NOT NULL,
  reached_at INTEGER NOT NULL,
  PRIMARY KEY (token, n)
);
