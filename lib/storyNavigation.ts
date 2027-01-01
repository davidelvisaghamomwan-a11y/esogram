import type { Story } from './storyData';

/** Compare ids and handles without case or stray spaces. */
export function normalizeId(value: unknown): string {
  return String(value ?? '').trim().toLowerCase();
}

type TrayStoryLike = {
  id: string;
  author: { username: string };
  createdAt?: string;
  expiresAt?: string;
  /** Oldest unseen (or oldest) story time used only to order this ring. */
  orderAt?: string;
  seen?: boolean;
  isMine?: boolean;
  audience?: string;
  visibilityVerified?: boolean;
};

export type StoryTrayOrderOptions = {
  /** The signed-in username, so their own ring always stays first. */
  me?: string | null;
  /** Only people in this set appear after your own ring. */
  following?: Iterable<string>;
  /** Muted accounts always sit at the very end with a grey ring. */
  muted?: Iterable<string>;
  /** Username -> time that account's stories were finished, newest last. */
  seenOrder?: Record<string, number>;
  now?: number;
};

/** True while a story is inside its 24-hour window. */
export function isStoryLive(
  story: Pick<TrayStoryLike, 'createdAt' | 'expiresAt'>,
  now = Date.now()
): boolean {
  const created = Date.parse(story.createdAt ?? '');
  // The 24-hour rule holds even if a remote expiresAt is later than that.
  if (Number.isFinite(created) && now - created >= 86_400_000) return false;
  const expires = Date.parse(story.expiresAt ?? '');
  if (Number.isFinite(expires)) return expires > now;
  return Number.isFinite(created);
}

/**
 * Home tray rules: your own live story first, then only people you follow.
 * Unseen rings come first, oldest story first. Seen rings follow, oldest story
 * first too. Muted accounts sit last, still greyed. Expired rows and accounts
 * you do not follow are removed.
 */
export function orderStoryTray<T extends TrayStoryLike>(
  stories: readonly T[],
  options: StoryTrayOrderOptions = {}
): T[] {
  const now = options.now ?? Date.now();
  const following = new Set(options.following ?? []);
  const muted = new Set(options.muted ?? []);
  const seenOrder = options.seenOrder ?? {};
  const me = options.me ?? null;
  const isOwn = (story: T) => story.isMine === true || (Boolean(me) && story.author.username === me);
  const own = stories.find((story) => isOwn(story) && isStoryLive(story, now));
  const time = (story: T) => {
    const ordered = Date.parse(story.orderAt ?? story.createdAt ?? '');
    return Number.isFinite(ordered) ? ordered : 0;
  };
  const others = stories.filter((story) => {
    if (isOwn(story)) return false;
    const username = story.author.username;
    if (!following.has(username)) return false;
    if (!isStoryLive(story, now)) return false;
    return true;
  });
  others.sort((a, b) => {
    const aUser = a.author.username;
    const bUser = b.author.username;
    const aMuted = muted.has(aUser);
    const bMuted = muted.has(bUser);
    if (aMuted !== bMuted) return Number(aMuted) - Number(bMuted);
    const aSeen = Boolean(a.seen);
    const bSeen = Boolean(b.seen);
    if (aSeen !== bSeen) return Number(aSeen) - Number(bSeen);
    // Both groups go oldest to newest. Account creation time never enters this.
    const ageOrder = time(a) - time(b);
    if (ageOrder !== 0) return ageOrder;
    if (aSeen) {
      const aFinished = seenOrder[aUser] ?? 0;
      const bFinished = seenOrder[bUser] ?? 0;
      if (aFinished !== bFinished) return aFinished - bFinished;
    }
    return aUser.localeCompare(bUser) || a.id.localeCompare(b.id);
  });
  return own ? [own, ...others] : others;
}

/** Deterministic ascending order: story time first, then id. */
export function sortStoriesChronologically<T extends { id: string; createdAt: string }>(stories: readonly T[]): T[] {
  return stories.slice().sort((a, b) => {
    const timeOrder = Date.parse(a.createdAt) - Date.parse(b.createdAt);
    return Number.isFinite(timeOrder) && timeOrder !== 0 ? timeOrder : String(a.id).localeCompare(String(b.id));
  });
}

/** Live stories play in the order they were posted, oldest first. */
export function liveStories<T extends { id: string; createdAt: string }>(stories: readonly T[], now = Date.now()): T[] {
  return sortStoriesChronologically(
    stories.filter((story) => {
      const created = Date.parse(story.createdAt);
      return Number.isFinite(created) && now - created < 86_400_000;
    })
  );
}

/** One story is seen when its local id or its Worker id is saved as seen. */
export function isStorySeen(story: { id: string; remoteId?: string }, seen: Record<string, boolean>): boolean {
  return Boolean(seen[story.id] || (story.remoteId && seen[story.remoteId]));
}

export type StoryQueueEntry<T extends { id: string; createdAt: string; remoteId?: string } = Story> = {
  owner: string;
  story: T;
  seen: boolean;
};

export type StoryQueueOptions<T> = {
  /** The signed-in username. Own stories are excluded unless includeOwn is true. */
  me?: string | null;
  /** Only people in this set enter the followed queue. */
  following?: Iterable<string>;
  seen?: Record<string, boolean>;
  /** Extra per-story visibility check, such as Close Friends or a block. */
  isEligible?: (owner: string, story: T) => boolean;
  includeOwn?: boolean;
  now?: number;
};

/**
 * The story viewer queue: followed accounts only, never strangers. Each
 * person's stories form one run, oldest first, so the viewer walks one
 * person's slides before the next. Persons with unseen stories come first,
 * then persons who are fully seen; inside both groups the oldest story time
 * plays first. The order uses story time only, never account registration time.
 */
export function orderStoryQueue<T extends { id: string; createdAt: string; remoteId?: string }>(
  storiesByUser: Record<string, readonly T[]>,
  options: StoryQueueOptions<T> = {}
): StoryQueueEntry<T>[] {
  const now = options.now ?? Date.now();
  const me = options.me ?? null;
  const following = new Set(options.following ?? []);
  const seen = options.seen ?? {};
  const groups: { owner: string; items: StoryQueueEntry<T>[] }[] = [];
  for (const [owner, list] of Object.entries(storiesByUser)) {
    if (!owner) continue;
    const own = Boolean(me && owner === me);
    if (own ? options.includeOwn !== true : !following.has(owner)) continue;
    const items: StoryQueueEntry<T>[] = [];
    for (const story of liveStories(list, now)) {
      if (options.isEligible && !options.isEligible(owner, story)) continue;
      items.push({ owner, story, seen: isStorySeen(story, seen) });
    }
    if (items.length) groups.push({ owner, items });
  }
  const byStoryTime = (a: StoryQueueEntry<T>, b: StoryQueueEntry<T>) =>
    Date.parse(a.story.createdAt) - Date.parse(b.story.createdAt) ||
    String(a.story.id).localeCompare(String(b.story.id));
  for (const group of groups) group.items.sort(byStoryTime);
  const rank = (group: { items: StoryQueueEntry<T>[] }) => ({
    unseen: group.items.some((item) => !item.seen) ? 0 : 1,
    oldest: Date.parse(group.items[0].story.createdAt),
  });
  groups.sort((a, b) => {
    const ra = rank(a);
    const rb = rank(b);
    return ra.unseen - rb.unseen || ra.oldest - rb.oldest || a.owner.localeCompare(b.owner);
  });
  return groups.flatMap((group) => group.items);
}

/** Open the first unseen story, or the first story when all have been seen. */
export function firstUnseenStory(stories: readonly Story[], seen: Record<string, boolean>): number {
  const index = stories.findIndex((story) => !isStorySeen(story, seen));
  return index < 0 ? 0 : index;
}
