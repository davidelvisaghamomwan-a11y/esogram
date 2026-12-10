/**
 * Notification realtime.
 *
 * The same Socket.io connection that carries Direct messages also carries
 * `new_notification` (and the older `notification` name). A payload becomes one
 * row at the top of the list, one more on the badge and one in-app banner.
 *
 * Without `EXPO_PUBLIC_DM_SOCKET_URL` this is a no-op: no fake notification is
 * ever created, and the list still works from the device state.
 */
import type { Socket } from 'socket.io-client';
import { getRealtimeSocket } from '@/lib/dm/realtime';
import type { AppNotification, NotificationKind } from '@/lib/notificationData';
import { useNotificationStore } from '@/store/notificationStore';

type Payload = Partial<AppNotification> & { id?: string; type?: string };

const KINDS: NotificationKind[] = [
  'like',
  'like_reel',
  'comment',
  'comment_like',
  'follow',
  'follow_request',
  'follow_accepted',
  'mention_post',
  'mention_comment',
  'mention_story',
  'tag_post',
  'dm',
  'story_like',
  'story_reply',
  'reel_remix',
  'live',
  'suggested',
  'birthday',
  'memory',
  'system',
];

function normalise(payload: Payload): AppNotification | null {
  if (!payload || typeof payload !== 'object') return null;
  const kind = (payload.kind ?? payload.type ?? 'like') as NotificationKind;
  if (!KINDS.includes(kind)) return null;
  if (!payload.id) return null;
  return {
    id: String(payload.id),
    kind,
    actor: payload.actor,
    text: payload.text ?? 'sent you a notification',
    detail: payload.detail,
    at: payload.at ?? new Date().toISOString(),
    read: false,
    postId: payload.postId,
    reelId: payload.reelId,
    threadId: payload.threadId,
    storyUser: payload.storyUser,
    thumbnail: payload.thumbnail,
    systemTarget: payload.systemTarget,
    suggestedUser: payload.suggestedUser,
  };
}

export function startNotificationRealtime(): () => void {
  const socket: Socket | null = getRealtimeSocket();
  if (!socket) return () => {};

  // The list and the banner always take the row. The push master switch only
  // stops the server from sending a banner while the app is closed.
  const handle = (payload: Payload) => {
    const notification = normalise(payload);
    if (!notification) return;
    useNotificationStore.getState().receive(notification);
  };

  socket.on('new_notification', handle);
  socket.on('notification', handle);

  return () => {
    socket.off('new_notification', handle);
    socket.off('notification', handle);
  };
}
