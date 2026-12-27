/** Profile grid pins: at most 3 per account, newest pin first. */
export const MAX_PROFILE_PINS = 3;

export type PinnableItem = {
  id: string;
  pinned?: boolean;
  pinnedAt?: string | null;
  createdAt?: string;
};

function timeValue(value: string | null | undefined): number {
  if (!value) return 0;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Orders profile grid items: pinned first (newest pin first, with local
 * optimistic pins ahead of server pins), then the rest newest first.
 * `overrides` holds optimistic pin changes; `recentPinIds` is newest-pin-first.
 */
export function orderProfileItems<T extends PinnableItem>(
  items: T[],
  overrides: Record<string, boolean> = {},
  recentPinIds: string[] = []
): T[] {
  const rank = new Map(recentPinIds.map((id, index) => [id, index]));
  const pinned: T[] = [];
  const normal: T[] = [];
  for (const item of items) {
    const isPinned = overrides[item.id] ?? Boolean(item.pinned);
    (isPinned ? pinned : normal).push(item);
  }
  pinned.sort((left, right) => {
    const leftRank = rank.get(left.id);
    const rightRank = rank.get(right.id);
    if (leftRank !== undefined || rightRank !== undefined) {
      if (leftRank === undefined) return 1;
      if (rightRank === undefined) return -1;
      return leftRank - rightRank;
    }
    const timeDiff = timeValue(right.pinnedAt) - timeValue(left.pinnedAt);
    return timeDiff !== 0 ? timeDiff : 0;
  });
  normal.sort((left, right) => {
    const timeDiff = timeValue(right.createdAt) - timeValue(left.createdAt);
    return timeDiff !== 0 ? timeDiff : 0;
  });
  return [...pinned, ...normal];
}

/** Number of pinned items among the loaded list after optimistic updates. */
export function pinnedCount(items: PinnableItem[], overrides: Record<string, boolean> = {}): number {
  return items.reduce((total, item) => total + ((overrides[item.id] ?? Boolean(item.pinned)) ? 1 : 0), 0);
}
