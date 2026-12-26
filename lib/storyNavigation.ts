import type { Story } from './storyData';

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

/** Live stories play in the order they were posted. */
export function liveStories<T extends { id: string; createdAt: string }>(stories: readonly T[], now = Date.now()): T[] {
  return stories
    .filter((story) => {
      const created = Date.parse(story.createdAt);
      return Number.isFinite(created) && now - created < 86_400_000;
    })
    .slice()
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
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
 * The story viewer queue: followed accounts only, never strangers. Unseen
 * stories come first, then seen stories. Inside both groups the oldest story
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
  const entries: StoryQueueEntry<T>[] = [];
  for (const [owner, list] of Object.entries(storiesByUser)) {
    if (!owner) continue;
    const own = Boolean(me && owner === me);
    if (own ? options.includeOwn !== true : !following.has(owner)) continue;
    for (const story of liveStories(list, now)) {
      if (options.isEligible && !options.isEligible(owner, story)) continue;
      entries.push({ owner, story, seen: isStorySeen(story, seen) });
    }
  }
  return entries.sort((a, b) => {
    if (a.seen !== b.seen) return Number(a.seen) - Number(b.seen);
    const ageOrder = Date.parse(a.story.createdAt) - Date.parse(b.story.createdAt);
    if (ageOrder !== 0) return ageOrder;
    return a.owner.localeCompare(b.owner) || String(a.story.id).localeCompare(String(b.story.id));
  });
}

/** Open the first unseen story, or the first story when all have been seen. */
export function firstUnseenStory(stories: readonly Story[], seen: Record<string, boolean>): number {
  const index = stories.findIndex((story) => !isStorySeen(story, seen));
  return index < 0 ? 0 : index;
}
