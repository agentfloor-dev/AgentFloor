-- Share content lives in D1 (no R2): Markdown in share_content, images as base64 rows.
ALTER TABLE shares ADD COLUMN bytes INTEGER NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS share_content (share_id TEXT PRIMARY KEY, markdown TEXT NOT NULL, image_count INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS share_images (share_id TEXT NOT NULL, n INTEGER NOT NULL, mime TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (share_id, n));
