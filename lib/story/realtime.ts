/**
 * Story realtime on the existing Socket.io connection (`lib/dm/realtime.ts`).
 *
 * Events (all owner-scoped: the server sends a viewer only to the story owner):
 *
 *   new_viewer  { storyId, viewer: { username, at } }
 *       -> insert the row at the top, pop the count, light haptic, in-app toast
 *          "Alex viewed your story". No push: views are too frequent.
 *
 *   new_view  { storyId, username }
 *       -> the older event name; same handler, so an older server still works.
 *
 *   new_story_like  { storyId, username }
 *       -> add to both Viewers (heart badge) and Likes; flash
 *          "Alex liked your story". A push is sent by the server, not here.
 *
 *   new_story_reply { storyId, username, text }
 *       -> add the reply row; the DM thread is the push target.
 *
 *   new_story { story } -> the story ring and the viewer get the row.
 *
 * Milestone: the 100th viewer fires one local notification, "Your story reached
 * 100 views!", which opens /story/:id/insights. It is guarded per story, so a
 * reconnect does not send it twice.
 *
 * Without EXPO_PUBLIC_DM_SOCKET_URL there is no socket; every store action is
 * still optimistic, so the demo works offline.
 */
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';
import { getRealtimeSocket } from '@/lib/dm/realtime';
import type { Story } from '@/lib/storyData';
import { useNotificationStore } from '@/store/notificationStore';
import { canSeeCloseFriendsContent } from '@/store/closeFriendsStore';
import { useProfileStore } from '@/store/profileStore';
import { useStoryStore } from '@/store/storyStore';
import { useStoryViewersStore } from '@/store/storyViewersStore';
import { buildStoryInsightsLink } from '@/utils/storyViewersDeepLink';

type StoryPayload = { story?: Story } | Story;
type ViewerPayload = {
  storyId?: string;
  story_id?: string;
  username?: string;
  viewer?: { username?: string; at?: string };
  at?: string;
};
type LikePayload = ViewerPayload;
type ReplyPayload = ViewerPayload & { text?: string };

const milestones = new Set<string>();

function storyIdOf(payload: ViewerPayload): string {
  return payload.storyId ?? payload.story_id ?? '';
}

function usernameOf(payload: ViewerPayload): string {
  return payload.viewer?.username ?? payload.username ?? '';
}

function haptic() {
  if (Platform.OS === 'web') return;
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
}

/** The owner gets haptics, the toast and the milestone; nobody else reacts. */
function isOwnerOf(storyId: string): boolean {
  const story = useStoryStore.getState().storyById(storyId);
  return Boolean(story && story.username === useProfileStore.getState().me);
}

export function startStoryRealtime(): () => void {
  const socket = getRealtimeSocket();
  if (!socket) return () => {};

  const handleStory = (payload: StoryPayload) => {
    // The server may send the row itself or wrap it in `{ story }`.
    const story = (payload as { story?: Story }).story ?? (payload as Story);
    if (!story?.id || !story.username) return;
    const me = useProfileStore.getState().me;
    const ownerIsMe = story.username === me;
    /*
     * A Close Friends story reaches only that owner's list. The server should
     * never send it to anyone else, and the device refuses it as well.
     */
    if (
      story.audience === 'close_friends' &&
      !ownerIsMe &&
      !canSeeCloseFriendsContent(story.username, me)
    ) {
      return;
    }
    useStoryStore.getState().receiveStory(story);
    if (story.audience === 'close_friends' && !ownerIsMe) {
      // The green-ring story gets one row; its route is the story itself.
      useNotificationStore.getState().receive({
        id: `close-story-${story.id}`,
        kind: 'system',
        actor: story.username,
        text: 'shared a Close Friends story',
        at: story.createdAt,
        read: false,
        storyId: story.id,
        storyUser: story.username,
        thumbnail: story.image,
        systemTarget: `/story/${encodeURIComponent(story.id)}`,
      });
    }
  };

  /** `new_viewer` + legacy `new_view`: one row, one count, one toast. */
  const handleViewer = (payload: ViewerPayload) => {
    const storyId = storyIdOf(payload);
    const username = usernameOf(payload);
    if (!storyId || !username) return;

    useStoryViewersStore.getState().addViewer(storyId, username, payload.viewer?.at ?? payload.at);
    if (!isOwnerOf(storyId)) return;

    haptic();
    useNotificationStore.getState().flash(`${username} viewed your story`);

    // 100-view milestone: in-app row with a route to insights.
    const count = useStoryViewersStore.getState().viewers[storyId]?.length ?? 0;
    if (count >= 100 && !milestones.has(storyId)) {
      milestones.add(storyId);
      useNotificationStore.getState().receive({
        id: `story-milestone-${storyId}`,
        kind: 'system',
        text: 'Your story reached 100 views!',
        detail: 'See who watched and how the story travelled.',
        at: new Date().toISOString(),
        read: false,
        systemTarget: buildStoryInsightsLink(storyId),
      });
    }
  };

  const handleLike = (payload: LikePayload) => {
    const storyId = storyIdOf(payload);
    const username = usernameOf(payload);
    if (!storyId || !username) return;
    useStoryViewersStore.getState().addLike(storyId, username);
    if (!isOwnerOf(storyId)) return;
    haptic();
    useNotificationStore.getState().flash(`${username} liked your story`);
  };

  const handleReply = (payload: ReplyPayload) => {
    const storyId = storyIdOf(payload);
    const username = usernameOf(payload);
    if (!storyId || !username || !payload.text) return;
    useStoryViewersStore.getState().addReply(storyId, username, payload.text);
    if (!isOwnerOf(storyId)) return;
    haptic();
    useNotificationStore.getState().flash(`${username} replied to your story`);
  };

  socket.on('new_story', handleStory);
  socket.on('new_viewer', handleViewer);
  socket.on('new_view', handleViewer);
  socket.on('new_story_like', handleLike);
  socket.on('new_story_reply', handleReply);

  return () => {
    socket.off('new_story', handleStory);
    socket.off('new_viewer', handleViewer);
    socket.off('new_view', handleViewer);
    socket.off('new_story_like', handleLike);
    socket.off('new_story_reply', handleReply);
  };
}
