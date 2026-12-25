/**
 * Realtime transport for direct messages.
 *
 * When `EXPO_PUBLIC_DM_SOCKET_URL` points at a Socket.io server, this module
 * keeps one connection for the whole app and forwards four events into
 * `store/dmStore.ts`:
 *
 *   dm:message   { threadId, senderId, kind, text, media?, ... }
 *   dm:read      { threadId, username }
 *   dm:typing    { threadId, username, typing }
 *   dm:presence  { username, online }
 *
 * Without a URL the app still works: sending is optimistic in the store, and a
 * local timer marks the sender's copy delivered and seen. No fake incoming
 * message is ever created. The inbox shows demo history from `lib/dmData.ts`.
 */
import { AppState, InteractionManager } from 'react-native';
import { io, type Socket } from 'socket.io-client';
import { RESUME_DEFER_MS } from '@/lib/resumeOptimizer';
import { useDmStore } from '@/store/dmStore';
import { notifyDm } from '@/lib/dm/notifications';
import { useProfileStore } from '@/store/profileStore';
import type { OutgoingMessage } from '@/store/dmStore';

const SOCKET_URL = process.env.EXPO_PUBLIC_DM_SOCKET_URL;

export const REALTIME_URL = SOCKET_URL ?? '';

type RemoteMessage = OutgoingMessage & { threadId: string; senderId: string };

let socket: Socket | null = null;
let started = false;

/** Usernames the server says are online, for the green dot. */
const presence = new Set<string>();

export function isOnline(username: string): boolean {
  return presence.has(username);
}

export function startDmRealtime(): () => void {
  if (started || !SOCKET_URL) return () => {};
  started = true;

  socket = io(SOCKET_URL, {
    transports: ['websocket'],
    reconnection: true,
    timeout: 4000,
    auth: { userId: useProfileStore.getState().me },
  });

  // Worker events carry the Worker thread id. A chat first created on this
  // device may still use its local route id, so map it before updating state.
  const localThreadId = (threadId: string) =>
    useDmStore.getState().threads.find((item) => item.id === threadId || item.serverId === threadId)?.id ?? threadId;

  const handleMessage = (payload: RemoteMessage) => {
    const store = useDmStore.getState();
    if (!payload?.threadId || !payload.senderId) return;
    const threadId = localThreadId(payload.threadId);
    store.receive(threadId, payload);
    store.setTyping(threadId, payload.senderId, false);
    if (store.activeThreadId !== threadId) {
      const thread = store.threads.find((item) => item.id === threadId);
      const name = thread?.nickname || thread?.title || payload.senderId;
      void notifyDm(name, payload.text || 'Sent you a message', threadId);
    }
  };

  const handleRead = (payload: { threadId: string; username: string }) => {
    if (!payload?.threadId) return;
    useDmStore.getState().markSeenBy(localThreadId(payload.threadId), payload.username);
  };

  const handleTyping = (payload: { threadId: string; username: string; typing: boolean }) => {
    if (!payload?.threadId || !payload.username) return;
    useDmStore.getState().setTyping(localThreadId(payload.threadId), payload.username, Boolean(payload.typing));
  };

  const handlePresence = (payload: { username: string; online: boolean }) => {
    if (!payload?.username) return;
    if (payload.online) presence.add(payload.username);
    else presence.delete(payload.username);
  };

  socket.on('dm:message', handleMessage);
  socket.on('dm:read', handleRead);
  socket.on('dm:typing', handleTyping);
  socket.on('dm:presence', handlePresence);

  // Do not reconnect on the same event that paints the resumed screen. Close
  // the socket in the background and wait until the UI is idle to reconnect.
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let reconnect: ReturnType<typeof InteractionManager.runAfterInteractions> | undefined;
  let suspended = false;
  const clearReconnectTimer = () => {
    reconnect?.cancel();
    if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
  };
  const appStateSubscription = AppState.addEventListener('change', (state) => {
    if (!socket) return;
    if (state === 'background' || state === 'inactive') {
      suspended = true;
      clearReconnectTimer();
      socket.disconnect();
      return;
    }
    if (state !== 'active' || !suspended || socket.connected) return;
    suspended = false;
    clearReconnectTimer();
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      reconnect = InteractionManager.runAfterInteractions(() => {
        if (socket && AppState.currentState === 'active' && !socket.connected) socket.connect();
      });
    }, RESUME_DEFER_MS);
  });

  return () => {
    clearReconnectTimer();
    appStateSubscription.remove();
    socket?.off('dm:message', handleMessage);
    socket?.off('dm:read', handleRead);
    socket?.off('dm:typing', handleTyping);
    socket?.off('dm:presence', handlePresence);
    socket?.disconnect();
    socket = null;
    started = false;
    presence.clear();
  };
}

/** The shared socket, for the notification realtime. Null without a server URL. */
export function getRealtimeSocket(): Socket | null {
  return socket;
}

/** Sends one event when a server is connected. A no-op otherwise. */
export function emitDmEvent(event: string, payload: Record<string, unknown>) {
  if (!socket?.connected) return;
  socket.emit(event, payload);
}

/** Tells the server the user is typing, so the other phone can show it. */
export function emitTyping(threadId: string, typing: boolean) {
  const thread = useDmStore.getState().threads.find((item) => item.id === threadId);
  emitDmEvent('dm:typing', {
    threadId: thread?.serverId ?? threadId,
    username: useProfileStore.getState().me,
    typing,
  });
}
