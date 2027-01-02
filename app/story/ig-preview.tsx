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
import { storiesFor, useStoryStore } from '@/store/storyStore';

export default function InstagramStoryPreviewRoute() {
  const params = useLocalSearchParams<{ username?: string }>();
  const username = typeof params.username === 'string' ? params.username : '';
  const rawStories = useStoryStore((state) => storiesFor(state, username));

  // First version: photo stories only (a photo URL). Video and text stories
  // are left out until the new viewer supports them.
  const items = useMemo<IgStoryItem[]>(
    () =>
      liveStories(rawStories)
        .filter((story) => typeof story.image === 'string' && story.image.length > 0)
        .map((story) => ({
          id: story.id,
          mediaUrl: story.image as string,
          createdAt: story.createdAt,
          durationMs: story.durationMs,
        })),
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
      />
    </View>
  );
}
