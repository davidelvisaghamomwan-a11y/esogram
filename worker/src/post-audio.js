// Original tracks point at the source video. Its embedded audio is the source
// of truth; no separate R2 object is needed to create or backfill a track.
export async function ensurePostAudio(env) {
  const missing = "media_type = 'video' AND image_key <> '' AND COALESCE(audio_track_id, '') = ''";
  const attach = `SET audio_track_id = 'audio-original-' || id,
    audio_title = 'Original audio',
    audio_artist = (SELECT username FROM users WHERE users.id = posts.user_id)`;
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS original_audio (
      id TEXT PRIMARY KEY, source_post_id TEXT NOT NULL UNIQUE, owner_id TEXT NOT NULL
    )`),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_posts_audio_track ON posts(audio_track_id)'),
    env.DB.prepare(`CREATE TRIGGER IF NOT EXISTS attach_original_post_audio
      AFTER INSERT ON posts WHEN NEW.media_type = 'video' AND NEW.image_key <> ''
        AND COALESCE(NEW.audio_track_id, '') = ''
      BEGIN
        INSERT INTO original_audio (id, source_post_id, owner_id)
          VALUES ('audio-original-' || NEW.id, NEW.id, NEW.user_id);
        UPDATE posts ${attach} WHERE id = NEW.id;
      END`),
    env.DB.prepare(`INSERT OR IGNORE INTO posts (id, user_id, image_key, poster_key, media_type, caption, created_at)
      SELECT p.id, p.character_id, p.media_key, p.poster_key, p.media_type, p.body, p.created_at
      FROM ai_character_posts p JOIN ai_characters c ON c.id = p.character_id AND c.active = 1
      JOIN users u ON u.id = c.id AND u.is_ai = 1
      WHERE p.media_type = 'video' AND p.media_key <> ''
        AND NOT EXISTS (SELECT 1 FROM posts existing WHERE existing.id=p.id)`),
    env.DB.prepare(`INSERT OR IGNORE INTO original_audio (id, source_post_id, owner_id)
      SELECT 'audio-original-' || id, id, user_id FROM posts WHERE deleted_at IS NULL AND ${missing}`),
    env.DB.prepare(`UPDATE posts ${attach} WHERE deleted_at IS NULL AND ${missing}`),
  ]);
}
