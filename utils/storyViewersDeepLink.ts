/**
 * Story viewers deep links.
 *
 * Every path is a real file route, so a cold start and an in-app tap open the
 * same sheet:
 *
 *   instaclone://story/123/viewers     app/story/[username]/viewers.tsx
 *   instaclone://story/123/likes       app/story/[username]/likes.tsx
 *   instaclone://story/123/replies     app/story/[username]/replies.tsx
 *   instaclone://story/123/insights    app/story/[username]/insights.tsx
 *   instaclone://story/settings        app/story/settings.tsx
 *   https://instaclone.app/story/123/viewers
 *
 * `123` may be the story id or the owner's username; the screens resolve the
 * id first and fall back to the handle, like the story viewer itself.
 *
 * Privacy: viewers, likes, replies and insights are for the owner only. A link
 * that lands for anyone else shows "Only owner can see viewers"; it is never
 * shared, because a share link would leak the viewer list.
 */
const INSTAGRAM_DOMAIN = 'https://instaclone.app';

export type StoryViewersScreen = 'viewers' | 'likes' | 'replies' | 'insights';

export type StoryViewersLink = {
  screen: StoryViewersScreen | 'settings';
  /** Story id or owner handle from the link. Empty for settings. */
  storyId: string;
  path: string;
};

/** `/story/:id/viewers` */
export function buildStoryViewersLink(storyId: string): string {
  return `/story/${encodeURIComponent(storyId)}/viewers`;
}

/** `/story/:id/likes` */
export function buildStoryLikesLink(storyId: string): string {
  return `/story/${encodeURIComponent(storyId)}/likes`;
}

/** `/story/:id/replies` */
export function buildStoryRepliesLink(storyId: string): string {
  return `/story/${encodeURIComponent(storyId)}/replies`;
}

/** `/story/:id/insights` */
export function buildStoryInsightsLink(storyId: string): string {
  return `/story/${encodeURIComponent(storyId)}/insights`;
}

/** `/story/settings` */
export function buildStorySettingsLink(): string {
  return '/story/settings';
}

/** https://instaclone.app/story/123/viewers */
export function storyViewersShareUrl(storyId: string): string {
  return `${INSTAGRAM_DOMAIN}/story/${encodeURIComponent(storyId)}/viewers`;
}

const SCREENS: StoryViewersScreen[] = ['viewers', 'likes', 'replies', 'insights'];

/**
 * Read a path like `story/123/likes` into a screen. Returns null for paths that
 * are not one of the viewer sub-routes, so the main parser can keep them as
 * normal story links.
 */
export function parseStoryViewersLink(rawPath: string): StoryViewersLink | null {
  const [root, id, screen] = rawPath
    .split('?')[0]
    .split('/')
    .filter(Boolean)
    .map((part) => decodeURIComponent(part));

  if (root !== 'story') return null;
  if (id === 'settings') {
    return { screen: 'settings', storyId: '', path: '/story/settings' };
  }
  if (!id || !screen || !SCREENS.includes(screen as StoryViewersScreen)) return null;
  return {
    screen: screen as StoryViewersScreen,
    storyId: id,
    path: `/story/${encodeURIComponent(id)}/${screen}`,
  };
}

/** Copy for the 403 case: a link opened by someone who is not the owner. */
export const OWNER_ONLY_MESSAGE = 'Only owner can see viewers';
