import type { Story } from './storyData';

type TrayStoryLike = {
  id: string;
  author: { username: string };
  createdAt?: string;
  expiresAt?: string;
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
 * Unseen rings come front, newest first. Seen rings follow with the most
 * recently finished at the very end. Muted accounts sit last, still greyed.
 * Expired rows and accounts you do not follow are removed.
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
    const created = Date.parse(story.createdAt ?? '');
    return Number.isFinite(created) ? created : 0;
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
    if (!aSeen) return time(b) - time(a);
    const aFinished = seenOrder[aUser] ?? 0;
    const bFinished = seenOrder[bUser] ?? 0;
    if (aFinished !== bFinished) return aFinished - bFinished;
    return time(b) - time(a);
  });
  return own ? [own, ...others] : others;
}

/** Live stories play in the order they were posted. */
export function liveStories(stories: readonly Story[], now = Date.now()): Story[] {
  return stories
    .filter((story) => {
      const created = Date.parse(story.createdAt);
      return Number.isFinite(created) && now - created < 86_400_000;
    })
    .slice()
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
}

/** Open the first unseen story, or the first story when all have been seen. */
export function firstUnseenStory(stories: readonly Story[], seen: Record<string, boolean>): number {
  const index = stories.findIndex((story) => !seen[story.id] && !(story.remoteId && seen[story.remoteId]));
  return index < 0 ? 0 : index;
}
