/**
 * Where a notification goes.
 *
 * One function per direction:
 *   - `routeForNotification` turns a row in the list into an app route, so a
 *     tap and a push that carries the same id land on the same screen.
 *   - `routeForPushData` reads a push payload: `url`, `notificationId`,
 *     `postId`, `reelId`, `threadId` or `username`.
 *   - `parseNotificationLink` reads `esogram://notifications/:id`.
 *
 * Every target is an existing file route:
 *   /post/:postId, /post/:postId/comments, /reel/:reelId, /profile/:username,
 *   /story?user=:username, /direct/t/:threadId, /live/:username,
 *   /notifications, /notifications/follow-requests, /settings/notifications.
 */
import type { AppNotification } from '@/lib/notificationData';
import { APP_DOMAIN, parseDeepLink } from './deepLink';

export function routeForNotification(notification: AppNotification): string {
  const username = notification.actor ?? notification.suggestedUser;

  switch (notification.kind) {
    case 'like':
    case 'mention_post':
    case 'memory':
      return notification.postId ? `/post/${notification.postId}` : '/notifications';

    case 'tag_post':
      return notification.postId ? `/tag-approval?postId=${encodeURIComponent(notification.postId)}` : '/tag-approval';

    case 'comment':
    case 'comment_reply':
    case 'comment_like':
      return notification.postId
        ? `/post/${notification.postId}/comments${notification.commentId ? `?commentId=${encodeURIComponent(notification.commentId)}` : ''}`
        : '/notifications';

    case 'like_reel':
    case 'reel_remix':
      return notification.reelId ? `/reel/${notification.reelId}` : '/notifications';

    case 'follow':
      // A new follower opens the person, not the request queue.
      return username ? `/profile/${username}` : '/notifications';

    case 'follow_request':
      // A request is a decision: open the queue, where Confirm and Delete are.
      return '/notifications/follow-requests';

    case 'follow_accepted':
      // "Your request was accepted" opens the account that accepted it.
      return username ? `/profile/${username}` : '/notifications';

    case 'suggested':
    case 'birthday':
      return notification.suggestedUser || username
        ? `/profile/${notification.suggestedUser ?? username}`
        : '/notifications';

    case 'mention_story':
      // The viewer takes the name as a path segment.
      return notification.storyId ? `/story/${encodeURIComponent(notification.storyId)}`
        : notification.storyUser ? `/story/${encodeURIComponent(notification.storyUser)}` : '/notifications';

    case 'story_like':
      // "Alex liked your story" opens the Likes tab of that story.
      if (notification.storyId) {
        return `/story/${encodeURIComponent(notification.storyId)}/likes`;
      }
      return `/story/${encodeURIComponent(notification.storyUser ?? notification.actor ?? '')}`;

    case 'dm':
      return notification.threadId ? `/direct/t/${notification.threadId}` : '/direct/inbox';

    case 'story_reply':
      // "Alex replied to your story" opens the DM thread, or Alex's thread.
      if (notification.threadId) return `/direct/t/${notification.threadId}`;
      return notification.actor ? `/direct/${encodeURIComponent(notification.actor)}` : '/direct/inbox';

    case 'live':
      return notification.actor ? `/live/${notification.actor}` : '/notifications';

    case 'system':
      return notification.systemTarget ?? '/settings/notifications';

    default:
      return '/notifications';
  }
}

/** The route for a push payload. Null when the payload names nothing. */
export function routeForPushData(data: Record<string, unknown> | null | undefined): string | null {
  if (!data) return null;

  // Current push payloads use symbolic destinations, never paths from data.
  const id = typeof data.id === 'string' && data.id ? encodeURIComponent(data.id) : '';
  const commentId = typeof data.commentId === 'string' && data.commentId ? encodeURIComponent(data.commentId) : '';
  const commentQuery = commentId ? `?commentId=${commentId}` : '';
  const commentTypes = data.type === 'comment' || data.type === 'comment_reply' || data.type === 'comment_like';
  switch (data.screen) {
    case 'chat': if (id) return `/direct/t/${id}`; break;
    case 'post': if (id) return commentTypes ? `/post/${id}/comments${commentQuery}` : `/post/${id}`; break;
    case 'comments': if (id) return `/post/${id}/comments${commentQuery}`; break;
    case 'profile': if (id) return `/profile/${id}`; break;
    case 'story': if (id) return `/story/${id}`; break;
    case 'activity': return '/notifications';
  }

  // A full link wins: the server can send one and the parser does the rest.
  if (typeof data.url === 'string' && data.url) {
    const parsed = parseDeepLink(data.url);
    if (parsed) return parsed.path;
  }

  if (typeof data.callId === 'string' && data.callId) {
    return `/direct/call/incoming/${encodeURIComponent(data.callId)}`;
  }
  if (typeof data.notificationId === 'string' && data.notificationId) {
    return `/notifications/${data.notificationId}`;
  }
  if (typeof data.postId === 'string' && data.postId) {
    const comments = data.target === 'comments' || commentTypes ? `/comments${commentQuery}` : '';
    return `/post/${data.postId}${comments}`;
  }
  if (typeof data.reelId === 'string' && data.reelId) {
    return `/reel/${data.reelId}`;
  }
  if (typeof data.threadId === 'string' && data.threadId) {
    return `/direct/t/${data.threadId}`;
  }
  if (typeof data.username === 'string' && data.username) {
    return `/profile/${data.username}`;
  }
  return null;
}

/** esogram://notifications/123 or https://esogram.app/notifications/123 */
export function parseNotificationLink(url: string | null | undefined): string | null {
  const parsed = parseDeepLink(url);
  if (!parsed) return null;
  if (
    parsed.route === 'notifications' ||
    parsed.route === 'notifications/follow-requests' ||
    parsed.route === 'notifications/detail'
  ) {
    return parsed.path;
  }
  return null;
}

export function generateNotificationsLink(): string {
  return `${APP_DOMAIN}/notifications`;
}

export function generateFollowRequestsLink(): string {
  return `${APP_DOMAIN}/notifications/follow-requests`;
}

export function generateNotificationLink(notificationId: string): string {
  return `${APP_DOMAIN}/notifications/${encodeURIComponent(notificationId)}`;
}
