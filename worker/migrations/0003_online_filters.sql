-- PhotDev online filters: validated metadata and R2 download state.
CREATE TABLE IF NOT EXISTS photdev_filters (
  id TEXT PRIMARY KEY,
  film TEXT NOT NULL,
  maker TEXT NOT NULL,
  medium TEXT NOT NULL,
  preset_id TEXT NOT NULL,
  variants INTEGER NOT NULL DEFAULT 1,
  category TEXT NOT NULL,
  preview_url TEXT,
  lut_key TEXT,
  lut_url TEXT,
  lut_size INTEGER,
  lut_sha256 TEXT,
  licence TEXT NOT NULL,
  attribution TEXT NOT NULL,
  redistribution_status TEXT NOT NULL DEFAULT 'review_required',
  commercial_use TEXT NOT NULL,
  download_status TEXT NOT NULL DEFAULT 'not_downloaded',
  updated_at TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'photdev',
  source_url TEXT,
  source_file_url TEXT,
  source_zip_member TEXT,
  source_sha256 TEXT,
  licence_url TEXT,
  attribution_required INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_photdev_filters_category ON photdev_filters(category, film);
CREATE INDEX IF NOT EXISTS idx_photdev_filters_source ON photdev_filters(source, film);
CREATE TABLE IF NOT EXISTS photdev_cache (
  cache_key TEXT PRIMARY KEY,
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS online_filter_favorites (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  filter_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(user_id, filter_id)
);
CREATE INDEX IF NOT EXISTS idx_online_filter_favorites_user ON online_filter_favorites(user_id, created_at DESC);
CREATE TABLE IF NOT EXISTS online_filter_recents (
  user_id TEXT NOT NULL,
  filter_id TEXT NOT NULL,
  used_at TEXT NOT NULL,
  PRIMARY KEY(user_id, filter_id)
);
CREATE INDEX IF NOT EXISTS idx_online_filter_recents_user ON online_filter_recents(user_id, used_at DESC);
