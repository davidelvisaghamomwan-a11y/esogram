/**
 * Story drafts — /story/drafts (esogram://story/drafts).
 *
 * Saving from the editor writes to `useStoryStore.drafts`. A row reopens the
 * editor with its media, duration and saved overlays.
 */
import { Ionicons } from '@expo/vector-icons';
import { FlatList, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { STORY } from '@/lib/storyTheme';
import { storyTimeAgo } from '@/lib/storyData';
import { useStoryStore } from '@/store/storyStore';
import { openCreateStoryFlow } from '@/src/navigation/createFlow';
import { go, goBack } from '@/utils/navigation';
import { useNotificationStore } from '@/store/notificationStore';

export default function StoryDraftsScreen() {
  const insets = useSafeAreaInsets();
  const drafts = useStoryStore((state) => state.drafts);
  const removeDraft = useStoryStore((state) => state.removeDraft);

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={() => goBack('/create-flow/gallery?mode=story')} hitSlop={10} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={STORY.text} />
        </Pressable>
        <Text style={styles.title}>Drafts</Text>
        <Pressable
          onPress={() => go('/create-flow/gallery?mode=story')}
          hitSlop={10}
          accessibilityLabel="New story"
          style={styles.newButton}
        >
          <Ionicons name="add" size={22} color="#000000" />
        </Pressable>
      </View>

      <FlatList
        data={drafts}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Ionicons name="folder-open-outline" size={44} color={STORY.muted} />
            <Text style={styles.emptyTitle}>No drafts</Text>
            <Text style={styles.emptyText}>
              In the editor, tap Save Draft. Your photo, video and music stay here.
            </Text>
            <Pressable onPress={() => go('/create-flow/gallery?mode=story')} style={styles.primary}>
              <Text style={styles.primaryText}>Open the camera</Text>
            </Pressable>
          </View>
        }
        renderItem={({ item }) => (
          <Pressable
            style={styles.card}
            onPress={() => {
              if (!item.uri) {
                go('/create-flow/gallery?mode=story');
                return;
              }
              const video = item.kind === 'video' || item.kind === 'boomerang';
              openCreateStoryFlow([
                {
                  id: item.id,
                  uri: item.uri,
                  type: video ? 'video' : 'photo',
                  width: 1080,
                  height: 1920,
                  duration: video ? Math.max(1, (item.durationMs ?? 5000) / 1000) : 0,
                  creationTime: Date.parse(item.createdAt) || Date.now(),
                },
              ]);
            }}
            accessibilityRole="button"
            accessibilityLabel="Continue draft"
          >
            {item.kind === 'text' ? (
              <View style={[styles.thumb, styles.textThumb]}>
                <Text style={styles.textThumbText}>Aa</Text>
              </View>
            ) : (
              <Image source={{ uri: item.uri }} style={styles.thumb} />
            )}
            <View style={styles.cardText}>
              <Text style={styles.cardTitle}>
                {item.kind === 'video' ? 'Video story' : item.kind === 'boomerang' ? 'Boomerang' : 'Photo story'}
              </Text>
              <Text style={styles.cardMeta}>
                {storyTimeAgo(item.createdAt)} ago · {item.itemCount} overlay(s)
              </Text>
            </View>
            <Pressable
              onPress={() => {
                removeDraft(item.id);
                useNotificationStore.getState().flash('Draft deleted');
              }}
              hitSlop={10}
              accessibilityLabel="Delete draft"
              style={styles.delete}
            >
              <Ionicons name="trash-outline" size={19} color={STORY.muted} />
            </Pressable>
          </Pressable>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: STORY.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  title: { color: STORY.text, fontSize: 17, fontWeight: '700' },
  newButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: { padding: 16, gap: 10 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: STORY.sheet,
    borderRadius: 12,
    padding: 10,
  },
  thumb: { width: 58, height: 78, borderRadius: 8, backgroundColor: '#2A2A2A' },
  textThumb: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#1D3B53' },
  textThumbText: { color: '#FFFFFF', fontSize: 22, fontWeight: '800' },
  cardText: { flex: 1 },
  cardTitle: { color: STORY.text, fontSize: 15, fontWeight: '600' },
  cardMeta: { color: STORY.muted, fontSize: 12, marginTop: 4 },
  delete: { padding: 8 },
  empty: { alignItems: 'center', paddingTop: 90, paddingHorizontal: 26, gap: 8 },
  emptyTitle: { color: STORY.text, fontSize: 19, fontWeight: '700' },
  emptyText: { color: STORY.muted, fontSize: 14, textAlign: 'center', lineHeight: 20 },
  primary: {
    marginTop: 10,
    backgroundColor: STORY.blue,
    borderRadius: 10,
    paddingHorizontal: 20,
    paddingVertical: 11,
  },
  primaryText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
});
