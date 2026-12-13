/**
 * Story deep links and routes.
 *
 * All of these open the same screen from a cold start, a warm link and a tap:
 *
 *   esogram://story/camera                    -> /story/camera
 *   esogram://story/alex_travels              -> /story/alex_travels
 *   esogram://story/123                       -> /story/123 (id wins)
 *   https://esogram.app/story/alex_travels    -> /story/alex_travels
 *   esogram://profile/alex_travels/highlight/travel
 *   esogram://profile/alex_travels/archive/stories
 *   esogram://story/drafts | /story/settings  -> their screens
 */
import {
  generateStoryLink,
  generateStoryUserLink,
  parseDeepLink,
} from '@/utils/deepLink';
import type { Story } from '@/lib/storyData';

/** Route used by the rings, the editor and the "View story" buttons. */
export function storyViewerRoute(param: string): `/story/${string}` {
  return `/story/${encodeURIComponent(param)}`;
}

/** The viewer reads `id`, `username` or the path segment, in that order. */
export function storyViewerParam(
  params: Record<string, string | string[] | undefined>
): string {
  const pick = (value: string | string[] | undefined) =>
    Array.isArray(value) ? value[0] : value;
  // `user` is the older query name; /story?user=NAME still lands in the viewer.
  return pick(params.id) || pick(params.storyId) || pick(params.username) || pick(params.user) || '';
}

/** `esogram://story/camera`, for the notification and the profile "". */
export const STORY_CAMERA_ROUTE = '/story/camera' as const;
export const STORY_DRAFTS_ROUTE = '/story/drafts' as const;
export const STORY_SETTINGS_ROUTE = '/story/settings' as const;

/**
 * Share text for a story. The brief fixes the public URL shape:
 * `https://esogram.app/story/:storyId`.
 */
export function storyShareMessage(story: Story): string {
  return `View ${story.username}'s story on Esogram\n${generateStoryLink(story.id)}`;
}

export function storyShareUrl(story: Story): string {
  return generateStoryLink(story.id);
}

/** Falls back to the username link for a story that has no id yet. */
export function storyLink(story: Pick<Story, 'id' | 'username'>): string {
  return story.id ? generateStoryLink(story.id) : generateStoryUserLink(story.username);
}

/**
 * Parses a story URL and returns the viewer route. Returns null for any other
 * link, so a caller can hand the URL back to the browser.
 */
export function parseStoryLink(
  url: string | null | undefined
): { path: string; param: string } | null {
  const parsed = parseDeepLink(url);
  if (!parsed || parsed.route !== 'story') return null;
  if (['/story/camera', '/story/editor', '/story/drafts', '/story/settings', '/story/tag-people'].includes(parsed.path)) {
    return null;
  }
  const match = parsed.path.match(/^\/story\/([^/?]+)/);
  const param = match ? decodeURIComponent(match[1]) : parsed.params.storyId ?? '';
  return param ? { path: parsed.path, param } : null;
}

/** True when the route is the story viewer for this id or username. */
export function isStoryRoute(pathname: string): boolean {
  return /^\/story\/(?!camera|editor|drafts|settings|tag-people|viewers)/.test(pathname);
}
