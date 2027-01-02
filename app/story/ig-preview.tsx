/**
 * /story/ig-preview?username=NAME — try the new Instagram-style viewer
 * (branch: new-instagram-design). The old viewer at /story/[username] is unchanged.
 *
 * Swipe left / tap past the last item = next person with live stories.
 * Swipe right / tap before the first item = previous person.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useMemo } from 'react';
import { View } from 'react-native';
import { InstagramStoryViewer, type IgStoryItem } from '@/components/igstory/InstagramStoryViewer';
import { storyPeopleOrder } from '@/components/igstory/storyPeopleOrder';
import { storyInsights } from '@/components/igstory/storyInsights';
import { liveStories } from '@/lib/storyNavigation';
import { useBlockMuteStore } from '@/store/blockMuteStore';
import { useProfileStore } from '@/store/profileStore';
import { fetchStoryViewersRemote } from '@/lib/storyViewersApi';
import { sendStoryReply, useStoryStore } from '@/store/storyStore';

export default function InstagramStoryPreviewRoute() {
  const params = useLocalSearchParams<{ username?: string }>();
  const username = typeof params.username === 'string' ? params.username : '';
  const allStories = useStoryStore((state) => state.stories);
  const seen = useStoryStore((state) => state.seen);
  const liked = useStoryStore((state) => state.liked);
  const deleteStory = useStoryStore((state) => state.deleteStory);
  const toggleLike = useStoryStore((state) => state.toggleLike);
  const seenOrder = useStoryStore((state) => state.seenOrder ?? {});
  const me = useProfileStore((state) => state.me);
  const following = useProfileStore((state) => state.following);
  const mutedAccounts = useBlockMuteStore((state) => state.muted);

  // People in the same order as the home story row.
  const people = useMemo(
    () =>
      storyPeopleOrder({
        stories: allStories,
        seen,
        seenOrder,
        me: me ?? null,
        following: new Set(following?.[me ?? ''] ?? []),
        muted: new Set(mutedAccounts.filter((row) => row.muteStory).map((row) => row.username)),
      }),
    [allStories, seen, seenOrder, me, following, mutedAccounts]
  );
  const personIndex = people.indexOf(username);

  const personStories = useMemo(() => allStories[username] ?? [], [allStories, username]);
  const items = useMemo<IgStoryItem[]>(
    () =>
      liveStories(personStories).flatMap<IgStoryItem>((story) => {
        const base = {
          id: story.id,
          remoteId: story.remoteId,
          liked: Boolean(liked[story.id]),
          music: story.music
            ? {
                title: story.music.title,
                artist: story.music.artist,
                fromDatabase: story.music.fromDatabase === true,
              }
            : undefined,
          createdAt: story.createdAt,
          durationMs: story.durationMs,
        };
        if (story.kind === 'text' && story.text) {
          return [{ ...base, kind: 'text', text: story.text, background: story.background ?? '#000000' }];
        }
        if ((story.kind === 'video' || story.kind === 'boomerang') && story.video !== undefined) {
          return [{ ...base, kind: 'video', source: story.video, posterUrl: story.image }];
        }
        if (typeof story.image === 'string' && story.image.length > 0) {
          return [{ ...base, kind: 'photo', mediaUrl: story.image }];
        }
        return [];
      }),
    [personStories, liked]
  );
  const avatarUrl = personStories.find((story) => story.avatarUrl)?.avatarUrl ?? null;
  const live = liveStories(personStories);
  const ringState: 'unseen' | 'seen' | 'close_friends' = live.some((story) => story.audience === 'close_friends')
    ? 'close_friends'
    : live.some((story) => !seen[story.id] && !(story.remoteId && seen[story.remoteId]))
      ? 'unseen'
      : 'seen';
  const openProfile = () => {
    router.push(`/profile/${encodeURIComponent(username)}` as never);
  };

  const close = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/home' as never);
  };

  const openPerson = (next: string) => {
    router.replace({ pathname: '/story/ig-preview', params: { username: next } } as never);
  };

  const nextPerson = () => {
    if (personIndex >= 0 && personIndex < people.length - 1) openPerson(people[personIndex + 1]);
    else close();
  };

  const previousPerson = () => {
    if (personIndex > 0) openPerson(people[personIndex - 1]);
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#000000' }}>
      <StatusBar style="light" />
      <InstagramStoryViewer
        key={username}
        owner={{ username, avatarUrl, ringState, onPress: openProfile, isMine: username === me }}
        items={items}
        onFinishOwner={nextPerson}
        onPreviousOwner={previousPerson}
        onClose={close}
        onItemShown={(item) => useStoryStore.getState().markSeen(item.id)}
        onLike={(item) => {
          toggleLike(item.id);
        }}
        onDelete={(item) => {
          void deleteStory(item.id).then(() => {
            if (personStories.length <= 1) close();
          });
        }}
        onHighlightStory={(item) => {
          router.push({
            pathname: '/story/highlights-picker',
            params: { storyId: item.remoteId ?? item.id },
          } as never);
        }}
        onOpenSettings={() => router.push('/story/settings' as never)}
        onCreate={() => router.push({ pathname: '/create-flow/gallery', params: { mode: 'story' } } as never)}
        loadViewerAvatars={async (item) => {
          const rows = await fetchStoryViewersRemote(item.remoteId ?? item.id);
          return (rows ?? []).map((row) => row.avatar_url ?? '').filter(Boolean).slice(0, 2);
        }}
        loadStoryActivity={async (item) => {
          // Real rows from the server only. No remote id or a failed request
          // returns null, so the sheet shows a message and no made-up count.
          if (!item.remoteId) return null;
          const rows = await fetchStoryViewersRemote(item.remoteId);
          if (!rows) return null;
          return storyInsights(rows, []).viewers.map((row) => ({
            id: row.id,
            username: row.username,
            name: row.display_name || '',
            avatarUrl: row.avatar_url,
          }));
        }}
        onReply={(text, item) => {
          void sendStoryReply(item.id, text);
        }}
      />
    </View>
  );
}
