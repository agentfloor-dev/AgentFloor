-- Verified $AGFL holders: a browser (hashed visitor id) linked to the wallet that signed for it.
-- Re-checked every few hours; the tier unlocks perks inside the office (limits, lounge, outfits, votes).
CREATE TABLE IF NOT EXISTS holder_links (
  visitor_key TEXT PRIMARY KEY,
  address TEXT NOT NULL,
  tier INTEGER NOT NULL,
  balance TEXT NOT NULL,
  balance_now TEXT NOT NULL DEFAULT '0',
  checked_at INTEGER NOT NULL,
  linked_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS holder_links_address ON holder_links (address);

-- Holder votes: one wallet, one vote per poll (not weighted by balance).
CREATE TABLE IF NOT EXISTS polls (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  question TEXT NOT NULL,
  options TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  closes_at INTEGER,
  closed INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS poll_votes (
  poll_id INTEGER NOT NULL,
  address TEXT NOT NULL,
  option INTEGER NOT NULL,
  voted_at INTEGER NOT NULL,
  PRIMARY KEY (poll_id, address)
);
