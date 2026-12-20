/**
 * Suggested reels for the Home feed.
 *
 * The row between posts shows vertical reel posters from accounts the viewer
 * does not follow yet. The viewer's own reels and reels already watched in the
 * Reels player are left out, and one reel id never appears twice. A change in
 * the unseen reels (or a Home refresh) makes a new order.
 *
 * The Reels player gets the row order in the route (`?order=a,b,c`), so a tap
 * plays the tapped reel and a swipe moves through the other suggested reels.
 */
import type { Reel } from './reels';

export const SUGGESTED_REELS_TITLE = 'Suggested reels';
export const SUGGESTED_REELS_LIMIT = 12;

export type SuggestedReelProfile = { isPrivate?: boolean };

export type SuggestedReelsInput = {
  reels: Reel[];
  me: string;
  following: string[];
  users?: Record<string, SuggestedReelProfile | undefined>;
  viewedIds?: string[];
  hiddenIds?: string[];
  pendingDeleteIds?: string[];
  blocked?: string[];
};

const lower = (value: string) => value.toLowerCase();

/**
 * Reels the viewer may be shown: not my own, not from an account I follow,
 * not blocked, not private (I do not follow it), not removed, and not seen.
 * Duplicate ids are dropped.
 */
export function eligibleSuggestedReels({
  reels,
  me,
  following,
  users,
  viewedIds = [],
  hiddenIds = [],
  pendingDeleteIds = [],
  blocked = [],
}: SuggestedReelsInput): Reel[] {
  const viewer = lower(me ?? '');
  const followed = new Set((following ?? []).filter(Boolean).map(lower));
  const blockedSet = new Set((blocked ?? []).filter(Boolean).map(lower));
  const viewed = new Set(viewedIds);
  const removed = new Set([...hiddenIds, ...pendingDeleteIds]);
  const seen = new Set<string>();
  const result: Reel[] = [];

  for (const reel of reels ?? []) {
    if (!reel || typeof reel.id !== 'string' || !reel.id) continue;
    if (seen.has(reel.id)) continue;
    const author = lower(reel.username ?? '');
    if (!author) continue;
    if (author === viewer) continue;
    if (followed.has(author)) continue;
    if (blockedSet.has(author)) continue;
    if (viewed.has(reel.id)) continue;
    if (removed.has(reel.id)) continue;
    if (users?.[reel.username]?.isPrivate ?? users?.[author]?.isPrivate) continue;
    seen.add(reel.id);
    result.push(reel);
  }
  return result;
}

/** Fisher-Yates shuffle; pass `random` to make a test repeatable. */
export function shuffleReels<T>(items: T[], random: () => number = Math.random): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swap = Math.min(index, Math.floor(random() * (index + 1)));
    [result[index], result[swap]] = [result[swap], result[index]];
  }
  return result;
}

/** Shuffled suggestions for the Home row; no duplicate ids. */
export function buildSuggestedReels(
  input: SuggestedReelsInput & { random?: () => number; limit?: number }
): Reel[] {
  const limit = Math.max(0, input.limit ?? SUGGESTED_REELS_LIMIT);
  return shuffleReels(eligibleSuggestedReels(input), input.random).slice(0, limit);
}

/** Reels route: opens the tapped reel and swipes through the row order. */
export function suggestedReelPath(reelId: string, order: string[]): string {
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const id of order) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  if (reelId && !seen.has(reelId)) ids.unshift(reelId);
  const encoded = ids.map(encodeURIComponent).join(',');
  return `/reel/${encodeURIComponent(reelId)}?source=home${encoded ? `&order=${encoded}` : ''}`;
}

/* ---- Home focus guard: back from a suggested reel keeps the feed ---------- */

let keepHomeFeedOnReturn = false;
let keepTimer: ReturnType<typeof setTimeout> | null = null;

/** Call before opening a suggested reel: Home must not reload when it returns. */
export function preserveHomeFeedOnReturn(): void {
  keepHomeFeedOnReturn = true;
  if (keepTimer) {
    clearTimeout(keepTimer);
    keepTimer = null;
  }
}

/**
 * True for every Home focus effect that runs when the player closes. The flag
 * clears shortly after the first check, so the next real visit still refreshes.
 */
export function shouldPreserveHomeFeed(): boolean {
  if (!keepHomeFeedOnReturn) return false;
  if (!keepTimer) {
    const timer = setTimeout(() => {
      keepHomeFeedOnReturn = false;
      keepTimer = null;
    }, 800);
    (timer as unknown as { unref?: () => void }).unref?.();
    keepTimer = timer;
  }
  return true;
}

/** Test helper: clear the hand-off without waiting for the timer. */
export function resetHomeFeedPreserve(): void {
  keepHomeFeedOnReturn = false;
  if (keepTimer) {
    clearTimeout(keepTimer);
    keepTimer = null;
  }
}
