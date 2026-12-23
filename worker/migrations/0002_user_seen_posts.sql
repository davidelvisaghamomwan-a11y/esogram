-- Three-tier Following feed ranking: per-viewer seen-video tracking.
-- The Worker also creates this table on its first request (see ensureSchema
-- in src/index.js).

CREATE TABLE IF NOT EXISTS user_seen_posts (
  user_id TEXT NOT NULL,
  post_id TEXT NOT NULL,
  first_seen_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, post_id)
);

CREATE INDEX IF NOT EXISTS idx_user_seen_posts_user_last ON user_seen_posts (user_id, last_seen_at);
