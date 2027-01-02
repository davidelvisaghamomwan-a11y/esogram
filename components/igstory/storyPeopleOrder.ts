/**
 * The order people appear in, for the Instagram-style viewer's swipe.
 *
 * Mirrors the home story row (app/(tabs)/home.jsx, localStories/trayStories):
 * the same visibility rules, the same "first unseen" anchor, and the same
 * orderStoryTray sort. Kept here so home.jsx stays untouched on this branch.
 */
import { canSeeCloseFriendsContent } from '@/store/closeFriendsStore';
import { isStoryLive, liveStories, orderStoryTray } from '@/lib/storyNavigation';
import type { Story } from '@/lib/storyData';

export type StoryPeopleOrderInput = {
  /** Every account's stories, keyed by username (the store's `stories`). */
  stories: Record<string, Story[]>;
  seen: Record<string, boolean>;
  seenOrder: Record<string, number>;
  me: string | null;
  following: Set<string>;
  muted: Set<string>;
  now?: number;
};

/** Usernames in home-row order, only people whose stories can be shown now. */
export function storyPeopleOrder(input: StoryPeopleOrderInput): string[] {
  const now = input.now ?? Date.now();
  const rows: {
    id: string;
    author: { id: string; username: string };
    createdAt: string;
    expiresAt: string;
    orderAt: string;
    seen: boolean;
    isMine: boolean;
    audience: Story['audience'];
  }[] = [];

  for (const [username, list] of Object.entries(input.stories)) {
    if (username !== input.me && !input.following.has(username)) continue;
    const visible = liveStories(list, now).filter(
      (story) =>
        story.audience !== 'close_friends' ||
        story.visibilityVerified ||
        canSeeCloseFriendsContent(username, input.me ?? '')
    );
    const latest = visible[visible.length - 1];
    if (!latest || !isStoryLive(latest, now)) continue;
    const isSeen = (story: Story) => Boolean(input.seen[story.id] || (story.remoteId && input.seen[story.remoteId]));
    const firstUnseen = visible.find((story) => !isSeen(story));
    const orderAnchor = firstUnseen ?? visible[0];
    rows.push({
      id: latest.id,
      author: { id: username, username },
      createdAt: latest.createdAt,
      expiresAt: new Date(new Date(latest.createdAt).getTime() + 86_400_000).toISOString(),
      orderAt: orderAnchor.createdAt,
      seen: visible.every(isSeen),
      isMine: username === input.me,
      audience: latest.audience,
    });
  }

  return orderStoryTray(rows, {
    me: input.me,
    following: input.following,
    muted: input.muted,
    seenOrder: input.seenOrder,
    now,
  }).map((row) => row.author.username);
}
