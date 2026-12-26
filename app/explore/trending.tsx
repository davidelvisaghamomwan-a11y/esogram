import { EMPTY_ARRAY } from '@/lib/stableEmpty';
/**
 * Trending Now (/explore/trending, esogram://explore/trending).
 *
 * Four lists that answer "what is happening": reels by reach, hashtags by
 * growth, audio by use and creators by attention. The page asks the store for a
 * fresh page once an hour, because a trend that never moves is not a trend.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ExploreTileCell } from '@/components/explore/Tile';
import { ExploreHeader, PersonRow, SectionTitle } from '@/components/explore/ui';
import { useExplorePalette } from '@/lib/exploreTheme';
import {
  formatCount,
  postCountLabel,
  trendingAudio,
  trendingHashtags,
} from '@/lib/exploreData';
import { go } from '@/utils/navigation';
import { useExploreStore } from '@/store/exploreStore';
import { useProfileStore } from '@/store/profileStore';

const HOUR = 60 * 60 * 1000;

export default function TrendingScreen() {
  const palette = useExplorePalette();
  const hydrate = useExploreStore((state) => state.hydrate);
  const pool = useExploreStore((state) => state.pool);
  const refresh = useExploreStore((state) => state.refresh);
  const refreshing = useExploreStore((state) => state.refreshing);
  const users = useProfileStore((state) => state.users);
  const me = useProfileStore((state) => state.me);
  const reels = useProfileStore((state) => state.reels);
  const following = useProfileStore((state) => state.following[state.me] ?? EMPTY_ARRAY);
  const toggleFollow = useProfileStore((state) => state.toggleFollow);
  const [loadedAt, setLoadedAt] = useState(Date.now());

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  // A fresh page every hour, while the screen is open.
  useEffect(() => {
    const timer = setInterval(() => {
      if (Date.now() - loadedAt >= HOUR) {
        void refresh();
        setLoadedAt(Date.now());
      }
    }, 60 * 1000);
    return () => clearInterval(timer);
  }, [loadedAt, refresh]);

  const tags = useMemo(() => trendingHashtags(pool).slice(0, 6), [pool]);
  const audio = useMemo(() => trendingAudio(reels).slice(0, 5), [reels]);
  const topReels = useMemo(
    () =>
      pool
        .filter((tile) => tile.kind === 'reel')
        .sort((a, b) => (b.views ?? 0) - (a.views ?? 0))
        .slice(0, 6),
    [pool]
  );
  const creators = useMemo(
    () =>
      Object.values(users)
        .filter((user) => user.username !== me)
        .slice(0, 6),
    [users, me]
  );

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: palette.background }]} edges={['top']}>
      <ExploreHeader
        title="Trending Now"
        right={<Ionicons name="flame" size={22} color="#FF3040" />}
      />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 32 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              void refresh();
              setLoadedAt(Date.now());
            }}
            tintColor={palette.secondary}
          />
        }>
        <SectionTitle>Trending reels</SectionTitle>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.reelRow}>
          {topReels.length ? (
            topReels.map((tile) => (
              <ExploreTileCell
                key={tile.id}
                tile={tile}
                size={132}
                onPress={() => go(`/reel/${tile.reelId}?source=explore`)}
              />
            ))
          ) : (
            <Text style={[styles.emptyLine, { color: palette.secondary }]}>No reels are hot yet.</Text>
          )}
        </ScrollView>

        <SectionTitle>Trending hashtags</SectionTitle>
        {tags.map((item, index) => (
          <Pressable
            key={item.tag}
            onPress={() => go(`/explore/tags/${encodeURIComponent(item.tag)}`)}
            style={styles.row}
            accessibilityRole="button"
            accessibilityLabel={`Hashtag ${item.tag}`}>
            <Text style={[styles.rank, { color: palette.secondary }]}>{index + 1}</Text>
            <View style={styles.rowText}>
              <Text style={[styles.rowTitle, { color: palette.text }]}>#{item.tag}</Text>
              <Text style={[styles.rowSubtitle, { color: palette.secondary }]}>
                {postCountLabel(item.posts)}
              </Text>
            </View>
            <Text style={styles.growth}>{item.growth}</Text>
          </Pressable>
        ))}
        {!tags.length ? (
          <Text style={[styles.emptyLine, { color: palette.secondary }]}>No hashtags are moving yet.</Text>
        ) : null}

        <SectionTitle>Trending audio</SectionTitle>
        {audio.map((item) => (
          <Pressable
            key={item.id}
            onPress={() => go(`/reels/audio/${encodeURIComponent(item.id)}`)}
            style={styles.row}
            accessibilityRole="button"
            accessibilityLabel={`Audio ${item.name}`}>
            <View style={[styles.audioArt, { backgroundColor: palette.skeleton }]}>
              <Ionicons name="musical-notes" size={20} color={palette.text} />
            </View>
            <View style={styles.rowText}>
              <Text style={[styles.rowTitle, { color: palette.text }]} numberOfLines={1}>
                {item.name}
              </Text>
              <Text style={[styles.rowSubtitle, { color: palette.secondary }]} numberOfLines={1}>
                {item.artist} · {formatCount(item.reels)} reels
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={palette.secondary} />
          </Pressable>
        ))}
        {!audio.length ? (
          <Text style={[styles.emptyLine, { color: palette.secondary }]}>No audio trends yet.</Text>
        ) : null}

        <SectionTitle>Trending creators</SectionTitle>
        {creators.map((user) => (
          <PersonRow
            key={user.username}
            username={user.username}
            name={user.displayName}
            avatar={user.avatar}
            verified={user.isVerified}
            following={following.includes(user.username)}
            onPress={() => go(`/profile/${user.username}`)}
            onFollow={() => toggleFollow(user.username)}
          />
        ))}

        {topReels.length ? (
          <Pressable
            onPress={() => go('/explore')}
            style={styles.exploreMore}
            accessibilityRole="button"
            accessibilityLabel="Explore more">
            <Text style={styles.exploreMoreText}>Explore more</Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  reelRow: { gap: 2, paddingHorizontal: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 10 },
  rowText: { flex: 1, minWidth: 0 },
  rowTitle: { fontSize: 14, fontWeight: '700' },
  rowSubtitle: { fontSize: 12, marginTop: 2 },
  rank: { width: 16, fontSize: 14, fontWeight: '700' },
  growth: { color: '#1DB954', fontSize: 12, fontWeight: '700' },
  audioArt: { width: 42, height: 42, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  emptyLine: { fontSize: 13, paddingHorizontal: 12, paddingBottom: 8 },
  exploreMore: { alignItems: 'center', paddingVertical: 20 },
  exploreMoreText: { color: '#0095F6', fontSize: 14, fontWeight: '700' },
});
