/**
 * "Suggested reels" row on Home.
 *
 * It sits between posts, under the first post of the For you feed. The cards
 * are vertical 9:16 reel posters with rounded corners; the row scrolls
 * sideways, so the next reel is partly visible at the edge.
 *
 * Reels come from the Reels store but never from the viewer's own account,
 * accounts the viewer follows, or reels already watched in Reels. Pull to
 * refresh on Home loads fresh reels and shuffles the order (`refreshToken`).
 * A tap opens `/reel/:id` with the row's order, so swiping moves through the
 * other suggestions, and Back returns to Home without reloading the feed.
 */
import { memo, useEffect, useMemo, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useLayout } from '@/lib/layout';
import {
  eligibleSuggestedReels,
  preserveHomeFeedOnReturn,
  shuffleReels,
  suggestedReelPath,
  SUGGESTED_REELS_LIMIT,
  SUGGESTED_REELS_TITLE,
} from '@/lib/suggestedReels';
import { useTheme } from '@/lib/theme';
import { useProfileStore } from '@/store/profileStore';
import { useReelsStore } from '@/store/reelsStore';
import { go } from '@/utils/navigation';

const GAP = 6;
const EMPTY: string[] = [];

// Memoized: Home re-renders on scroll and store updates; the row only redraws
// when its refresh token changes or its own Reels/profile slices change.
export const SuggestedReels = memo(function SuggestedReels({ refreshToken = 0 }: { refreshToken?: number }) {
  const theme = useTheme();
  const { gutter, width } = useLayout();
  const reels = useReelsStore((state) => state.reels);
  const status = useReelsStore((state) => state.status);
  const viewedIds = useReelsStore((state) => state.viewedIds);
  const hiddenIds = useReelsStore((state) => state.hiddenIds);
  const pendingDeleteIds = useReelsStore((state) => state.pendingDeleteIds);
  const me = useProfileStore((state) => state.me);
  const followingMap = useProfileStore((state) => state.following);
  const blocked = useProfileStore((state) => state.blocked);
  const users = useProfileStore((state) => state.users);
  const [measuredWidth, setMeasuredWidth] = useState(0);

  useEffect(() => {
    if (status === 'idle') void useReelsStore.getState().load();
  }, [status]);

  const following = followingMap[me] ?? EMPTY;
  const eligible = useMemo(
    () =>
      me
        ? eligibleSuggestedReels({
            reels,
            me,
            following,
            users,
            viewedIds,
            hiddenIds,
            pendingDeleteIds,
            blocked,
          })
        : [],
    [reels, me, following, users, viewedIds, hiddenIds, pendingDeleteIds, blocked]
  );

  // A refresh token or a new unseen-reel set makes a fresh order.
  const suggestions = useMemo(
    () => shuffleReels(eligible).slice(0, SUGGESTED_REELS_LIMIT),
    [eligible, refreshToken]
  );

  if (!me || !suggestions.length) return null;

  const order = suggestions.map((reel) => reel.id);
  const rowWidth = measuredWidth > 0 ? measuredWidth : width;
  const available = Math.max(120, rowWidth - gutter * 2);
  // Two full cards and about half of the third fit on a phone.
  const cardWidth = Math.round(Math.min(150, Math.max(96, (available - GAP * 2) / 2.45)));
  const cardHeight = Math.round((cardWidth * 16) / 9);

  const open = (reelId: string) => {
    // Home stays mounted under the player and keeps its posts and scroll
    // position when Back closes the player.
    preserveHomeFeedOnReturn();
    go(suggestedReelPath(reelId, order));
  };

  return (
    <View
      style={styles.section}
      onLayout={(event) => {
        const next = Math.round(event.nativeEvent.layout.width);
        if (next > 0 && next !== measuredWidth) setMeasuredWidth(next);
      }}>
      <Text style={[styles.title, { color: theme.text, paddingHorizontal: gutter }]}>
        {SUGGESTED_REELS_TITLE}
      </Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={[styles.row, { paddingHorizontal: gutter }]}>
        {suggestions.map((reel) => (
          <Pressable
            key={reel.id}
            onPress={() => open(reel.id)}
            style={({ pressed }) => [
              styles.card,
              {
                width: cardWidth,
                height: cardHeight,
                backgroundColor: theme.skeleton,
                opacity: pressed ? 0.82 : 1,
              },
            ]}
            accessibilityRole="button"
            accessibilityLabel={`Open suggested reel by ${reel.username}`}>
            <Image
              source={typeof reel.poster === 'string' ? { uri: reel.poster } : reel.poster}
              style={styles.poster}
              resizeMode="cover"
            />
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
});

const styles = StyleSheet.create({
  section: { paddingTop: 8, paddingBottom: 14 },
  title: { fontSize: 15, fontWeight: '700', marginBottom: 10 },
  row: { gap: GAP },
  card: { borderRadius: 8, overflow: 'hidden' },
  poster: { width: '100%', height: '100%' },
});
