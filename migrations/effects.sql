-- Esogram effects catalogue, saves and post effect link.
-- Apply from the repo root:
--   npx wrangler d1 execute Esogram --remote --config worker/wrangler.toml --file=migrations/effects.sql
--
-- No MEDIA_CDN_URL is configured for Worker esogram-api, so seed thumbnail
-- and asset URLs use the live Worker media origin.

CREATE TABLE IF NOT EXISTS effects (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  creator_user_id TEXT,
  creator_handle TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'trending',
  engine_type TEXT NOT NULL DEFAULT 'lut',
  thumbnail_url TEXT NOT NULL,
  asset_url TEXT,
  asset_hash TEXT,
  params_json TEXT,
  uses_count INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_effects_category_uses
  ON effects (is_active, category, uses_count DESC);

CREATE TABLE IF NOT EXISTS effect_saves (
  user_id TEXT NOT NULL,
  effect_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, effect_id)
);

CREATE INDEX IF NOT EXISTS idx_effect_saves_user
  ON effect_saves (user_id, created_at DESC);

-- SQLite has no ADD COLUMN IF NOT EXISTS. Match the existing worker/migrations
-- style: run this once on a database that does not have posts.effect_id yet.
ALTER TABLE posts ADD COLUMN effect_id TEXT;

CREATE INDEX IF NOT EXISTS idx_posts_effect_created
  ON posts (effect_id, created_at DESC);

INSERT OR IGNORE INTO effects (
  id, slug, name, creator_user_id, creator_handle, category, engine_type,
  thumbnail_url, asset_url, asset_hash, params_json, uses_count, is_active, created_at
) VALUES
  (
    'fx_beauty_plus', 'beauty-plus', 'Beauty Plus', NULL, 'filter_lab', 'trending', 'lut',
    'https://esogram-api.davidelvisaghamomwan.workers.dev/media/effects/fx_beauty_plus/thumbnail.webp',
    'https://esogram-api.davidelvisaghamomwan.workers.dev/media/effects/fx_beauty_plus/asset.cube',
    NULL, '{}', 0, 1, CAST(strftime('%s', 'now') AS INTEGER)
  ),
  (
    'fx_soft_glow', 'soft-glow', 'Soft Glow', NULL, 'esogram', 'beauty', 'lut',
    'https://esogram-api.davidelvisaghamomwan.workers.dev/media/effects/fx_soft_glow/thumbnail.webp',
    'https://esogram-api.davidelvisaghamomwan.workers.dev/media/effects/fx_soft_glow/asset.cube',
    NULL, '{}', 0, 1, CAST(strftime('%s', 'now') AS INTEGER)
  ),
  (
    'fx_retro_film', 'retro-film', 'Retro Film', NULL, 'esogram', 'color', 'lut',
    'https://esogram-api.davidelvisaghamomwan.workers.dev/media/effects/fx_retro_film/thumbnail.webp',
    'https://esogram-api.davidelvisaghamomwan.workers.dev/media/effects/fx_retro_film/asset.cube',
    NULL, '{}', 0, 1, CAST(strftime('%s', 'now') AS INTEGER)
  ),
  (
    'fx_mono_noir', 'mono-noir', 'Mono Noir', NULL, 'esogram', 'color', 'lut',
    'https://esogram-api.davidelvisaghamomwan.workers.dev/media/effects/fx_mono_noir/thumbnail.webp',
    'https://esogram-api.davidelvisaghamomwan.workers.dev/media/effects/fx_mono_noir/asset.cube',
    NULL, '{}', 0, 1, CAST(strftime('%s', 'now') AS INTEGER)
  );
