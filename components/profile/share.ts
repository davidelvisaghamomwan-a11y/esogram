/**
 * Share message builders. Every share uses the public https link so the
 * receiver can open the same screen through a universal link.
 */
import { generateHighlightLink, generatePostLink, generateReelLink } from '@/utils/deepLink';

export function buildPostShare(postId: string): string {
  return `See this post on Instaclone\n${generatePostLink(postId)}`;
}

export function buildReelShare(reelId: string): string {
  return `Watch this reel on Instaclone\n${generateReelLink(reelId)}`;
}

export function buildHighlightShare(username: string, highlightId: string, title: string): string {
  return `“${title}” by @${username} on Instaclone\n${generateHighlightLink(username, highlightId)}`;
}
