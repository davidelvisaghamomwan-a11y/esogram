-- Esogram AR Effects Library metadata, favourites and download records.
CREATE TABLE IF NOT EXISTS ar_effects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL,
  kind TEXT NOT NULL,
  style TEXT NOT NULL,
  palette TEXT NOT NULL DEFAULT '[]',
  tags TEXT NOT NULL DEFAULT '[]',
  is_new INTEGER NOT NULL DEFAULT 0,
  trending_rank INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 1,
  engine TEXT NOT NULL DEFAULT 'jeeliz-facefilter',
  engine_version TEXT NOT NULL DEFAULT '3.4.3',
  thumbnail_key TEXT,
  asset_key TEXT,
  status TEXT NOT NULL DEFAULT 'approved',
  licence_name TEXT NOT NULL DEFAULT '',
  licence_url TEXT,
  commercial_use TEXT NOT NULL DEFAULT '',
  attribution TEXT NOT NULL DEFAULT '',
  attribution_required INTEGER NOT NULL DEFAULT 0,
  interactive INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ar_effects_category ON ar_effects(status, category, sort_order);
CREATE INDEX IF NOT EXISTS idx_ar_effects_trending ON ar_effects(status, trending_rank, sort_order);
CREATE TABLE IF NOT EXISTS ar_effect_favorites (
  user_id TEXT NOT NULL,
  effect_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, effect_id)
);
CREATE INDEX IF NOT EXISTS idx_ar_effect_favorites_user ON ar_effect_favorites(user_id, created_at DESC);
CREATE TABLE IF NOT EXISTS ar_effect_downloads (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  effect_id TEXT NOT NULL,
  platform TEXT NOT NULL DEFAULT '',
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ar_effect_downloads_user ON ar_effect_downloads(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ar_effect_downloads_effect ON ar_effect_downloads(effect_id, created_at DESC);
