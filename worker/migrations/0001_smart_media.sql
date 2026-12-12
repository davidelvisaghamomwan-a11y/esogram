-- Smart Media Engine: media metadata beside every post.
--
-- The Worker also applies these columns on its first request (see ensureSchema
-- in src/index.js), so an existing database upgrades by itself. Keeping them
-- here means a fresh or hand-managed database can be brought up in one step:
--
--   cd worker
--   npx wrangler d1 migrations apply Esogram --remote
--
-- Every statement is additive and nullable, so old rows keep NULL and the feed
-- keeps using image_key. Nothing is dropped and no row is rewritten.

ALTER TABLE posts ADD COLUMN thumb_key TEXT;
ALTER TABLE posts ADD COLUMN preview_key TEXT;
ALTER TABLE posts ADD COLUMN original_key TEXT;
ALTER TABLE posts ADD COLUMN mime_type TEXT;
ALTER TABLE posts ADD COLUMN original_bytes INTEGER;
ALTER TABLE posts ADD COLUMN optimized_bytes INTEGER;
ALTER TABLE posts ADD COLUMN original_width INTEGER;
ALTER TABLE posts ADD COLUMN original_height INTEGER;
ALTER TABLE posts ADD COLUMN optimized_width INTEGER;
ALTER TABLE posts ADD COLUMN optimized_height INTEGER;
ALTER TABLE posts ADD COLUMN duration_ms INTEGER;
ALTER TABLE posts ADD COLUMN frame_rate REAL;
ALTER TABLE posts ADD COLUMN compression_format TEXT;
ALTER TABLE posts ADD COLUMN quality TEXT;
ALTER TABLE posts ADD COLUMN upload_status TEXT NOT NULL DEFAULT 'ready';
