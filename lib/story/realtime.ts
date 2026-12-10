/**
 * Story realtime on the existing Socket.io connection (`lib/dm/realtime.ts`).
 *
 *   new_story  { story }            -> the story ring and the viewer get the row
 *   new_view   { storyId, username } -> the viewers count goes up
 *
 * Without EXPO_PUBLIC_DM_SOCKET_URL there is no socket; the store still works
 * because every action is optimistic.
 */
import { getRealtimeSocket } from '@/lib/dm/realtime';
import { useStoryStore } from '@/store/storyStore';
import type { Story, StoryViewer } from '@/lib/storyData';

type StoryPayload = { story?: Story } | Story;
type ViewPayload = { storyId?: string; username?: string; viewer?: StoryViewer };

export function startStoryRealtime(): () => void {
  const socket = getRealtimeSocket();
  if (!socket) return () => {};

  const handleStory = (payload: StoryPayload) => {
    // The server may send the row itself or wrap it in `{ story }`.
    const story = (payload as { story?: Story }).story ?? (payload as Story);
    if (!story?.id || !story.username) return;
    useStoryStore.getState().receiveStory(story);
  };

  const handleView = (payload: ViewPayload) => {
    if (!payload?.storyId || !payload.username) return;
    useStoryStore.getState().addViewer(payload.storyId, payload.username);
  };

  socket.on('new_story', handleStory);
  socket.on('new_view', handleView);

  return () => {
    socket.off('new_story', handleStory);
    socket.off('new_view', handleView);
  };
}

/** Sends an event when a server is connected. A no-op otherwise. */
export function emitStoryEvent(event: string, payload: Record<string, unknown>) {
  const socket = getRealtimeSocket();
  if (!socket?.connected) return;
  socket.emit(event, payload);
}
