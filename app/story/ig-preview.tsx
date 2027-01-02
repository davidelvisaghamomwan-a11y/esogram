/**
 * /story/ig-preview?username=NAME — try the new Instagram-style viewer
 * (branch: new-instagram-design). The old viewer at /story/[username] is unchanged.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useMemo } from 'react';
import { View } from 'react-native';
import { InstagramStoryViewer, type IgStoryItem } from '@/components/igstory/InstagramStoryViewer';
import { liveStories } from '@/lib/storyNavigation';
import { sendStoryReply, storiesFor, useStoryStore } from '@/store/storyStore';

export default function InstagramStoryPreviewRoute() {
  const params = useLocalSearchParams<{ username?: string }>();
  const username = typeof params.username === 'string' ? params.username : '';
  const rawStories = useStoryStore((state) => storiesFor(state, username));

  // Photo, video (and boomerang) and text stories. Sticker-only or empty rows are skipped.
  const items = useMemo<IgStoryItem[]>(
    () =>
      liveStories(rawStories).flatMap<IgStoryItem>((story) => {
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
    [rawStories]
  );
  const avatarUrl = rawStories.find((story) => story.avatarUrl)?.avatarUrl ?? null;

  const close = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/home' as never);
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#000000' }}>
      <StatusBar style="light" />
      <InstagramStoryViewer
        owner={{ username, avatarUrl }}
        items={items}
        onFinishOwner={close}
        onClose={close}
        onItemShown={(item) => useStoryStore.getState().markSeen(item.id)}
        onReply={(text, item) => {
          void sendStoryReply(item.id, text);
        }}
      />
    </View>
  );
}
