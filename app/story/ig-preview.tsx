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
import { liveStories } from '@/lib/storyNavigation';
import { sendStoryReply, useStoryStore } from '@/store/storyStore';

export default function InstagramStoryPreviewRoute() {
  const params = useLocalSearchParams<{ username?: string }>();
  const username = typeof params.username === 'string' ? params.username : '';
  const allStories = useStoryStore((state) => state.stories);

  // People who have at least one live story, in the store's own order.
  const people = useMemo(
    () => Object.keys(allStories).filter((name) => liveStories(allStories[name] ?? []).length > 0),
    [allStories]
  );
  const personIndex = people.indexOf(username);

  const personStories = useMemo(() => allStories[username] ?? [], [allStories, username]);
  const items = useMemo<IgStoryItem[]>(
    () =>
      liveStories(personStories).flatMap<IgStoryItem>((story) => {
        const base = { id: story.id, createdAt: story.createdAt, durationMs: story.durationMs };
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
    [personStories]
  );
  const avatarUrl = personStories.find((story) => story.avatarUrl)?.avatarUrl ?? null;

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
        owner={{ username, avatarUrl }}
        items={items}
        onFinishOwner={nextPerson}
        onPreviousOwner={previousPerson}
        onClose={close}
        onItemShown={(item) => useStoryStore.getState().markSeen(item.id)}
        onReply={(text, item) => {
          void sendStoryReply(item.id, text);
        }}
      />
    </View>
  );
}
