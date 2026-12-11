/**
 * Shared shell for the three viewer routes (lives outside app/, so it is not
 * a route of its own).
 *
 * The route file passes the tab, so each tab keeps its own URL:
 *   /story/123/viewers  /story/123/likes  /story/123/replies
 * This shell resolves `123` as a story id first and as an owner handle second,
 * checks the owner rule, and keeps the story as a dark still behind the sheet.
 */
import { Image } from 'expo-image';
import { useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { StoryViewersLocked, StoryViewersSheet, type ViewerTab } from '@/components/story/StoryViewersSheet';
import { useProfileStore } from '@/store/profileStore';
import { useStoryStore } from '@/store/storyStore';
import { go, goBack } from '@/utils/navigation';

export function StorySheetRoute({ tab }: { tab: ViewerTab }) {
  const params = useLocalSearchParams<{ username?: string; storyId?: string }>();
  const raw = typeof params.username === 'string' ? params.username : typeof params.storyId === 'string' ? params.storyId : '';
  const me = useProfileStore((state) => state.me);

  const story = useStoryStore((state) => {
    const byId = state.storyById(raw);
    if (byId) return byId;
    return state.stories[raw]?.[0] ?? null;
  });

  // A deep link can land before the feed sync: pull the server rows once.
  useEffect(() => {
    if (story) return;
    void useStoryStore.getState().syncFromServer();
  }, [story]);

  const close = () => goBack(`/story/${story?.id ?? raw}`);

  // Deep link for a story that expired or never existed: no list, no names.
  if (!story) return <StoryViewersLocked onClose={() => go('/home')} />;

  // 403 rule: only the owner can read viewers, likes or replies.
  if (story.username !== me) return <StoryViewersLocked onClose={close} />;

  return (
    <View style={styles.root}>
      {story.image ? (
        <Image source={{ uri: story.image }} style={StyleSheet.absoluteFill} contentFit="cover" transition={120} />
      ) : null}
      <View style={styles.scrim} />
      <StoryViewersSheet
        story={story}
        storyId={story.id}
        visible
        initialTab={tab}
        syncLinks
        onClose={close}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
  scrim: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.45)' },
});
