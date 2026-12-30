// Original tracks point at the source video. Its embedded audio is the source
// of truth; no separate R2 object is needed to create or backfill a track.
export async function ensurePostAudio(env) {
  const missing = "media_type = 'video' AND image_key <> '' AND COALESCE(audio_track_id, '') = ''";
  const uncredited = "COALESCE(audio_title, '') = '' AND COALESCE(audio_artist, '') = ''";
  const pending = `SELECT count(*) FROM posts WHERE deleted_at IS NULL AND ${missing}
    AND user_id IN (SELECT id FROM users WHERE is_ai = 1)`;
  const attach = `SET audio_track_id = 'audio-original-' || id,
    audio_title = 'Original audio',
    audio_artist = (SELECT username FROM users WHERE users.id = posts.user_id)`;
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS original_audio (
      id TEXT PRIMARY KEY, source_post_id TEXT NOT NULL UNIQUE, owner_id TEXT NOT NULL
    )`),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_posts_audio_track ON posts(audio_track_id)'),
    env.DB.prepare(`INSERT OR IGNORE INTO posts (id, user_id, image_key, poster_key, media_type, caption, created_at)
      SELECT p.id, p.character_id, p.media_key, p.poster_key, p.media_type, p.body, p.created_at
      FROM ai_character_posts p JOIN ai_characters c ON c.id = p.character_id AND c.active = 1
      JOIN users u ON u.id = c.id AND u.is_ai = 1
      WHERE p.media_type = 'video' AND p.media_key <> ''
        AND NOT EXISTS (SELECT 1 FROM posts existing WHERE existing.id=p.id)`),
    // One atomic D1 batch: keep the first run's counts across concurrent cold
    // starts. Refuse to modify any pre-existing ID or even partial song credit.
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS post_audio_migration (
      version INTEGER PRIMARY KEY, pending INTEGER NOT NULL, remaining INTEGER
    )`),
    env.DB.prepare(`INSERT OR IGNORE INTO post_audio_migration (version, pending) VALUES (1, (${pending}))`),
    env.DB.prepare(`CREATE TRIGGER protect_post_credits BEFORE UPDATE OF audio_track_id, audio_title, audio_artist ON posts
      WHEN COALESCE(OLD.audio_track_id, '') <> '' OR COALESCE(OLD.audio_title, '') <> '' OR COALESCE(OLD.audio_artist, '') <> ''
      BEGIN SELECT RAISE(ABORT, 'Existing audio credit'); END`),
    env.DB.prepare(`INSERT OR IGNORE INTO original_audio (id, source_post_id, owner_id)
      SELECT 'audio-original-' || id, id, user_id FROM posts WHERE deleted_at IS NULL AND ${missing} AND ${uncredited}`),
    env.DB.prepare(`UPDATE posts ${attach} WHERE deleted_at IS NULL AND ${missing} AND ${uncredited}`),
    env.DB.prepare('DROP TRIGGER protect_post_credits'),
    env.DB.prepare(`UPDATE post_audio_migration SET remaining = (${pending}) WHERE version = 1 AND remaining IS NULL`),
    env.DB.prepare(`CREATE TRIGGER IF NOT EXISTS attach_original_post_audio
      AFTER INSERT ON posts WHEN NEW.media_type = 'video' AND NEW.image_key <> ''
        AND COALESCE(NEW.audio_track_id, '') = ''
        AND COALESCE(NEW.audio_title, '') = '' AND COALESCE(NEW.audio_artist, '') = ''
      BEGIN
        INSERT INTO original_audio (id, source_post_id, owner_id)
          VALUES ('audio-original-' || NEW.id, NEW.id, NEW.user_id);
        UPDATE posts ${attach} WHERE id = NEW.id;
      END`),
  ]);
}

/**
 * Optional audio fingerprinting via AudD (only runs when env.AUDD_API_TOKEN is set).
 * Returns official { title, artist, album, coverUrl } on match, or null to fall back
 * to the default "Original audio" label.
 */
export async function fingerprintAudioUrl(env, mediaUrl) {
  const token = String(env?.AUDD_API_TOKEN ?? '').trim();
  const url = String(mediaUrl ?? '').trim();
  if (!token || !/^https?:\/\//i.test(url)) return null;
  try {
    const form = new FormData();
    form.append('api_token', token);
    form.append('url', url);
    form.append('return', 'apple_music,spotify');
    const response = await fetch('https://api.audd.io/', {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) return null;
    const data = await response.json();
    const result = data?.result;
    if (data?.status !== 'success' || !result?.title || !result?.artist) return null;
    return {
      title: String(result.title).trim().slice(0, 80),
      artist: String(result.artist).trim().slice(0, 60),
      album: result.album ? String(result.album).trim().slice(0, 80) : null,
      coverUrl:
        result.spotify?.album?.images?.[0]?.url ||
        result.apple_music?.artwork?.url?.replace('{w}x{h}', '300x300') ||
        null,
    };
  } catch {
    return null;
  }
}
