// Shared by the editor's local fallback and the Worker. No network or storage.
export const AUTO_MUSIC_HISTORY_LIMIT = 30;
export const AUTO_MUSIC_TTL_MS = 15 * 60 * 1000;
const ALTERNATIVE_LIMIT = 5;
const ARTIST_STREAK_LIMIT = 2;
const LOCALE_TAGS = {
  ng: 'afrobeats', gh: 'afrobeats', es: 'latin', pt: 'latin', br: 'latin', mx: 'latin',
  ko: 'k-pop', kr: 'k-pop', hi: 'bollywood', in: 'bollywood', ar: 'arabic',
  de: 'electronic', fr: 'electronic', us: 'hip-hop/rap',
};

const words = (value) => typeof value === 'string' ? value.trim().toLowerCase().slice(0, 80) : '';
const list = (values, limit, normalize = words) => Array.isArray(values)
  ? [...new Set(values.slice(0, limit).map(normalize).filter(Boolean))]
  : [];
export const autoMusicTrackId = (value) =>
  typeof value === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(value) ? value : '';

export function normalizeAutoMusicContext(input = {}) {
  return {
    mediaType: input.mediaType === 'video' ? 'video' : 'image',
    durationSec: Math.max(0, Math.min(3600, Math.round(Number(input.durationSec) || 0))),
    dominantMood: words(input.dominantMood),
    tags: list(input.tags, 8).sort(),
    locale: words(input.locale).slice(0, 32),
    recentAudioIds: list(input.recentAudioIds, AUTO_MUSIC_HISTORY_LIMIT, autoMusicTrackId),
    recentArtists: Array.isArray(input.recentArtists) ? input.recentArtists.slice(0, ARTIST_STREAK_LIMIT).map(words) : [],
    affinityAudioIds: list(input.affinityAudioIds, 20, autoMusicTrackId),
    affinityArtists: list(input.affinityArtists, 10),
  };
}

// Reproducible per listener and draft history so cached and local picks don't flicker.
function jitter(seed) {
  let hash = 2166136261;
  for (const letter of seed) hash = Math.imul(hash ^ letter.charCodeAt(0), 16777619);
  return (hash >>> 0) / 4294967296 * 0.35;
}

export function rankAutoMusic(tracks, context, dismissed = []) {
  const input = normalizeAutoMusicContext(context);
  const recent = new Map(input.recentAudioIds.map((id, index) => [id, index]));
  const rejected = new Set(dismissed.map((row) => row.id));
  const rejectedArtists = new Set(dismissed.map((row) => words(row.artist)).filter(Boolean));
  const streakArtist = input.recentArtists.length === ARTIST_STREAK_LIMIT &&
    input.recentArtists.every((artist) => artist === input.recentArtists[0]) ? input.recentArtists[0] : '';
  const unique = new Map();
  for (const row of tracks) {
    if (autoMusicTrackId(row?.id) && row.title && row.durationSec > 0 && !unique.has(row.id)) unique.set(row.id, row);
  }
  const pool = [...unique.values()];
  const artistTrend = new Map();
  for (const row of pool) {
    const artist = words(row.artist);
    if (artist) artistTrend.set(artist, Math.max(artistTrend.get(artist) ?? 0, trend(row)));
  }
  const targets = new Set([input.dominantMood, ...input.tags].filter(Boolean));
  const [language, ...localeParts] = input.locale.split(/[-_]/);
  const localeTag = LOCALE_TAGS[localeParts.at(-1)] ?? LOCALE_TAGS[language];
  const ranked = pool.filter((row) => words(row.artist) !== streakArtist || !streakArtist)
    .filter((row) => pool.length <= AUTO_MUSIC_HISTORY_LIMIT || !recent.has(row.id))
    .map((row) => {
      const artist = words(row.artist);
      const affinity = (input.affinityAudioIds.includes(row.id) ? 2.2 : 0)
        + (input.affinityArtists.includes(artist) ? 1.3 : 0)
        - (rejected.has(row.id) ? 6 : 0) - (rejectedArtists.has(artist) ? 1.2 : 0);
      const creatorTrend = (artistTrend.get(artist) ?? 0) * 0.7 + trend(row) * 0.3;
      const traits = list([row.dominantMood, ...(row.tags ?? [])], 16);
      const moodMatch = (traits.some((tag) => targets.has(tag)) ? 2 : 0) + (localeTag && traits.includes(localeTag) ? 0.45 : 0);
      const fits = Math.min(row.durationSec, input.durationSec || 15) / (input.durationSec || 15);
      const durationFit = fits * (input.mediaType === 'video' ? 0.8 : 0.3);
      const index = recent.get(row.id);
      const recentCooldownPenalty = index === undefined ? 0 : 8 + (1 - index / AUTO_MUSIC_HISTORY_LIMIT) * 2;
      const creatorRepeatPenalty = input.recentArtists[0] && input.recentArtists[0] === artist ? 2 : 0;
      const explorationJitter = jitter([context.userId, input.locale, input.recentAudioIds[0], row.id].join(':'));
      return {
        row, artist,
        score: affinity + creatorTrend + moodMatch + durationFit - recentCooldownPenalty - creatorRepeatPenalty + explorationJitter,
        reason: index !== undefined ? 'limited_catalog' : moodMatch >= Math.max(affinity, creatorTrend) && moodMatch > 0
          ? 'mood_match' : affinity > creatorTrend ? 'affinity' : creatorTrend > 0.2 ? 'creator_trend' : 'exploration',
      };
    }).sort((a, b) => b.score - a.score || a.row.id.localeCompare(b.row.id));

  const first = ranked[0];
  if (!first) return { primaryTrack: null, alternatives: [], reasonTag: 'no_match', confidence: 0 };
  const margin = ranked[1] ? first.score - ranked[1].score : 0;
  const artists = new Set([first.artist]);
  const distinct = [];
  const repeats = [];
  for (const candidate of ranked.slice(1)) {
    (artists.has(candidate.artist) ? repeats : distinct).push(candidate.row);
    artists.add(candidate.artist);
  }
  return {
    primaryTrack: first.row,
    alternatives: [...distinct, ...repeats].slice(0, ALTERNATIVE_LIMIT),
    reasonTag: first.reason,
    confidence: Math.min(0.95, 0.35 + margin * 0.12 + Math.min(0.18, (ranked.length - 1) * 0.03)),
  };
}

function trend(row) {
  return Math.min(2.5, Math.log1p(Math.max(0, Number(row.postsCount) || 0)) / 2 +
    Math.log1p(Math.max(0, Number(row.playCount) || 0)) / 10);
}
