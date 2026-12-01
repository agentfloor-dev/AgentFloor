-- Partner tokens ($PAPA): which partner's holding gave a browser its tier or badge (null when none).
ALTER TABLE holder_links ADD COLUMN partner TEXT;
