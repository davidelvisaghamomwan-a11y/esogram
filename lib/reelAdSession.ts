/**
 * Reels ad frequency for the current app session.
 *
 * An ad may appear only after at least 8 organic reels have been displayed.
 * The counter and the placed anchors live outside the screen, so a refresh or
 * reopen keeps the same session progress and never starts a new ad count.
 * Reels already counted in this session do not count again when the viewer
 * scrolls back to them.
 */
export const MIN_ORGANIC_REELS_BETWEEN_ADS = 8;

type ReelAdSession = {
  seenReelIds: Set<string>;
  reelsSinceAd: number;
  anchors: Map<string, number>;
  nextSlot: number;
  lastCountedReelId: string | null;
};

const session: ReelAdSession = {
  seenReelIds: new Set(),
  reelsSinceAd: 0,
  anchors: new Map(),
  nextSlot: 0,
  lastCountedReelId: null,
};

/**
 * Count one organic reel that is actually on screen.
 * When 8 reels have been counted and an ad is available, an ad anchor is
 * placed after this reel. The caller rebuilds the pager with that anchor.
 */
export function recordDisplayedReel(reelId: string, adsAvailable: boolean, minimumReelsBetweenAds = MIN_ORGANIC_REELS_BETWEEN_ADS): { counted: boolean; anchored: boolean } {
  const frequency = Number.isInteger(minimumReelsBetweenAds) ? Math.min(20, Math.max(2, minimumReelsBetweenAds)) : MIN_ORGANIC_REELS_BETWEEN_ADS;
  let counted = false;
  if (!session.seenReelIds.has(reelId)) {
    session.seenReelIds.add(reelId);
    session.reelsSinceAd += 1;
    session.lastCountedReelId = reelId;
    counted = true;
  }

  let anchored = false;
  if (
    adsAvailable &&
    session.reelsSinceAd >= frequency &&
    !session.anchors.has(reelId) &&
    (counted || session.lastCountedReelId === reelId)
  ) {
    session.anchors.set(reelId, session.nextSlot);
    session.nextSlot += 1;
    session.reelsSinceAd = 0;
    anchored = true;
  }
  return { counted, anchored };
}

/** Ad anchors placed in this session: reel id -> rotation slot. */
export function getReelAdAnchors(): ReadonlyMap<string, number> {
  return session.anchors;
}

/** Hide removes this ad. The next ad needs another 8 reels. */
export function removeReelAdAnchor(anchorReelId: string): void {
  session.anchors.delete(anchorReelId);
  session.reelsSinceAd = 0;
}

/** Test helper: start a fresh session. */
export function resetReelAdSession(): void {
  session.seenReelIds.clear();
  session.reelsSinceAd = 0;
  session.anchors.clear();
  session.nextSlot = 0;
  session.lastCountedReelId = null;
}

/** Test helper: inspect the session without changing it. */
export function getReelAdSessionSnapshot(): {
  reelsSinceAd: number;
  anchors: [string, number][];
  seenCount: number;
} {
  return {
    reelsSinceAd: session.reelsSinceAd,
    anchors: [...session.anchors.entries()],
    seenCount: session.seenReelIds.size,
  };
}
