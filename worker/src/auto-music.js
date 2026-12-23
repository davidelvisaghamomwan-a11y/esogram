import { AUTO_MUSIC_TTL_MS, autoMusicTrackId, normalizeAutoMusicContext, rankAutoMusic } from '../../lib/autoMusicRanking.js';

const DAY = 86_400_000;
export const AUTO_MUSIC_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS auto_music_cache (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    context_key TEXT NOT NULL, payload TEXT NOT NULL, expires_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS auto_music_dismissals (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    track_id TEXT NOT NULL, artist TEXT NOT NULL, dismissed_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, track_id)
  )`,
  'CREATE INDEX IF NOT EXISTS idx_audio_saves_user_date ON audio_saves(user_id, created_at DESC, audio_id)',
  'CREATE INDEX IF NOT EXISTS idx_auto_music_cache_expiry ON auto_music_cache(expires_at)',
  'CREATE INDEX IF NOT EXISTS idx_auto_music_dismissals_time ON auto_music_dismissals(dismissed_at)',
];

export function readAutoMusicDismissal(body) {
  const id = autoMusicTrackId(body?.trackId);
  return id ? { id, artist: typeof body.artist === 'string' ? body.artist.trim().slice(0, 80) : '' } : null;
}

export async function saveAutoMusicDismissal(db, userId, { id, artist }, now = Date.now()) {
  await db.batch([
    db.prepare(`INSERT INTO auto_music_dismissals (user_id, track_id, artist, dismissed_at) VALUES (?, ?, ?, ?)
      ON CONFLICT(user_id, track_id) DO UPDATE SET artist = excluded.artist, dismissed_at = excluded.dismissed_at`).bind(userId, id, artist, now),
    db.prepare(`DELETE FROM auto_music_dismissals WHERE user_id = ? AND track_id IN
      (SELECT track_id FROM auto_music_dismissals WHERE user_id = ? ORDER BY dismissed_at DESC, track_id LIMIT -1 OFFSET 60)`).bind(userId, userId),
    db.prepare('DELETE FROM auto_music_cache WHERE user_id = ?').bind(userId),
  ]);
}

export async function recommendAutoMusic(db, userId, input, loadTracks, now = Date.now()) {
  const context = normalizeAutoMusicContext(input);
  const [cached, feedback, saved] = await db.batch([
    db.prepare('SELECT context_key, payload FROM auto_music_cache WHERE user_id = ? AND expires_at > ?').bind(userId, now),
    db.prepare(`SELECT track_id AS id, artist FROM auto_music_dismissals
      WHERE user_id = ? AND dismissed_at > ? ORDER BY dismissed_at DESC, track_id LIMIT 60`).bind(userId, now - 30 * DAY),
    db.prepare('SELECT audio_id FROM audio_saves WHERE user_id = ? ORDER BY created_at DESC, audio_id LIMIT 20').bind(userId),
  ]);
  context.affinityAudioIds = [...new Set([...context.affinityAudioIds, ...saved.results.map((row) => row.audio_id)])].slice(0, 20);
  // Include feedback so an in-flight response cannot revive a pre-dismissal cache entry.
  const key = JSON.stringify([context, feedback.results]);
  const hit = cached.results[0];
  if (hit?.context_key === key) return JSON.parse(hit.payload);

  const result = rankAutoMusic(await loadTracks(context), { ...context, userId }, feedback.results);
  if (result.primaryTrack) {
    await db.prepare(`INSERT INTO auto_music_cache (user_id, context_key, payload, expires_at) VALUES (?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET context_key=excluded.context_key, payload=excluded.payload, expires_at=excluded.expires_at`)
      .bind(userId, key, JSON.stringify(result), now + AUTO_MUSIC_TTL_MS).run();
  }
  return result;
}

export async function pruneAutoMusic(db, now = Date.now()) {
  await db.batch([
    db.prepare('DELETE FROM auto_music_cache WHERE expires_at <= ?').bind(now),
    db.prepare('DELETE FROM auto_music_dismissals WHERE dismissed_at <= ?').bind(now - 30 * DAY),
  ]);
}
