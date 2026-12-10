/**
 * Saved reels — /reels/saved
 *
 * Reached from the player's save toast, the tab bar or the link itself. Long
 * press a tile to remove it from Saved. Tap opens the reel in the player.
 */
import { useEffect } from 'react';
import { Alert, Pressable, StyleSheet, Text } from 'react-native';
import { useReelsStore } from '@/store/reelsStore';
import { ReelGrid } from '@/components/reels/ReelGrid';
import { REEL_COLORS, ReelPage, ReelPageHeader } from '@/components/reels/ReelPage';
import { go } from '@/utils/navigation';

export default function SavedReelsScreen() {
  const reels = useReelsStore((state) => state.reels);
  const savedIds = useReelsStore((state) => state.savedIds);
  const status = useReelsStore((state) => state.status);
  const load = useReelsStore((state) => state.load);
  const toggleSave = useReelsStore((state) => state.toggleSave);

  useEffect(() => {
    if (status === 'idle') void load();
  }, [status, load]);

  const saved = savedIds
    .map((id) => reels.find((reel) => reel.id === id))
    .filter((reel): reel is NonNullable<typeof reel> => Boolean(reel));

  return (
    <ReelPage>
      <ReelPageHeader
        title="Saved reels"
        subtitle={saved.length ? `${saved.length} saved` : undefined}
        right={
          <Pressable
            onPress={() => go('/reels')}
            accessibilityRole="button"
            accessibilityLabel="Open Reels"
            style={styles.headerButton}>
            <Text style={styles.headerText}>Reels</Text>
          </Pressable>
        }
      />
      <ReelGrid
        reels={saved}
        onPressReel={(reel) => go(`/reel/${reel.id}`)}
        onLongPressReel={(reel) =>
          Alert.alert('Remove from saved?', 'The reel stays on Reels.', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Remove', style: 'destructive', onPress: () => toggleSave(reel.id) },
          ])
        }
        emptyText="No saved reels yet. Tap the bookmark on a reel to keep it here."
      />
    </ReelPage>
  );
}

const styles = StyleSheet.create({
  headerButton: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 8 },
  headerText: { color: REEL_COLORS.text, fontSize: 14, fontWeight: '600' },
});
