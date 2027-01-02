/**
 * /story/ig-preview?username=NAME — try the new Instagram-style viewer
 * (branch: new-instagram-design). The old viewer at /story/[username] is unchanged.
 *
 * Swipe left / tap past the last item = next person with live stories.
 * Swipe right / tap before the first item = previous person.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, View } from 'react-native';
import { InstagramStoryViewer, type IgStoryItem } from '@/components/igstory/InstagramStoryViewer';
import { storyPeopleOrder } from '@/components/igstory/storyPeopleOrder';
import { storyInsights } from '@/components/igstory/storyInsights';
import { liveStories } from '@/lib/storyNavigation';
import { useBlockMuteStore } from '@/store/blockMuteStore';
import { useProfileStore } from '@/store/profileStore';
import { fetchStoryViewersRemote } from '@/lib/storyViewersApi';
import { sendStoryReply, useStoryStore } from '@/store/storyStore';
import { useReelsStore } from '@/store/reelsStore';
import type { Reel } from '@/lib/reels';
import type { Story } from '@/lib/storyData';

/** Direction of the cube turn the next person enters from (-1 left, 1 right). */
let pendingCubeEnter: -1 | 0 | 1 = 0;

/** The reel linked in a story's link sticker, with its length when known. */
function sharedReelForStory(story: Story, reels: Reel[]): { id: string; durationMs?: number } | undefined {
  const urls = (story.stickers ?? [])
    .filter((sticker): sticker is Extract<Story['stickers'][number], { type: 'link' }> => sticker.type === 'link')
    .map((sticker) => sticker.url);
  for (const url of urls) {
    const match = url.match(/(?:esogram:\/\/|\/)(?:reels?)\/([A-Za-z0-9_-]+)/i);
    if (!match) continue;
    const reel = reels.find((item) => item.id === match[1]);
    const raw = reel?.duration;
    const durationMs =
      typeof raw === 'number' && raw > 0 ? (raw > 600 ? raw : Math.round(raw * 1000)) : undefined;
    return { id: match[1], durationMs };
  }
  return undefined;
}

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
  const reels = useReelsStore((state) => state.reels);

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
          sharedReel: sharedReelForStory(story, reels),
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
    [personStories, liked, reels]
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

  const cube = useRef(new Animated.Value(0)).current;
  const changingPerson = useRef(false);

  // The new person turns in from the side that matches the swipe direction.
  useEffect(() => {
    if (pendingCubeEnter === 0) return;
    const from = pendingCubeEnter;
    pendingCubeEnter = 0;
    changingPerson.current = true;
    cube.setValue(from);
    Animated.timing(cube, {
      toValue: 0,
      duration: 280,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(() => {
      changingPerson.current = false;
    });
  }, [username, cube]);

  const turnToPerson = (next: string, direction: 1 | -1) => {
    if (changingPerson.current) return;
    changingPerson.current = true;
    Animated.timing(cube, {
      toValue: direction,
      duration: 180,
      easing: Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (!finished) {
        changingPerson.current = false;
        cube.setValue(0);
        return;
      }
      pendingCubeEnter = direction === 1 ? -1 : 1;
      openPerson(next);
    });
  };

  const nextPerson = () => {
    if (changingPerson.current) return;
    if (personIndex >= 0 && personIndex < people.length - 1) turnToPerson(people[personIndex + 1], 1);
    else close();
  };

  const previousPerson = () => {
    if (changingPerson.current) return;
    if (personIndex > 0) turnToPerson(people[personIndex - 1], -1);
  };

  const rotateY = cube.interpolate({ inputRange: [-1, 0, 1], outputRange: ['-90deg', '0deg', '90deg'] });

  return (
    <View style={{ flex: 1, backgroundColor: '#000000' }}>
      <StatusBar style="light" />
      <Animated.View
        style={{
          flex: 1,
          backfaceVisibility: 'hidden',
          transform: [{ perspective: 1000 }, { rotateY }],
        }}
      >
      <InstagramStoryViewer
        key={username}
        owner={{ username, avatarUrl, ringState, onPress: openProfile, isMine: username === me }}
        items={items}
        onFinishOwner={nextPerson}
        onPreviousOwner={previousPerson}
        onClose={close}
        onItemShown={(item) => useStoryStore.getState().markSeen(item.id)}
        onOpenReel={(reelId) => router.push(`/reel/${encodeURIComponent(reelId)}` as never)}
        onLike={(item) =>
          new Promise<boolean>((resolve) => {
            toggleLike(item.id, (result) => resolve(item.remoteId ? Boolean(result) : true));
          })
        }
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
        onReply={async (text, item) => {
          // Local preview rows have no Worker id; real stories send to the owner's DM.
          if (!item.remoteId) return true;
          const result = await sendStoryReply(item.id, text);
          return Boolean(result);
        }}
      />
      </Animated.View>
    </View>
  );
}
