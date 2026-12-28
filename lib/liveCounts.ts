/**
 * Live counts: every 15 seconds the app asks the server for the latest likes
 * and comments on the posts on screen. One light request, max 50 posts.
 *
 * Your own tap always wins for a moment: after you like a post, its numbers
 * are not overwritten for 20 seconds, so a check that was made before your
 * like reached the server can never flip your heart back.
 */
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { apiRequest } from '@/lib/api';

export const LIVE_COUNT_INTERVAL_MS = 15000;
export const LIVE_COUNT_MAX_IDS = 50;
const LOCAL_CHANGE_HOLD_MS = 20000;

export type LiveCount = { likes: number; comments: number; liked: boolean };
export type LiveCounts = Record<string, LiveCount>;

const localChangeAt = new Map<string, number>();

/** Call right after the viewer likes or unlikes a post. */
export function markLocalLikeChange(postId: string) {
  localChangeAt.set(postId, Date.now());
}

/** True while a post's numbers should be left alone after a local tap. */
export function isHeldByLocalChange(postId: string) {
  const at = localChangeAt.get(postId);
  if (!at) return false;
  if (Date.now() - at > LOCAL_CHANGE_HOLD_MS) {
    localChangeAt.delete(postId);
    return false;
  }
  return true;
}

export async function fetchLiveCounts(ids: string[]): Promise<LiveCounts> {
  const unique = [...new Set(ids)].slice(0, LIVE_COUNT_MAX_IDS);
  if (!unique.length) return {};
  const data = await apiRequest<{ counts?: LiveCounts }>(
    `/api/posts/counts?ids=${unique.map(encodeURIComponent).join(',')}`
  );
  return data?.counts ?? {};
}

/**
 * Polls the counts for `postIds` while the screen is open and the app is
 * active. `onCounts` receives the latest numbers; the caller decides how to
 * merge them (see isHeldByLocalChange).
 */
export function useLiveCounts(
  postIds: string[],
  onCounts: (counts: LiveCounts) => void,
  intervalMs = LIVE_COUNT_INTERVAL_MS
) {
  const idsRef = useRef(postIds);
  const onCountsRef = useRef(onCounts);
  idsRef.current = postIds;
  onCountsRef.current = onCounts;

  useEffect(() => {
    let inFlight = false;
    let active = AppState.currentState === 'active';

    const tick = async () => {
      if (!active || inFlight) return;
      const ids = idsRef.current;
      if (!ids.length) return;
      inFlight = true;
      try {
        const counts = await fetchLiveCounts(ids);
        if (Object.keys(counts).length) onCountsRef.current(counts);
      } catch {
        // A failed check is harmless: the next one runs in 15 seconds.
      } finally {
        inFlight = false;
      }
    };

    const timer = setInterval(tick, intervalMs);
    const sub = AppState.addEventListener('change', (state) => {
      active = state === 'active';
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [intervalMs]);
}
