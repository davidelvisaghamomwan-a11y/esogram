-- AI reel understanding and similar-viewer signal lookup index.
CREATE TABLE IF NOT EXISTS reel_intelligence (
  post_id TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'ready',
  topics_json TEXT NOT NULL DEFAULT '[]',
  hashtags_json TEXT NOT NULL DEFAULT '[]',
  visual_tags_json TEXT NOT NULL DEFAULT '[]',
  audio_tags_json TEXT NOT NULL DEFAULT '[]',
  mood TEXT,
  language TEXT,
  summary TEXT,
  transcript TEXT,
  model TEXT,
  analyzed_at TEXT,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_reel_intelligence_status ON reel_intelligence (status, updated_at);
CREATE INDEX IF NOT EXISTS idx_ranking_signals_post ON ranking_signals (post_id, created_at DESC);
