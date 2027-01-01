// Instagram Highlights for AI characters.
// RIGID DATE RULE: publish a highlight item only when its ORIGINAL Instagram
// story date is 2026-10-01 or newer. The fetch time is never used as the date.
// Items without date metadata stay held in the admin as Unknown date and are
// never published automatically.
import { MAX_IMPORT_VIDEO_BYTES } from './mediaLimits.js';
import { transcodeInstagramVideoToMp4 } from './instagramVideoTranscode.js';

export const HIGHLIGHT_MIN_STORY_DATE = '2026-10-01T00:00:00.000Z';
export const HIGHLIGHT_CHECK_INTERVAL_MS = 10 * 60 * 60 * 1000;
const HIGHLIGHT_LOCK_MS = 10 * 60 * 1000;
const HIGHLIGHT_RETRY_BASE_MS = 15 * 60 * 1000;
const HIGHLIGHT_RETRY_MAX_MS = 2 * 60 * 60 * 1000;
const APIFY_COOLDOWN_MS = 15 * 60 * 1000;
let apifyHighlightsCooldownUntil = 0;

const changes = (result) => Number(result?.meta?.changes ?? 0);

async function dbAll(env, sql, ...args) {
  const result = await env.DB.prepare(sql).bind(...args).all();
  return result.results ?? [];
}

async function dbOne(env, sql, ...args) {
  return env.DB.prepare(sql).bind(...args).first();
}

async function dbRun(env, sql, ...args) {
  return env.DB.prepare(sql).bind(...args).run();
}

async function dbTry(env, sql, ...args) {
  try { return await env.DB.prepare(sql).bind(...args).run(); } catch { return null; }
}

async function highlightHash(value) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(value)));
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function highlightNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function highlightUrl(value) {
  if (typeof value === 'string' && /^https?:\/\//i.test(value.trim())) return value.trim();
  if (value && typeof value === 'object') {
    return highlightUrl(value.url ?? value.src ?? value.href ?? value.display_url ?? value.displayUrl);
  }
  return null;
}

function highlightFirstUrl(values) {
  for (const value of values) {
    const found = highlightUrl(value);
    if (found) return found;
  }
  return null;
}

/** Original Instagram story date. Missing or invalid metadata returns null. */
export function highlightSourceDate(row) {
  if (!row || typeof row !== 'object') return null;
  const raw = row.takenAt ?? row.taken_at ?? row.source_date ?? row.sourceDate ?? row.timestamp ??
    row.postedAt ?? row.posted_at ?? row.created_at ?? row.createdAt ?? row.date ??
    row.takenAtTimestamp ?? row.taken_at_timestamp ?? row.media?.taken_at ?? row.node?.taken_at;
  if (raw === null || raw === undefined || raw === '') return null;
  let milliseconds;
  if (typeof raw === 'number' || /^\d+(\.\d+)?$/.test(String(raw).trim())) {
    milliseconds = Number(raw);
    if (!Number.isFinite(milliseconds)) return null;
    if (milliseconds < 1e11) milliseconds *= 1000;
  } else {
    milliseconds = Date.parse(String(raw));
  }
  if (!Number.isFinite(milliseconds)) return null;
  const date = new Date(milliseconds);
  if (!Number.isFinite(date.getTime())) return null;
  return date.toISOString();
}

function flattenHighlightRows(rows) {
  const result = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row || typeof row !== 'object') continue;
    if (Array.isArray(row.highlights)) {
      result.push(...flattenHighlightRows(row.highlights));
      continue;
    }
    if (Array.isArray(row.items) && row.items.length) {
      const highlightMeta = { ...row };
      delete highlightMeta.items;
      const highlightId = row.highlightId ?? row.highlight_id ?? row.highlightID ?? row.reelId ?? row.reel_id ?? row.id;
      for (const item of row.items) {
        const child = item && typeof item === 'object' ? item : {};
        const merged = { ...highlightMeta, ...child };
        // A nested highlight summary row must not mark its stories as summary rows.
        if (!child.recordType && !child.record_type && String(highlightMeta.recordType ?? highlightMeta.record_type ?? '').toLowerCase() === 'highlight') {
          delete merged.recordType;
          delete merged.record_type;
        }
        if (highlightId !== undefined && highlightId !== null) merged.__highlightId = highlightId;
        result.push(merged);
      }
      continue;
    }
    result.push(row);
  }
  return result;
}

/**
 * Normalize Apify/Instagram highlight rows. Supports one row per story item
 * and one row per highlight with a nested `items` array.
 */
export function normalizeInstagramHighlights(rows) {
  const flat = flattenHighlightRows(rows);
  const highlights = new Map();
  for (const row of flat) {
    const recordType = String(row.recordType ?? row.record_type ?? row.__typename ?? '').toLowerCase();
    const highlightRaw = row.__highlightId ?? row.highlightId ?? row.highlight_id ?? row.highlightID ?? row.reelId ?? row.reel_id ??
      row.highlight?.id ?? row.highlight?.pk ?? row.highlight?.highlightId;
    // A nested highlight row may only carry `id` at the top level.
    const fallbackId = row.highlightId === undefined && row.highlight_id === undefined &&
      row.highlightTitle !== undefined && row.highlightCoverUrl !== undefined ? row.id : undefined;
    const instagramHighlightId = String(highlightRaw ?? fallbackId ?? '').trim();
    if (!instagramHighlightId) continue;

    const titleRaw = row.highlightTitle ?? row.highlight_title ?? row.highlightName ?? row.highlight_name ??
      row.title ?? row.highlight?.title;
    const title = String(titleRaw ?? '').trim().slice(0, 60);
    const coverUrl = highlightFirstUrl([
      row.highlightCoverUrl, row.highlight_cover_url, row.coverImageUrl, row.cover_image_url,
      row.coverUrl, row.cover_url, row.coverMedia, row.cover_media, row.cover,
    ]);
    const trayPosition = highlightNumber(row.trayPosition ?? row.tray_position ?? row.highlightPosition ??
      row.highlight_position ?? row.tray_index ?? row.highlightIndex);

    let highlight = highlights.get(instagramHighlightId);
    if (!highlight) {
      highlight = {
        instagramHighlightId,
        title: title || 'Highlights',
        titleProvided: Boolean(title),
        coverUrl,
        position: trayPosition ?? (highlights.size + 1),
        items: [],
        itemIds: new Set(),
      };
      highlights.set(instagramHighlightId, highlight);
    } else {
      if (!highlight.titleProvided && title) { highlight.title = title; highlight.titleProvided = true; }
      if (!highlight.coverUrl && coverUrl) highlight.coverUrl = coverUrl;
      if (trayPosition !== null) highlight.position = trayPosition;
    }

    const mediaFields = [row.imageUrl, row.image_url, row.displayUrl, row.display_url, row.videoUrl, row.video_url,
      row.thumbnailUrl, row.thumbnail_url, row.thumbnail_src, row.media?.image, row.media?.video, row.media?.url];
    const hasMedia = mediaFields.some((value) => highlightUrl(value));
    const rawItemId = row.mediaId ?? row.media_id ?? row.mediaPk ?? row.media_pk ?? row.storyId ?? row.story_id ??
      row.itemId ?? row.item_id ?? row.pk ?? row.shortcode ?? row.id;
    let instagramItemId = String(rawItemId ?? '').trim();
    if (!instagramItemId) {
      const storyUrl = String(row.storyUrl ?? row.story_url ?? row.url ?? '');
      const match = storyUrl.match(/\/stories\/[^/]+\/(\d+)/);
      if (match) instagramItemId = match[1];
    }
    const isHighlightSummary = recordType === 'highlight' || recordType === 'story_highlight';
    if (!instagramItemId || instagramItemId === instagramHighlightId || isHighlightSummary) continue;
    if (!hasMedia && recordType !== 'story' && recordType !== 'story_item' &&
        !row.takenAt && !row.taken_at && !row.timestamp) continue;
    if (highlight.itemIds.has(instagramItemId)) continue;
    highlight.itemIds.add(instagramItemId);

    const videoUrl = highlightFirstUrl([
      row.videoUrl, row.video_url, row.video?.url, row.videoVersions?.[0]?.url, row.video_versions?.[0]?.url,
      ...(Array.isArray(row.video_versions) ? row.video_versions.map((version) => version?.url) : []),
    ]);
    const imageUrl = highlightFirstUrl([
      row.imageUrl, row.image_url, row.displayUrl, row.display_url, row.image?.url, row.thumbnailUrl,
      row.thumbnail_url, row.thumbnail_src, row.thumbnail_url_hd, row.media?.image?.url,
    ]);
    const posterUrl = highlightFirstUrl([
      row.thumbnailUrl, row.thumbnail_url, row.displayUrl, row.display_url, row.imageUrl, row.image_url,
      row.thumbnail_src, row.video?.thumbnail, row.media?.image?.url,
    ]);
    const rawType = String(row.mediaType ?? row.media_type ?? row.type ?? row.media?.type ?? '').toLowerCase();
    const isVideo = Boolean(videoUrl) || rawType === 'video' || rawType === '2' || rawType === 'clips' ||
      row.is_video === true || row.isVideo === true;
    const position = highlightNumber(row.position ?? row.itemPosition ?? row.item_position ?? row.order ?? row.index);
    highlight.items.push({
      instagramItemId,
      mediaType: isVideo ? 'VIDEO' : 'IMAGE',
      videoUrl,
      imageUrl,
      posterUrl,
      sourceDate: highlightSourceDate(row),
      position,
      caption: String(row.caption ?? row.media?.caption ?? '').trim().slice(0, 500),
      videoDuration: highlightNumber(row.videoDuration ?? row.video_duration ?? row.duration ?? row.video?.duration),
    });
  }
  const normalized = Array.from(highlights.values()).map((highlight) => ({
    ...highlight,
    items: highlight.items.every((item) => item.position !== null)
      ? [...highlight.items].sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
      : highlight.items,
  }));
  return normalized.sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
}

async function imageTypeFromBytes(bytes) {
  const at = (offset, values) => values.every((value, index) => bytes[offset + index] === value);
  if (at(0, [255, 216, 255])) return 'image/jpeg';
  if (at(0, [137, 80, 78, 71, 13, 10, 26, 10])) return 'image/png';
  if (at(0, [82, 73, 70, 70]) && at(8, [87, 69, 66, 80])) return 'image/webp';
  if (at(0, [71, 73, 70, 56])) return 'image/gif';
  return null;
}

async function downloadHighlightMedia(urls, kind) {
  const max = kind === 'video' ? MAX_IMPORT_VIDEO_BYTES : 8 * 1024 * 1024;
  for (const url of urls.filter((value) => typeof value === 'string' && /^https?:\/\//.test(value))) {
    try {
      const response = await fetch(url, {
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; EsogramImport/1.0)', accept: '*/*' },
        redirect: 'follow', signal: AbortSignal.timeout(40000),
      });
      if (!response.ok) continue;
      const declared = (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
      const length = Number(response.headers.get('content-length') ?? 0);
      if (length > max) continue;
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (!bytes.length || bytes.length > max) continue;
      if (kind === 'video') {
        if (!declared.startsWith('video/') && !/\.mp4(\?|$)/i.test(url)) continue;
        return { bytes, type: declared.startsWith('video/') ? declared : 'video/mp4' };
      }
      const sniffed = imageTypeFromBytes(bytes);
      if (!sniffed) continue;
      return { bytes, type: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(declared) ? declared : sniffed };
    } catch { /* Try the next URL for this media item. */ }
  }
  return null;
}

function selfHostedHighlightsConfigured(env) {
  return Boolean(String(env.GALLERY_DL_URL ?? '').trim() && String(env.GALLERY_DL_TOKEN ?? '').trim());
}

async function fetchSelfHostedHighlights(env, username) {
  const service = String(env.GALLERY_DL_URL ?? '').trim();
  const token = String(env.GALLERY_DL_TOKEN ?? '').trim();
  if (!service || !token) throw new Error('gallery-dl highlights service is not configured.');
  const endpoint = new URL('/highlights', service);
  if (endpoint.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(endpoint.hostname)) {
    throw new Error('gallery-dl service URL must use HTTPS.');
  }
  const response = await fetch(endpoint.toString(), {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ username }),
    signal: AbortSignal.timeout(180000),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = typeof payload?.error === 'string' ? payload.error.trim() : '';
    throw new Error(`gallery-dl highlights service returned ${response.status}${detail ? `: ${detail}` : '.'}`);
  }
  const rows = Array.isArray(payload) ? payload : Array.isArray(payload?.highlights) ? payload.highlights
    : Array.isArray(payload?.items) ? payload.items : null;
  if (!rows) throw new Error('gallery-dl highlights service returned no list.');
  return normalizeInstagramHighlights(rows);
}

async function fetchApifyHighlights(env, username) {
  const token = String(env.APIFY_TOKEN ?? '').trim();
  if (!token) throw new Error('Apify is not configured.');
  const actor = String(env.INSTAGRAM_HIGHLIGHTS_ACTOR ?? 'khadinakbar~instagram-highlights-scraper').trim() ||
    'khadinakbar~instagram-highlights-scraper';
  const endpoint = new URL(`https://api.apify.com/v2/acts/${actor}/run-sync-get-dataset-items`);
  endpoint.searchParams.set('token', token);
  endpoint.searchParams.set('timeout', '180');
  endpoint.searchParams.set('format', 'json');
  const maxHighlights = Math.max(1, Math.min(50, Math.floor(Number(env.INSTAGRAM_HIGHLIGHTS_MAX ?? 25)) || 25));
  const response = await fetch(endpoint.toString(), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      usernames: [username],
      includeStories: true,
      maxHighlightsPerUser: maxHighlights,
      maxStoriesPerHighlight: 100,
      maxTotalItems: 2000,
    }),
    signal: AbortSignal.timeout(200000),
  });
  if (!response.ok) throw new Error(`Instagram highlights provider returned ${response.status}.`);
  const payload = await response.json().catch(() => null);
  const rows = Array.isArray(payload) ? payload : Array.isArray(payload?.items) ? payload.items : null;
  if (!rows) throw new Error('Instagram highlights provider returned no list.');
  return normalizeInstagramHighlights(rows);
}

function apifyHighlightsFailure(error) {
  const detail = String(error?.message ?? error);
  const status = /returned (\d{3})\b/.exec(detail)?.[1];
  return [401, 402, 403, 429].includes(Number(status)) || /billing|usage|quota|rate limit/i.test(detail);
}

export async function fetchInstagramHighlights(env, username) {
  const hasApify = Boolean(String(env.APIFY_TOKEN ?? '').trim());
  const selfHosted = selfHostedHighlightsConfigured(env);
  if (!hasApify) {
    if (selfHosted) return fetchSelfHostedHighlights(env, username);
    throw new Error('Instagram highlights need APIFY_TOKEN or a configured gallery-dl service on the Worker.');
  }
  const cooldown = Date.now() < apifyHighlightsCooldownUntil;
  const preferSelfHosted = env.INSTAGRAM_PREFER_SELF_HOSTED === 'true' || cooldown;
  if (preferSelfHosted && selfHosted) {
    try {
      return await fetchSelfHostedHighlights(env, username);
    } catch (selfError) {
      try { return await fetchApifyHighlights(env, username); }
      catch (apifyError) {
        if (apifyHighlightsFailure(apifyError)) apifyHighlightsCooldownUntil = Date.now() + APIFY_COOLDOWN_MS;
        throw new Error(`Self-hosted highlights failed: ${String(selfError?.message ?? selfError).slice(0, 180)}. Apify: ${String(apifyError?.message ?? apifyError).slice(0, 180)}`);
      }
    }
  }
  try {
    return await fetchApifyHighlights(env, username);
  } catch (error) {
    if (apifyHighlightsFailure(error)) apifyHighlightsCooldownUntil = Date.now() + APIFY_COOLDOWN_MS;
    if (selfHosted) {
      try { return await fetchSelfHostedHighlights(env, username); }
      catch (selfError) {
        throw new Error(`Apify highlights failed: ${String(error?.message ?? error).slice(0, 180)}. Self-hosted: ${String(selfError?.message ?? selfError).slice(0, 180)}`);
      }
    }
    throw error;
  }
}

function highlightFileUrl(request, key) {
  return key ? new URL(`/media/${key}`, new URL(request.url).origin).toString() : null;
}

async function deleteStoredKeys(env, keys) {
  for (const key of new Set(keys.filter(Boolean))) {
    try { await env.FILES?.delete?.(key); } catch { /* Keep the database cleanup. */ }
  }
}

async function removeHighlightItem(env, row) {
  await dbTry(env, 'DELETE FROM story_highlight_items WHERE highlight_id=? AND story_id=?', row.highlight_id, row.story_id);
  await dbTry(env, 'DELETE FROM stories WHERE id=?', row.story_id);
  await deleteStoredKeys(env, [row.media_key, row.poster_key]);
}

/**
 * Remove pre-2026 items from existing Esogram AI-character highlights and
 * delete a highlight when no item remains. Returns counts for the report.
 */
export async function purgePreCutoffAiHighlights(env, timestamp = new Date().toISOString(), characterId = null) {
  const rows = await dbAll(env, `SELECT hi.highlight_id, hi.story_id, hi.source_date, hi.instagram_item_id,
      s.created_at AS story_created_at, s.media_key, s.poster_key, h.user_id AS character_id, h.cover_key
    FROM story_highlight_items hi
    JOIN story_highlights h ON h.id=hi.highlight_id
    LEFT JOIN stories s ON s.id=hi.story_id
    WHERE h.user_id IN (SELECT id FROM ai_characters) ${characterId ? 'AND h.user_id=?' : ''}`,
  ...(characterId ? [characterId] : []));
  const removedByCharacter = new Map();
  const touched = new Set();
  let removed = 0;
  for (const row of rows) {
    const oldSource = row.source_date ? row.source_date < HIGHLIGHT_MIN_STORY_DATE : false;
    const oldLegacy = !row.source_date && !row.instagram_item_id && row.story_created_at &&
      row.story_created_at < HIGHLIGHT_MIN_STORY_DATE;
    if (!oldSource && !oldLegacy) continue;
    await removeHighlightItem(env, row);
    touched.add(row.highlight_id);
    removed += 1;
    removedByCharacter.set(row.character_id, (removedByCharacter.get(row.character_id) ?? 0) + 1);
  }
  let deletedHighlights = 0;
  for (const highlightId of touched) {
    const remaining = await dbOne(env, 'SELECT COUNT(*) AS count FROM story_highlight_items WHERE highlight_id=?', highlightId);
    if (Number(remaining?.count ?? 0) > 0) continue;
    const row = await dbOne(env, 'SELECT user_id, cover_key FROM story_highlights WHERE id=?', highlightId);
    await dbTry(env, 'DELETE FROM story_highlights WHERE id=?', highlightId);
    if (row) await deleteStoredKeys(env, [row.cover_key]);
    deletedHighlights += 1;
  }
  for (const [character, count] of removedByCharacter) {
    await dbTry(env, `UPDATE ai_characters SET instagram_highlights_removed_pre2026=instagram_highlights_removed_pre2026+? WHERE id=?`,
      count, character);
  }
  return { removed, deletedHighlights, removedByCharacter, timestamp };
}

function highlightFailureBackoffMs(failCount) {
  return Math.min(HIGHLIGHT_RETRY_MAX_MS, HIGHLIGHT_RETRY_BASE_MS * (2 ** Math.max(0, Math.min(3, failCount))));
}

/**
 * Fetch and apply Instagram Highlights for one AI character. Only original
 * story dates on or after HIGHLIGHT_MIN_STORY_DATE are published. Unknown
 * dates are stored as held/hidden, never published. Admin-deleted highlights
 * and items stay blocked.
 */
export async function syncAiCharacterHighlights(env, character, timestamp = new Date().toISOString(), HttpErrorRef = null, options = {}) {
  if (!character?.id) throw new Error('No AI character.');
  if (Number(character.active ?? 1) === 0) {
    return { ok: true, skipped: true, reason: 'paused', characterId: character.id, newItems: 0 };
  }
  const username = String(character.instagram_username ?? '').trim().replace(/^@+/, '').toLowerCase();
  if (!username) return { ok: true, skipped: true, reason: 'not_connected', characterId: character.id, newItems: 0 };

  const lockToken = crypto.randomUUID();
  const lockUntil = new Date(Date.parse(timestamp) + HIGHLIGHT_LOCK_MS).toISOString();
  let claim = { meta: { changes: 0 } };
  try {
    claim = await env.DB.prepare(`UPDATE ai_characters SET instagram_highlights_lock=?, instagram_highlights_lock_until=?
      WHERE id=? AND active=1 AND (instagram_highlights_lock_until IS NULL OR instagram_highlights_lock_until <= ?)`)
      .bind(lockToken, lockUntil, character.id, timestamp).run();
  } catch { claim = { meta: { changes: 0 } }; }
  if (changes(claim) === 0) {
    return { ok: true, alreadyRunning: true, skipped: true, reason: 'running', characterId: character.id, newItems: 0 };
  }

  const summary = {
    ok: true, characterId: character.id, username, newItems: 0, newHighlights: 0,
    updatedHighlights: 0, removedItems: 0, removedPre2026: 0, heldItems: 0,
    skippedOldItems: 0, skippedBlocked: 0, skippedMedia: 0, highlights: 0,
  };
  try {
    const purge = await purgePreCutoffAiHighlights(env, timestamp, character.id);
    summary.removedPre2026 += purge.removed;
    const fetched = await fetchInstagramHighlights(env, username);
    summary.highlights = fetched.length;
    const blockedRows = await dbAll(env, `SELECT instagram_highlight_id, instagram_item_id FROM ai_highlight_blocklist WHERE character_id=?`, character.id);
    const blockedHighlights = new Set(blockedRows.filter((row) => !row.instagram_item_id).map((row) => row.instagram_highlight_id));
    const blockedItems = new Set(blockedRows.filter((row) => row.instagram_item_id).map((row) => `${row.instagram_highlight_id}|${row.instagram_item_id}`));

    for (const [highlightIndex, incoming] of fetched.entries()) {
      const igHighlightId = incoming.instagramHighlightId;
      if (blockedHighlights.has(igHighlightId)) { summary.skippedBlocked += 1; continue; }
      const existed = await dbOne(env, `SELECT * FROM story_highlights WHERE user_id=? AND instagram_highlight_id=?`,
        character.id, igHighlightId);
      if (existed && Number(existed.paused ?? 0) === 1) continue;
      const localId = existed?.id ?? `aihlh_${(await highlightHash(`${character.id}|${igHighlightId}`)).slice(0, 32)}`;
      const highlightHex = (await highlightHash(`${character.id}|${igHighlightId}`)).slice(0, 24);
      const eligible = incoming.items.filter((item) => item.sourceDate && item.sourceDate >= HIGHLIGHT_MIN_STORY_DATE);
      const held = incoming.items.filter((item) => !item.sourceDate);
      summary.skippedOldItems += incoming.items.length - eligible.length - held.length;

      if (!eligible.length && !held.length) {
        // All items are before the cutoff. A new highlight is skipped whole; an
        // existing one is cleaned so an empty cover never stays on the profile.
        if (existed) {
          const oldRows = await dbAll(env, `SELECT hi.highlight_id, hi.story_id, hi.source_date, hi.instagram_item_id,
              s.created_at AS story_created_at, s.media_key, s.poster_key
            FROM story_highlight_items hi LEFT JOIN stories s ON s.id=hi.story_id WHERE hi.highlight_id=?`, localId);
          let removedHere = 0;
          for (const row of oldRows) {
            await removeHighlightItem(env, row);
            removedHere += 1;
          }
          summary.removedPre2026 += removedHere;
          await dbTry(env, 'DELETE FROM story_highlights WHERE id=?', localId);
          await deleteStoredKeys(env, [existed.cover_key]);
          if (removedHere) {
            await dbTry(env, `UPDATE ai_characters SET instagram_highlights_removed_pre2026=instagram_highlights_removed_pre2026+? WHERE id=?`,
              removedHere, character.id);
          }
        }
        continue;
      }

      // Cover image: keep the existing cover on re-fetch. New highlights download
      // the Instagram cover when available; otherwise the first item becomes cover.
      let coverKey = existed?.cover_key ?? null;
      if (!coverKey && incoming.coverUrl) {
        const cover = await downloadHighlightMedia([incoming.coverUrl], 'image');
        if (cover) {
          coverKey = `ai-character/highlights/${character.id}/${highlightHex}-cover`;
          try { await env.FILES.put(coverKey, cover.bytes, { httpMetadata: { contentType: cover.type } }); }
          catch { coverKey = null; }
        }
      }
      if (!existed) {
        const title = incoming.titleProvided ? incoming.title : 'Highlights';
        await dbRun(env, `INSERT OR IGNORE INTO story_highlights
          (id, user_id, title, cover_key, created_at, instagram_highlight_id, instagram_username, source, source_position, paused, last_synced_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, 'instagram', ?, 0, ?)`,
        localId, character.id, title || 'Highlights', coverKey, timestamp, igHighlightId, username,
        incoming.position ?? highlightIndex + 1, timestamp);
      } else {
        const title = incoming.titleProvided ? incoming.title : existed.title;
        await dbRun(env, `UPDATE story_highlights SET title=?, instagram_username=?, source='instagram',
          source_position=?, last_synced_at=? WHERE id=?`,
        title || existed.title, username, incoming.position ?? existed.source_position ?? highlightIndex + 1, timestamp, localId);
      }

      const existingRows = await dbAll(env, `SELECT hi.highlight_id, hi.story_id, hi.instagram_item_id, hi.source_date,
          hi.source_position, hi.status, s.media_key, s.poster_key, s.media_type
        FROM story_highlight_items hi LEFT JOIN stories s ON s.id=hi.story_id WHERE hi.highlight_id=?`, localId);
      const existingByIg = new Map();
      for (const row of existingRows) if (row.instagram_item_id) existingByIg.set(row.instagram_item_id, row);
      const seen = new Set();

      for (const [itemIndex, item] of incoming.items.entries()) {
        const igItemId = item.instagramItemId;
        if (!igItemId) continue;
        seen.add(igItemId);
        const blocked = blockedItems.has(`${igHighlightId}|${igItemId}`);
        if (blocked) { summary.skippedBlocked += 1; continue; }
        const sourceDate = item.sourceDate;
        const oldItem = Boolean(sourceDate && sourceDate < HIGHLIGHT_MIN_STORY_DATE);
        if (oldItem) continue;
        const isHeld = !sourceDate;
        const position = itemIndex + 1;
        const existing = existingByIg.get(igItemId);
        const storyId = existing?.story_id ??
          `aihls_${(await highlightHash(`${character.id}|${igHighlightId}|${igItemId}`)).slice(0, 32)}`;

        if (existing) {
          if (isHeld) {
            if (existing.status !== 'held') {
              await dbRun(env, `UPDATE story_highlight_items SET status='held', source_date=NULL, source_position=? WHERE highlight_id=? AND story_id=?`,
                position, localId, storyId);
              await dbRun(env, `UPDATE stories SET audience='HIDE', created_at=?, expires_at=?, is_highlighted=1, highlight_id=? WHERE id=?`,
                timestamp, '1970-01-01T00:00:00.000Z', localId, storyId);
            } else {
              await dbRun(env, 'UPDATE story_highlight_items SET source_position=? WHERE highlight_id=? AND story_id=?',
                position, localId, storyId);
            }
            continue;
          }
          const expiresAt = sourceDate < timestamp ? sourceDate : new Date(Date.parse(timestamp) - 1000).toISOString();
          if (existing.status !== 'active' || existing.source_date !== sourceDate) {
            await dbRun(env, `UPDATE story_highlight_items SET status='active', source_date=?, source_position=? WHERE highlight_id=? AND story_id=?`,
              sourceDate, position, localId, storyId);
            await dbRun(env, `UPDATE stories SET audience='EVERYONE', created_at=?, expires_at=?, is_highlighted=1, highlight_id=? WHERE id=?`,
              sourceDate, expiresAt, localId, storyId);
            if (existing.status === 'held') summary.newItems += 1;
          } else {
            await dbRun(env, 'UPDATE story_highlight_items SET source_position=? WHERE highlight_id=? AND story_id=?',
              position, localId, storyId);
          }
          continue;
        }

        // New item: download real media into R2. Nothing is generated or substituted.
        const kind = item.mediaType === 'VIDEO' ? 'video' : 'image';
        let media = null;
        if (kind === 'video') {
          // Compress with Cloudflare Stream first, like Instagram does. The
          // raw source is only a fallback when Stream is not available.
          const videoUrl = [item.videoUrl].filter(Boolean)[0];
          if (videoUrl) {
            try { media = await transcodeInstagramVideoToMp4(env, videoUrl); } catch { media = null; }
          }
          if (!media) media = await downloadHighlightMedia([item.videoUrl].filter(Boolean), 'video');
        } else {
          media = await downloadHighlightMedia([item.imageUrl, item.posterUrl].filter(Boolean), 'image');
        }
        if (!media) { summary.skippedMedia += 1; continue; }
        const itemHex = (await highlightHash(`${igHighlightId}|${igItemId}`)).slice(0, 24);
        const mediaKey = `ai-character/highlights/${character.id}/${highlightHex}-${itemHex}-${kind}`;
        let posterKey = null;
        if (kind === 'video') {
          const poster = await downloadHighlightMedia([item.posterUrl, item.imageUrl].filter(Boolean), 'image');
          if (poster) {
            posterKey = `ai-character/highlights/${character.id}/${highlightHex}-${itemHex}-poster`;
            try { await env.FILES.put(posterKey, poster.bytes, { httpMetadata: { contentType: poster.type } }); }
            catch { posterKey = null; }
          }
        }
        try {
          await env.FILES.put(mediaKey, media.bytes, { httpMetadata: { contentType: media.type } });
        } catch {
          summary.skippedMedia += 1;
          continue;
        }
        const mediaType = kind === 'video' ? 'VIDEO' : 'IMAGE';
        const duration = kind === 'video'
          ? Math.max(1, Math.min(15, Math.round(Number(item.videoDuration) || 5)))
          : 5;
        const audience = isHeld ? 'HIDE' : 'EVERYONE';
        const createdAt = isHeld ? timestamp : sourceDate;
        const expiresAt = isHeld
          ? '1970-01-01T00:00:00.000Z'
          : (sourceDate < timestamp ? sourceDate : new Date(Date.parse(timestamp) - 1000).toISOString());
        await dbRun(env, `INSERT INTO stories
          (id, user_id, media_key, media_type, poster_key, duration, background_color, audience, stickers, text_layers,
           drawings, caption, created_at, expires_at, moderation_status, save_to_archive, is_highlighted, highlight_id,
           video_volume, music_volume, music_muted)
          VALUES (?, ?, ?, ?, ?, ?, '#000000', ?, '[]', '[]', '[]', ?, ?, ?, 'approved', 0, 1, ?, 1, 1, 0)`,
        storyId, character.id, mediaKey, mediaType, posterKey, duration, audience, item.caption || null,
        createdAt, expiresAt, localId);
        await dbRun(env, `INSERT INTO story_highlight_items
          (highlight_id, story_id, created_at, instagram_item_id, source_date, source_position, status)
          VALUES (?, ?, ?, ?, ?, ?, ?)`,
        localId, storyId, timestamp, igItemId, isHeld ? null : sourceDate, position, isHeld ? 'held' : 'active');
        if (isHeld) summary.heldItems += 1;
        else summary.newItems += 1;
      }

      // Instagram removed these items: remove them from Esogram too.
      for (const row of existingRows) {
        if (!row.instagram_item_id || seen.has(row.instagram_item_id)) continue;
        await removeHighlightItem(env, row);
        summary.removedItems += 1;
      }
      // Remove any remaining pre-2026 items from this highlight.
      const leftover = await dbAll(env, `SELECT hi.highlight_id, hi.story_id, hi.source_date, hi.instagram_item_id,
          s.created_at AS story_created_at, s.media_key, s.poster_key
        FROM story_highlight_items hi LEFT JOIN stories s ON s.id=hi.story_id WHERE hi.highlight_id=?`, localId);
      let removedLeftover = 0;
      for (const row of leftover) {
        const oldSource = row.source_date ? row.source_date < HIGHLIGHT_MIN_STORY_DATE : false;
        const oldLegacy = !row.source_date && !row.instagram_item_id && row.story_created_at &&
          row.story_created_at < HIGHLIGHT_MIN_STORY_DATE;
        if (!oldSource && !oldLegacy) continue;
        await removeHighlightItem(env, row);
        removedLeftover += 1;
      }
      if (removedLeftover) {
        summary.removedPre2026 += removedLeftover;
        await dbTry(env, `UPDATE ai_characters SET instagram_highlights_removed_pre2026=instagram_highlights_removed_pre2026+? WHERE id=?`,
          removedLeftover, character.id);
      }

      // Fall back to the first active item image when no cover was downloaded.
      if (!coverKey) {
        const firstCover = await dbOne(env, `SELECT s.poster_key, s.media_key, s.media_type
          FROM story_highlight_items hi JOIN stories s ON s.id=hi.story_id
          WHERE hi.highlight_id=? AND hi.status='active' ORDER BY hi.source_position, s.created_at LIMIT 1`, localId);
        if (firstCover) {
          coverKey = firstCover.poster_key || (firstCover.media_type === 'IMAGE' ? firstCover.media_key : null);
          if (coverKey) await dbRun(env, 'UPDATE story_highlights SET cover_key=? WHERE id=?', coverKey, localId);
        }
      }
      const remaining = await dbOne(env, 'SELECT COUNT(*) AS count FROM story_highlight_items WHERE highlight_id=?', localId);
      if (Number(remaining?.count ?? 0) === 0) {
        await dbTry(env, 'DELETE FROM story_highlights WHERE id=?', localId);
        await deleteStoredKeys(env, [coverKey]);
        continue;
      }
      if (!existed) summary.newHighlights += 1;
      else summary.updatedHighlights += 1;
    }

    const nextAt = new Date(Date.parse(timestamp) + HIGHLIGHT_CHECK_INTERVAL_MS).toISOString();
    await dbRun(env, `UPDATE ai_characters SET instagram_highlights_checked_at=?, instagram_highlights_next_at=?,
      instagram_highlights_last_status='ok', instagram_highlights_last_error=NULL,
      instagram_highlights_last_new=?, instagram_highlights_fail_count=0,
      instagram_highlights_removed_pre2026=? WHERE id=?`,
    timestamp, nextAt, summary.newItems, summary.removedPre2026, character.id);
    return { ...summary, ok: true, checkedAt: timestamp, nextCheckAt: nextAt, status: 'ok' };
  } catch (error) {
    const messageText = String(error?.message ?? error).slice(0, 300);
    const failRow = await dbOne(env, 'SELECT instagram_highlights_fail_count FROM ai_characters WHERE id=?', character.id);
    const failCount = Number(failRow?.instagram_highlights_fail_count ?? 0) + 1;
    const retryAt = new Date(Date.parse(timestamp) + highlightFailureBackoffMs(failCount - 1)).toISOString();
    await dbTry(env, `UPDATE ai_characters SET instagram_highlights_checked_at=?, instagram_highlights_next_at=?,
      instagram_highlights_last_status='failed', instagram_highlights_last_error=?, instagram_highlights_last_new=0,
      instagram_highlights_fail_count=? WHERE id=?`, timestamp, retryAt, messageText, failCount, character.id);
    console.error('ai_highlights_check_failed', character.id, messageText);
    if (options.swallowError) {
      return { ...summary, ok: false, status: 'failed', error: messageText, checkedAt: timestamp, nextCheckAt: retryAt };
    }
    if (HttpErrorRef) throw new HttpErrorRef(502, 'instagram_highlights_failed', messageText);
    throw error;
  } finally {
    await dbTry(env, `UPDATE ai_characters SET instagram_highlights_lock=NULL, instagram_highlights_lock_until=NULL
      WHERE id=? AND instagram_highlights_lock=?`, character.id, lockToken);
  }
}

/**
 * Periodic server job: one due active character per cron tick. The 10-hour
 * timer gives a small gap between characters, so Instagram is not hit for all
 * characters in the same minute. Paused, deleted and disconnected characters
 * are skipped.
 */
export async function syncDueAiCharacterHighlights(env, timestamp = new Date().toISOString(), options = {}) {
  const limit = Math.max(1, Math.min(5, Math.floor(Number(options.limit ?? 1)) || 1));
  const due = await dbAll(env, `SELECT id, handle, name, bio, active, instagram_username FROM ai_characters
    WHERE active=1 AND COALESCE(TRIM(instagram_username), '') != ''
      AND (instagram_highlights_next_at IS NULL OR instagram_highlights_next_at <= ?)
    ORDER BY COALESCE(instagram_highlights_next_at, '') ASC, id ASC LIMIT ?`, timestamp, limit);
  const summary = { checked: 0, newItems: 0, failed: 0, skipped: 0, results: [] };
  for (const character of due) {
    const result = await syncAiCharacterHighlights(env, character, timestamp, null, { swallowError: true });
    if (result.skipped) { summary.skipped += 1; continue; }
    summary.checked += 1;
    if (result.ok === false) summary.failed += 1;
    summary.newItems += Number(result.newItems ?? 0);
    summary.results.push(result);
  }
  return summary;
}

export async function adminHighlightsPayload(request, env) {
  const characters = await dbAll(env, `SELECT id, handle, name, bio, active, avatar_key, instagram_username,
      instagram_highlights_checked_at, instagram_highlights_next_at, instagram_highlights_last_status,
      instagram_highlights_last_error, instagram_highlights_last_new, instagram_highlights_fail_count,
      instagram_highlights_removed_pre2026
    FROM ai_characters ORDER BY name, id`);
  const result = [];
  let removedTotal = 0;
  for (const character of characters) {
    const highlights = await dbAll(env, `SELECT * FROM story_highlights WHERE user_id=?
      ORDER BY CASE WHEN source_position IS NULL THEN 1 ELSE 0 END, source_position ASC, created_at DESC, id`, character.id);
    const mapped = [];
    for (const highlight of highlights) {
      const items = await dbAll(env, `SELECT hi.story_id, hi.instagram_item_id, hi.source_date, hi.source_position, hi.status,
          hi.created_at AS added_at, s.media_key, s.poster_key, s.media_type, s.created_at, s.caption, s.duration, s.audience
        FROM story_highlight_items hi LEFT JOIN stories s ON s.id=hi.story_id
        WHERE hi.highlight_id=? ORDER BY hi.source_position, s.created_at, hi.story_id`, highlight.id);
      const mappedItems = items.map((item) => {
        const status = item.status === 'held' || (!item.source_date && item.instagram_item_id)
          ? 'Unknown date' : item.status === 'removed' ? 'Removed' : 'Active';
        const thumbKey = item.poster_key || (item.media_type === 'IMAGE' ? item.media_key : null);
        return {
          id: item.story_id,
          story_id: item.story_id,
          instagram_item_id: item.instagram_item_id ?? null,
          media_type: item.media_type === 'VIDEO' ? 'video' : 'image',
          media_url: highlightFileUrl(request, item.media_key),
          video_url: item.media_type === 'VIDEO' ? highlightFileUrl(request, item.media_key) : null,
          thumbnail_url: highlightFileUrl(request, thumbKey),
          source_date: item.source_date ?? null,
          date_label: item.source_date ? item.source_date.slice(0, 10) : 'Unknown date',
          position: item.source_position ?? null,
          status,
        };
      }).filter((item) => item.status !== 'Removed' && item.media_url);
      const activeItems = mappedItems.filter((item) => item.status === 'Active');
      const heldItems = mappedItems.filter((item) => item.status === 'Unknown date');
      const dates = activeItems.map((item) => item.source_date).filter(Boolean).sort();
      const coverUrl = highlight.cover_key ? highlightFileUrl(request, highlight.cover_key) : activeItems[0]?.thumbnail_url ?? null;
      const status = Number(highlight.paused ?? 0) === 1 ? 'Paused'
        : activeItems.length ? 'Active' : heldItems.length ? 'Unknown date' : 'Empty';
      mapped.push({
        id: highlight.id,
        instagram_highlight_id: highlight.instagram_highlight_id ?? null,
        instagram_username: highlight.instagram_username ?? null,
        title: highlight.title,
        cover_url: coverUrl,
        cover_key: highlight.cover_key ?? null,
        item_count: activeItems.length,
        held_count: heldItems.length,
        oldest_date: dates[0] ?? null,
        newest_date: dates[dates.length - 1] ?? null,
        oldest_label: dates[0] ? dates[0].slice(0, 10) : null,
        newest_label: dates.length ? dates[dates.length - 1].slice(0, 10) : null,
        status,
        paused: Number(highlight.paused ?? 0) === 1,
        source: highlight.source ?? null,
        source_position: highlight.source_position ?? null,
        created_at: highlight.created_at,
        last_synced_at: highlight.last_synced_at ?? null,
        items: mappedItems,
      });
    }
    removedTotal += Number(character.instagram_highlights_removed_pre2026 ?? 0);
    result.push({
      id: character.id,
      handle: character.handle,
      name: character.name,
      active: Number(character.active ?? 0),
      instagram_username: character.instagram_username ?? null,
      last_checked: character.instagram_highlights_checked_at ?? null,
      next_check: character.instagram_highlights_next_at ?? null,
      last_new: Number(character.instagram_highlights_last_new ?? 0),
      status: character.instagram_highlights_last_status ?? 'never',
      error: character.instagram_highlights_last_error ?? null,
      fail_count: Number(character.instagram_highlights_fail_count ?? 0),
      removed_pre_2026: Number(character.instagram_highlights_removed_pre2026 ?? 0),
      highlights: mapped,
    });
  }
  return { characters: result, removed_pre_2026: removedTotal };
}

export { highlightFileUrl, highlightHash };
