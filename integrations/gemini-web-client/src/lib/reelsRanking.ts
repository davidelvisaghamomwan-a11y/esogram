/**
 * TikTok-style Reels Recommendation Engine ("For You" ranking).
 *
 * Signal hierarchy (highest to lowest weight):
 * 1. Strong behavioral signals — watch completion rate, rewatches/loops, fast skips
 * 2. High-intent social signals — shares > saves > comments > likes (normalized per view)
 * 3. Personal affinity — decaying creator, audio/sound, and hashtag scores
 * 4. Cold-start exploration — fair test boost for fresh, low-view reels (no follower bias)
 * 5. Recency — gentle time decay (~3% base share)
 *
 * Post-processing diversity pass:
 * - Filters out reels marked "Not interested"
 * - Prevents consecutive reels from the same creator or same audio track
 * - Limits any single creator to 2 appearances per 6-reel window
 * - Reserves ~1 in 5 slots for unseen exploration reels from new creators
 */
import type { EsogramReel } from './types';

export type RankingSignalType =
  | 'impression'
  | 'watch'
  | 'complete'
  | 'rewatch'
  | 'skip'
  | 'like'
  | 'unlike'
  | 'save'
  | 'unsave'
  | 'share'
  | 'comment'
  | 'profile_tap'
  | 'audio_tap'
  | 'interested'
  | 'not_interested';

export type RankingSignalPayload = {
  postId: string;
  creatorId?: string | null;
  signal: RankingSignalType;
  value?: number;
  durationS?: number;
  completionRate?: number;
  rewatchCount?: number;
  skipped?: boolean;
};

type AffinityEntry = {
  score: number;
  updatedAt: number;
};

type ReelMemory = {
  impressions: number;
  lastSeenAt: number;
  maxCompletion: number;
  rewatches: number;
  skipped: boolean;
  engaged: boolean;
};

type TasteProfile = {
  version: 1;
  creators: Record<string, AffinityEntry>;
  audios: Record<string, AffinityEntry>;
  hashtags: Record<string, AffinityEntry>;
  reels: Record<string, ReelMemory>;
  notInterestedIds: string[];
};

const STORAGE_KEY = 'esogram-reels-taste-v1';
const HALF_LIFE_MS = 14 * 24 * 60 * 60 * 1000; // 14-day affinity decay
const RECENCY_HALF_LIFE_HOURS = 72;
const MAX_TRACKED_KEYS = 150;
const MAX_TRACKED_REELS = 300;
const MAX_NOT_INTERESTED = 200;

/**
 * Signal weights applied to creator / audio / hashtag affinity.
 * Shares & saves outweigh passive likes; fast skips & "not interested" penalize strongly.
 */
const SIGNAL_WEIGHTS: Record<RankingSignalType, number> = {
  impression: 0,
  watch: 0.4,
  complete: 3.0,
  rewatch: 2.8,
  skip: -1.8,
  like: 1.8,
  unlike: -1.2,
  save: 4.0,
  unsave: -2.0,
  share: 5.0,
  comment: 3.0,
  profile_tap: 2.0,
  audio_tap: 1.8,
  interested: 6.0,
  not_interested: -8.0,
};

function emptyProfile(): TasteProfile {
  return {
    version: 1,
    creators: {},
    audios: {},
    hashtags: {},
    reels: {},
    notInterestedIds: [],
  };
}

function loadProfile(): TasteProfile {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyProfile();
    const parsed = JSON.parse(raw) as Partial<TasteProfile>;
    if (parsed.version !== 1) return emptyProfile();
    return {
      version: 1,
      creators: parsed.creators && typeof parsed.creators === 'object' ? parsed.creators : {},
      audios: parsed.audios && typeof parsed.audios === 'object' ? parsed.audios : {},
      hashtags: parsed.hashtags && typeof parsed.hashtags === 'object' ? parsed.hashtags : {},
      reels: parsed.reels && typeof parsed.reels === 'object' ? parsed.reels : {},
      notInterestedIds: Array.isArray(parsed.notInterestedIds)
        ? parsed.notInterestedIds.filter((id): id is string => typeof id === 'string')
        : [],
    };
  } catch {
    return emptyProfile();
  }
}

function pruneMap<T extends { updatedAt?: number; lastSeenAt?: number }>(
  map: Record<string, T>,
  max: number
): Record<string, T> {
  const entries = Object.entries(map);
  if (entries.length <= max) return map;
  entries.sort((a, b) => {
    const tA = a[1].updatedAt ?? a[1].lastSeenAt ?? 0;
    const tB = b[1].updatedAt ?? b[1].lastSeenAt ?? 0;
    return tB - tA;
  });
  return Object.fromEntries(entries.slice(0, max));
}

function saveProfile(profile: TasteProfile): void {
  try {
    const compact: TasteProfile = {
      version: 1,
      creators: pruneMap(profile.creators, MAX_TRACKED_KEYS),
      audios: pruneMap(profile.audios, MAX_TRACKED_KEYS),
      hashtags: pruneMap(profile.hashtags, MAX_TRACKED_KEYS),
      reels: pruneMap(profile.reels, MAX_TRACKED_REELS),
      notInterestedIds: profile.notInterestedIds.slice(-MAX_NOT_INTERESTED),
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
  } catch {
    // ignore quota / restricted storage errors
  }
}

function decayedValue(entry: AffinityEntry | undefined, now: number): number {
  if (!entry) return 0;
  const ageMs = Math.max(0, now - entry.updatedAt);
  const decay = Math.pow(0.5, ageMs / HALF_LIFE_MS);
  return entry.score * decay;
}

function applyDelta(
  bucket: Record<string, AffinityEntry>,
  key: string | null | undefined,
  delta: number,
  now: number
): void {
  if (!key || !delta) return;
  const current = decayedValue(bucket[key], now);
  // Softly clamp so one creator/tag cannot dominate forever.
  const next = Math.max(-25, Math.min(35, current + delta));
  bucket[key] = { score: Number(next.toFixed(3)), updatedAt: now };
}

export function extractHashtags(text: string | null | undefined): string[] {
  if (!text) return [];
  const matches = text.match(/#[a-z0-9_]{2,40}/gi);
  if (!matches) return [];
  const unique = new Set<string>();
  for (const tag of matches) {
    unique.add(tag.slice(1).toLowerCase());
    if (unique.size >= 10) break;
  }
  return Array.from(unique);
}

function creatorKey(reel: EsogramReel): string {
  return reel.user_id || reel.username.toLowerCase();
}

export function isReelHidden(reelId: string): boolean {
  return loadProfile().notInterestedIds.includes(reelId);
}

export function resetReelsTaste(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

/** Records a viewing or engagement signal into the local decaying taste profile. */
export function recordLocalReelSignal(reel: EsogramReel, payload: RankingSignalPayload): void {
  const now = Date.now();
  const profile = loadProfile();
  const cKey = creatorKey(reel);
  const aKey = reel.audio_id ? String(reel.audio_id) : null;
  const tags = extractHashtags(`${reel.caption ?? ''} ${reel.title ?? ''}`);

  const memory: ReelMemory = profile.reels[reel.id] ?? {
    impressions: 0,
    lastSeenAt: now,
    maxCompletion: 0,
    rewatches: 0,
    skipped: false,
    engaged: false,
  };

  let affinityDelta = SIGNAL_WEIGHTS[payload.signal] ?? 0;

  if (payload.signal === 'impression') {
    memory.impressions += 1;
    memory.lastSeenAt = now;
  } else if (payload.signal === 'watch') {
    const completion = Math.max(0, Math.min(1.5, payload.completionRate ?? 0));
    memory.maxCompletion = Math.max(memory.maxCompletion, completion);
    memory.lastSeenAt = now;
    if (completion >= 0.85) {
      affinityDelta = SIGNAL_WEIGHTS.complete;
      memory.engaged = true;
    } else if (completion >= 0.35) {
      // Proportional positive signal between 35% and 85% completion.
      affinityDelta = Number((completion * 2.2).toFixed(3));
    } else if ((payload.value ?? 0) >= 6) {
      // Longer reels still reward meaningful dwell time.
      affinityDelta = 0.8;
    } else {
      affinityDelta = 0;
    }
  } else if (payload.signal === 'complete') {
    memory.maxCompletion = Math.max(memory.maxCompletion, 1);
    memory.engaged = true;
    memory.lastSeenAt = now;
  } else if (payload.signal === 'rewatch') {
    const loops = Math.max(1, Math.min(3, payload.rewatchCount ?? 1));
    memory.rewatches += loops;
    memory.engaged = true;
    memory.lastSeenAt = now;
    affinityDelta = SIGNAL_WEIGHTS.rewatch * loops;
  } else if (payload.signal === 'skip') {
    memory.skipped = true;
    memory.lastSeenAt = now;
    if (memory.engaged) affinityDelta = 0;
  } else if (payload.signal === 'not_interested') {
    if (!profile.notInterestedIds.includes(reel.id)) {
      profile.notInterestedIds.push(reel.id);
    }
    memory.skipped = true;
  } else if (
    payload.signal === 'like' ||
    payload.signal === 'save' ||
    payload.signal === 'share' ||
    payload.signal === 'comment' ||
    payload.signal === 'profile_tap' ||
    payload.signal === 'audio_tap' ||
    payload.signal === 'interested'
  ) {
    memory.engaged = true;
  }

  profile.reels[reel.id] = memory;

  if (affinityDelta !== 0) {
    // Creator gets full weight; audio and hashtags spread topic interest.
    applyDelta(profile.creators, cKey, affinityDelta, now);
    if (aKey) applyDelta(profile.audios, aKey, affinityDelta * 0.65, now);
    for (const tag of tags) {
      applyDelta(profile.hashtags, tag, affinityDelta * 0.55, now);
    }
  }

  saveProfile(profile);
}

type ScoredReel = {
  reel: EsogramReel;
  score: number;
  creator: string;
  audio: string | null;
  isExplorationCandidate: boolean;
};

function scoreReel(reel: EsogramReel, profile: TasteProfile, now: number): ScoredReel {
  const cKey = creatorKey(reel);
  const aKey = reel.audio_id ? String(reel.audio_id) : null;
  const tags = extractHashtags(`${reel.caption ?? ''} ${reel.title ?? ''}`);
  const memory = profile.reels[reel.id];

  // 1) Normalized engagement velocity (Laplace-smoothed per view — no follower count bias).
  const views = Math.max(0, Number(reel.views ?? 0));
  const likes = Math.max(0, Number(reel.likes ?? 0));
  const comments = Math.max(0, Number(reel.comments ?? 0));
  const saves = Math.max(0, Number(reel.saves ?? 0));
  const shares = Math.max(0, Number(reel.shares ?? 0));
  const denom = views + 20;

  const engagementRateScore =
    ((shares * 5.0 + saves * 4.0 + comments * 3.0 + likes * 1.5) / denom) * 14;
  // Soft saturation so viral spikes don't crush smaller creators.
  const qualityScore = Math.log1p(Math.max(0, engagementRateScore)) * 4.2;

  // 2) Personal watch & interaction affinity (creator + audio + hashtags).
  const creatorAffinity = decayedValue(profile.creators[cKey], now);
  const audioAffinity = aKey ? decayedValue(profile.audios[aKey], now) : 0;
  let tagAffinity = 0;
  if (tags.length > 0) {
    let sum = 0;
    for (const tag of tags) sum += decayedValue(profile.hashtags[tag], now);
    tagAffinity = sum / Math.sqrt(tags.length);
  }
  const affinityScore = creatorAffinity * 0.6 + audioAffinity * 0.45 + tagAffinity * 0.55;

  // 3) Watch retention prior from this viewer's history on the reel (if seen before).
  let memoryAdjustment = 0;
  if (memory) {
    const hoursSinceSeen = (now - memory.lastSeenAt) / (60 * 60 * 1000);
    // Avoid showing the same reel right back at the top within the last 12h.
    if (hoursSinceSeen < 12) {
      memoryAdjustment -= memory.engaged ? 2.5 : 5.5;
    } else {
      memoryAdjustment -= Math.min(2.5, memory.impressions * 0.6);
    }
    if (memory.skipped && !memory.engaged) memoryAdjustment -= 4.0;
    if (memory.rewatches > 0) memoryAdjustment += Math.min(2.5, memory.rewatches * 0.9);
  }

  // 4) Cold-start exploration boost for fresh, low-view reels (TikTok phased test pool).
  const createdMs = reel.created_at ? Date.parse(reel.created_at) : now;
  const ageHours = Number.isFinite(createdMs) ? Math.max(0, (now - createdMs) / 3_600_000) : 72;
  const recencyScore = Math.pow(0.5, ageHours / RECENCY_HALF_LIFE_HOURS) * 1.4; // ~3–5% base share
  const coldStartBoost = !memory && views < 100 ? 1.8 * (1 - views / 100) : 0;

  // 5) Small deterministic-per-session freshness jitter so feed feels alive without thrashing.
  const hasSoundBonus = reel.has_music || reel.audio_name ? 0.35 : 0;

  const isExplorationCandidate = !memory && creatorAffinity <= 0.5 && (views < 120 || ageHours < 72);

  return {
    reel,
    score: qualityScore + affinityScore + memoryAdjustment + recencyScore + coldStartBoost + hasSoundBonus,
    creator: cKey,
    audio: aKey,
    isExplorationCandidate,
  };
}

/**
 * Ranks a candidate pool using TikTok's For You model + diversity re-ranking.
 * Preserves already-displayed reels when `lockedPrefixCount > 0` so infinite scroll
 * never shuffles items the user is actively watching.
 */
export function rankReelsForYou(
  candidates: EsogramReel[],
  lockedPrefixCount = 0
): EsogramReel[] {
  const profile = loadProfile();
  const hiddenSet = new Set(profile.notInterestedIds);
  const now = Date.now();

  const deduped: EsogramReel[] = [];
  const seenIds = new Set<string>();
  for (const reel of candidates) {
    if (!reel?.id || hiddenSet.has(reel.id) || seenIds.has(reel.id)) continue;
    seenIds.add(reel.id);
    deduped.push(reel);
  }

  const locked = deduped.slice(0, lockedPrefixCount);
  const remaining = deduped.slice(lockedPrefixCount);
  if (remaining.length <= 1) return [...locked, ...remaining];

  const scored = remaining
    .map((r) => scoreReel(r, profile, now))
    .sort((a, b) => b.score - a.score);

  const explorationPool = scored.filter((item) => item.isExplorationCandidate);
  const ordered: ScoredReel[] = locked.map((r) => ({
    reel: r,
    score: 0,
    creator: creatorKey(r),
    audio: r.audio_id ? String(r.audio_id) : null,
    isExplorationCandidate: false,
  }));
  const used = new Set<string>(locked.map((r) => r.id));

  const targetTotal = ordered.length + remaining.length;
  while (ordered.length < targetTotal) {
    const slot = ordered.length;
    const prev = ordered[slot - 1];
    const windowStart = Math.max(0, slot - 5);
    const windowCreators = new Map<string, number>();
    for (let i = windowStart; i < ordered.length; i += 1) {
      const c = ordered[i].creator;
      windowCreators.set(c, (windowCreators.get(c) ?? 0) + 1);
    }

    // Reserve every 5th slot (4, 9, 14, ...) for cold-start exploration when available.
    const wantsExploration = slot > 0 && (slot + 1) % 5 === 0;
    const pool = wantsExploration ? explorationPool : scored;

    const pickFrom = (list: ScoredReel[], strict: boolean): ScoredReel | null => {
      for (const candidate of list) {
        if (used.has(candidate.reel.id)) continue;
        if (strict) {
          if (prev && candidate.creator === prev.creator) continue;
          if (prev && prev.audio && candidate.audio && candidate.audio === prev.audio) continue;
          if ((windowCreators.get(candidate.creator) ?? 0) >= 2) continue;
        }
        return candidate;
      }
      return null;
    };

    const chosen =
      pickFrom(pool, true) ||
      pickFrom(scored, true) ||
      pickFrom(pool, false) ||
      pickFrom(scored, false);

    if (!chosen) break;
    used.add(chosen.reel.id);
    ordered.push(chosen);
  }

  return ordered.map((item) => item.reel);
}

/**
 * Tracks real playback watch time, completion rate, loop/rewatches, and fast skips
 * for a single active `<video>` reel element.
 */
export function createWebReelWatchTracker() {
  let startedAt = 0;
  let lastWallMs = 0;
  let lastVideoTime = 0;
  let watchSeconds = 0;
  let durationSeconds = 0;
  let maxTimeSeen = 0;
  let rewatchCount = 0;
  let completedSent = false;
  let engaged = false;
  let flushed = false;

  return {
    start() {
      const now = Date.now();
      if (!startedAt) startedAt = now;
      lastWallMs = now;
      flushed = false;
    },
    markEngaged() {
      engaged = true;
    },
    sample(currentTime: number, duration: number, playing: boolean) {
      const now = Date.now();
      if (Number.isFinite(duration) && duration > 0) {
        durationSeconds = duration;
      }
      if (playing && lastWallMs > 0) {
        const dt = Math.min(2, Math.max(0, (now - lastWallMs) / 1000));
        watchSeconds += dt;
      }
      lastWallMs = now;

      if (Number.isFinite(currentTime) && currentTime >= 0) {
        // Detect `<video loop>` wraparound as a rewatch.
        if (
          durationSeconds > 1 &&
          lastVideoTime >= durationSeconds * 0.72 &&
          currentTime <= durationSeconds * 0.25
        ) {
          rewatchCount += 1;
          engaged = true;
        }
        if (currentTime > maxTimeSeen) maxTimeSeen = currentTime;
        lastVideoTime = currentTime;
      }
    },
    shouldEmitComplete(): boolean {
      if (completedSent || durationSeconds <= 0) return false;
      const ratio = maxTimeSeen / durationSeconds;
      if (ratio >= 0.85) {
        completedSent = true;
        engaged = true;
        return true;
      }
      return false;
    },
    flush(): {
      watchSeconds: number;
      durationSeconds: number;
      completionRate: number;
      rewatchCount: number;
      skipped: boolean;
    } | null {
      if (flushed || !startedAt) return null;
      flushed = true;
      const totalDwell = Math.max(watchSeconds, (Date.now() - startedAt) / 1000);
      const effectiveDuration = durationSeconds > 0 ? durationSeconds : 15;
      const completionRate = Math.max(
        0,
        Math.min(1.5, maxTimeSeen > 0 ? maxTimeSeen / effectiveDuration : watchSeconds / effectiveDuration)
      );
      const skipped = !engaged && totalDwell < 2.5 && completionRate < 0.25 && rewatchCount === 0;
      if (totalDwell < 0.4 && !skipped && rewatchCount === 0 && !completedSent && maxTimeSeen < 1) {
        return null;
      }
      return {
        watchSeconds: Number(watchSeconds.toFixed(2)),
        durationSeconds: Number(effectiveDuration.toFixed(2)),
        completionRate: Number(completionRate.toFixed(3)),
        rewatchCount,
        skipped,
      };
    },
  };
}
