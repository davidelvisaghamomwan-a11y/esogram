/**
 * Category page (/explore/category/:categoryId,
 * esogram://explore/category/food).
 *
 * The category is a smaller Explore: its best reels on top, its sub-categories
 * as chips and its posts as a grid. Follow Category asks for those posts in the
 * feed later.
 */
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { TileGrid } from '@/components/explore/TileGrid';
import { ExploreTileCell } from '@/components/explore/Tile';
import {
  ExploreHeader,
  ExploreToast,
  PrimaryButton,
  SmallChips,
} from '@/components/explore/ui';
import { useExplorePalette } from '@/lib/exploreTheme';
import {
  categoryById,
  formatViews,
  orderTilesByCategory,
  type ExploreTile,
} from '@/lib/exploreData';
import { go } from '@/utils/navigation';
import { useExploreStore } from '@/store/exploreStore';

export default function CategoryScreen() {
  const { categoryId } = useLocalSearchParams<{ categoryId?: string }>();
  const category = categoryById(typeof categoryId === 'string' ? categoryId : 'all');
  const palette = useExplorePalette();
  const hydrate = useExploreStore((state) => state.hydrate);
  const pool = useExploreStore((state) => state.pool);
  const followedCategories = useExploreStore((state) => state.followedCategories);
  const followCategory = useExploreStore((state) => state.followCategory);
  const [sub, setSub] = useState('all');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  const categoryTiles = useMemo(
    () =>
      orderTilesByCategory(
        pool.filter((tile) => tile.kind !== 'sponsored'),
        category.id
      ),
    [pool, category.id]
  );

  const tiles = useMemo(() => {
    if (sub === 'all') return categoryTiles;
    const word = sub.split('-')[0].split(' ')[0].toLowerCase();
    return categoryTiles.filter(
      (tile) => tile.caption.toLowerCase().includes(word) || tile.tags.some((tag) => tag.includes(word))
    );
  }, [categoryTiles, sub]);

  const topReels = useMemo(
    () =>
      categoryTiles
        .filter((tile) => tile.kind === 'reel')
        .sort((a, b) => (b.views ?? 0) - (a.views ?? 0))
        .slice(0, 6),
    [categoryTiles]
  );

  const following = followedCategories.includes(category.id);

  const header = (
    <View>
      <View style={[styles.hero, { borderBottomColor: palette.border }]}>
        <Text style={[styles.title, { color: palette.text }]}>{category.label}</Text>
        <Text style={[styles.subtitle, { color: palette.secondary }]}>
          {categoryTiles.length} posts in this category
        </Text>
        <Pressable
          onPress={() => {
            Haptics.selectionAsync().catch(() => {});
            followCategory(category.id);
            setNotice(following ? 'Category unfollowed' : `${category.label} added to your feed`);
          }}
          style={[
            styles.followCategory,
            { borderColor: following ? palette.border : palette.text },
            following ? { backgroundColor: palette.chipBg } : { backgroundColor: palette.chipActiveBg },
          ]}
          accessibilityRole="button"
          accessibilityLabel={following ? `Unfollow ${category.label}` : `Follow ${category.label}`}>
          <Text style={[styles.followText, { color: following ? palette.text : palette.chipActiveText }]}>
            {following ? 'Following' : 'Follow category'}
          </Text>
        </Pressable>
      </View>

      {topReels.length ? (
        <View style={styles.reelsSection}>
          <Text style={[styles.sectionTitle, { color: palette.text }]}>Trending in {category.label}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.reelRow}>
            {topReels.map((tile) => (
              <View key={tile.id} style={styles.reelCard}>
                <ExploreTileCell
                  tile={tile}
                  size={124}
                  onPress={() => go(`/reel/${tile.reelId}?source=explore`)}
                />
                <Text style={[styles.reelMeta, { color: palette.secondary }]} numberOfLines={1}>
                  {formatViews(tile.views ?? 0)} views
                </Text>
              </View>
            ))}
          </ScrollView>
        </View>
      ) : null}

      {category.subcategories.length ? (
        <SmallChips
          items={[{ id: 'all', label: 'All' }, ...category.subcategories]}
          active={sub}
          onSelect={(item) => setSub(item.id)}
        />
      ) : null}
    </View>
  );

  const openTile = (tile: ExploreTile) => {
    if (tile.reelId) go(`/reel/${tile.reelId}?source=explore`);
    else if (tile.postId) go(`/post/${tile.postId}?from=explore`);
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: palette.background }]} edges={['top']}>
      <ExploreHeader title={category.label} subtitle="Category" />
      <TileGrid
        tiles={tiles}
        header={header}
        onPressTile={openTile}
        empty={
          <View style={styles.empty}>
            <Text style={[styles.emptyTitle, { color: palette.text }]}>
              No posts found for this category
            </Text>
            <Text style={[styles.emptyText, { color: palette.secondary }]}>
              Nobody posted in {category.label} yet. Try all categories.
            </Text>
            <PrimaryButton label="Reset filter" onPress={() => setSub('all')} />
            <PrimaryButton label="Back to Explore" onPress={() => go('/explore')} tone="light" />
          </View>
        }
      />
      {notice ? <ExploreToast text={notice} onDismiss={() => setNotice('')} /> : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  hero: { alignItems: 'center', paddingVertical: 20, borderBottomWidth: StyleSheet.hairlineWidth },
  title: { fontSize: 24, fontWeight: '700' },
  subtitle: { fontSize: 14, marginTop: 4 },
  followCategory: {
    marginTop: 12,
    minHeight: 34,
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 18,
    justifyContent: 'center',
  },
  followText: { fontSize: 13, fontWeight: '700' },
  reelsSection: { paddingTop: 12 },
  sectionTitle: { fontSize: 16, fontWeight: '700', paddingHorizontal: 12, paddingBottom: 8 },
  reelRow: { gap: 2, paddingHorizontal: 12 },
  reelCard: { width: 124 },
  reelMeta: { fontSize: 11, paddingTop: 4 },
  empty: { alignItems: 'center', paddingHorizontal: 32, paddingTop: 48, gap: 10 },
  emptyTitle: { fontSize: 16, fontWeight: '700', textAlign: 'center' },
  emptyText: { fontSize: 14, textAlign: 'center', lineHeight: 19, marginBottom: 4 },
});
