/**
 * Turns the owner's viewer and like rows into the numbers shown on the
 * insights screen. Pure functions, so they can be tested without the app.
 */
import type { ServerLikeRow, ServerViewerRow } from '@/lib/storyViewersApi';

export type StoryInsights = {
  views: number;
  closeFriendViews: number;
  likes: number;
  /** Most recent viewers first. */
  viewers: ServerViewerRow[];
  /** Most recent likes first. */
  likers: ServerLikeRow[];
};

export function storyInsights(viewers: ServerViewerRow[], likes: ServerLikeRow[]): StoryInsights {
  const sortedViewers = [...viewers].sort((a, b) => Date.parse(b.seen_at) - Date.parse(a.seen_at));
  const sortedLikes = [...likes].sort((a, b) => Date.parse(b.reacted_at) - Date.parse(a.reacted_at));
  return {
    views: viewers.length,
    closeFriendViews: viewers.filter((row) => row.is_close_friend).length,
    likes: likes.length,
    viewers: sortedViewers,
    likers: sortedLikes,
  };
}

/** Short "2h" / "5m" / "now" label for a past ISO time. */
export function shortAgo(iso: string, now = Date.now()): string {
  const then = Date.parse(iso);
  if (!Number.isFinite(then)) return '';
  const minutes = Math.max(0, Math.floor((now - then) / 60_000));
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}
