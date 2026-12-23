CREATE TABLE IF NOT EXISTS auto_music_cache (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    context_key TEXT NOT NULL, payload TEXT NOT NULL, expires_at INTEGER NOT NULL
  );
CREATE TABLE IF NOT EXISTS auto_music_dismissals (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    track_id TEXT NOT NULL, artist TEXT NOT NULL, dismissed_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, track_id)
  );
CREATE INDEX IF NOT EXISTS idx_audio_saves_user_date ON audio_saves(user_id, created_at DESC, audio_id);
CREATE INDEX IF NOT EXISTS idx_auto_music_cache_expiry ON auto_music_cache(expires_at);
CREATE INDEX IF NOT EXISTS idx_auto_music_dismissals_time ON auto_music_dismissals(dismissed_at);
