/**
 * Full-screen GIPHY browser: /giphy and /giphy/search.
 *
 * Same rules as the sheet — GIF | Stickers tabs, search on top, trending
 * first, 3 columns for GIFs and 2 for stickers — but it fills the screen, for
 * a deep link or the "GIFs" row in Settings. A tap opens the GIF page.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { useEffect, useMemo, useState } from 'react';
import {
  Animated,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GIPHY_COLORS, GIPHY_SIZES } from '@/config/giphy';
import { gifPreview, isGiphyConfigured, type GiphyGif } from '@/lib/giphy';
import { useLayout } from '@/lib/layout';
import { useTheme } from '@/lib/theme';
import { useGiphyStore, type GiphyTab } from '@/store/giphyStore';
import { go, goBack } from '@/utils/navigation';

const CATEGORY_LABELS: Record<string, string> = {
  reactions: 'Reactions',
  animals: 'Animals',
  emotions: 'Emotions',
  memes: 'Memes',
  'food-drink': 'Food & Drink',
  sports: 'Sports',
  entertainment: 'Entertainment',
  actions: 'Actions',
};

export function GiphyBrowser({
  title = 'GIFs',
  autoFocus = false,
}: {
  title?: string;
  autoFocus?: boolean;
}) {
  const theme = useTheme();
  const layout = useLayout();
  const { width } = useWindowDimensions();
  const [tab, setTabState] = useState<GiphyTab>('gifs');
  const [query, setQuery] = useState('');

  const trendingGifs = useGiphyStore((state) => state.trendingGifs);
  const trendingStickers = useGiphyStore((state) => state.trendingStickers);
  const searchResults = useGiphyStore((state) => state.searchResults);
  const categories = useGiphyStore((state) => state.categories);
  const favorites = useGiphyStore((state) => state.favorites);
  const recentGifs = useGiphyStore((state) => state.recentGifs);
  const isLoading = useGiphyStore((state) => state.isLoading);
  const isSearching = useGiphyStore((state) => state.isSearching);
  const category = useGiphyStore((state) => state.category);
  const getTrending = useGiphyStore((state) => state.getTrending);
  const getStickers = useGiphyStore((state) => state.getStickers);
  const getCategories = useGiphyStore((state) => state.getCategories);
  const searchGifs = useGiphyStore((state) => state.searchGifs);
  const setCategory = useGiphyStore((state) => state.setCategory);
  const toggleFavorite = useGiphyStore((state) => state.toggleFavorite);

  const columns = tab === 'stickers' ? 2 : 3;
  const gridWidth = width - layout.gutter * 2;
  const cellWidth = (gridWidth - GIPHY_SIZES.gridGap * (columns - 1)) / columns;
  const cellHeight = GIPHY_SIZES.stickerHeight;

  useEffect(() => {
    void getTrending();
    void getStickers();
    void getCategories();
  }, [getCategories, getStickers, getTrending]);

  useEffect(() => {
    const timer = setTimeout(() => void searchGifs(query), 0);
    return () => clearTimeout(timer);
  }, [query, searchGifs]);

  const setTab = (next: GiphyTab) => {
    setTabState(next);
    setQuery('');
    useGiphyStore.setState({ query: '', searchResults: [] });
  };

  const trimmedQuery = query.trim();

  // A search or a category owns the grid: an empty answer must stay empty, not
  // fall back to trending GIFs that do not match the words on screen.
  const base: GiphyGif[] = useMemo(() => {
    if (trimmedQuery || category) return searchResults;
    return tab === 'stickers' ? trendingStickers : trendingGifs;
  }, [category, searchResults, tab, trendingGifs, trendingStickers, trimmedQuery]);

  const shownFavorites = favorites.filter((gif) => gif.isSticker === (tab === 'stickers'));
  const shownRecent = recentGifs.filter((gif) => gif.isSticker === (tab === 'stickers'));

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { paddingHorizontal: layout.gutter, borderColor: theme.border }]}>
        <Pressable onPress={() => goBack('/settings')} style={styles.icon} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>{title}</Text>
        <View style={styles.icon} />
      </View>

      <View style={[styles.search, { marginHorizontal: layout.gutter }]}>
        <Ionicons name="search" size={16} color={GIPHY_COLORS.muted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search GIPHY"
          placeholderTextColor={GIPHY_COLORS.muted}
          style={styles.searchInput}
          autoFocus={autoFocus}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          accessibilityLabel="Search GIPHY"
        />
        {query ? (
          <Pressable onPress={() => setQuery('')} style={styles.clear} accessibilityLabel="Clear search">
            <Ionicons name="close-circle" size={16} color={GIPHY_COLORS.muted} />
          </Pressable>
        ) : null}
      </View>

      <View style={[styles.tabs, { paddingHorizontal: layout.gutter }]}>
        {(['gifs', 'stickers'] as GiphyTab[]).map((key) => (
          <Pressable
            key={key}
            onPress={() => setTab(key)}
            style={styles.tab}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === key }}>
            <Text style={[styles.tabText, { color: tab === key ? theme.text : GIPHY_COLORS.muted }]}>
              {key === 'gifs' ? 'GIF' : 'Stickers'}
            </Text>
            {tab === key ? <View style={[styles.tabLine, { backgroundColor: theme.text }]} /> : null}
          </Pressable>
        ))}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.chips, { paddingHorizontal: layout.gutter }]}>
        <Pressable
          onPress={() => void setCategory(null)}
          style={[styles.chip, { backgroundColor: !category ? '#000000' : '#F2F2F2' }]}
          accessibilityLabel="Trending">
          <Text style={[styles.chipText, { color: !category ? '#FFFFFF' : '#000000' }]}>Trending</Text>
        </Pressable>
        {(categories.length
          ? categories
          : Object.entries(CATEGORY_LABELS).map(([slug, name]) => ({ slug, name }))
        ).map((chip) => {
          const active = category === chip.slug;
          return (
            <Pressable
              key={chip.slug}
              onPress={() => void setCategory(active ? null : chip.slug)}
              style={[styles.chip, { backgroundColor: active ? '#000000' : '#F2F2F2' }]}
              accessibilityLabel={`${CATEGORY_LABELS[chip.slug] ?? chip.name} category`}>
              <Text style={[styles.chipText, { color: active ? '#FFFFFF' : '#000000' }]}>
                {CATEGORY_LABELS[chip.slug] ?? chip.name}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <ScrollView contentContainerStyle={[styles.body, { paddingHorizontal: layout.gutter }]}>
        {isSearching || (isLoading && !base.length) ? <Skeleton width={cellWidth} height={cellHeight} /> : null}

        {!isSearching && !base.length && !isLoading ? (
          <Text style={styles.empty}>
            {trimmedQuery
              ? `No results for “${trimmedQuery}”`
              : category
                ? 'Nothing in this category yet.'
                : isGiphyConfigured()
                ? 'GIPHY has nothing here right now.'
                : 'Add a GIPHY API key to load GIFs.'}
          </Text>
        ) : null}

        {!query.trim() && !category && shownRecent.length ? (
          <>
            <Text style={styles.section}>Recent</Text>
            <Grid
              items={shownRecent}
              width={cellWidth}
              height={cellHeight}
              onOpen={(gif) => go(`/giphy/${gif.id}`)}
              onFavorite={(gif) => void toggleFavorite(gif)}
            />
          </>
        ) : null}

        {!query.trim() && !category && shownFavorites.length ? (
          <>
            <Text style={styles.section}>Favorites</Text>
            <Grid
              items={shownFavorites}
              width={cellWidth}
              height={cellHeight}
              onOpen={(gif) => go(`/giphy/${gif.id}`)}
              onFavorite={(gif) => void toggleFavorite(gif)}
            />
          </>
        ) : null}

        {base.length ? (
          <>
            <View style={styles.sectionRow}>
              <Text style={styles.section}>
                {trimmedQuery
                  ? `“${trimmedQuery}”`
                  : category
                    ? CATEGORY_LABELS[category] ?? category
                    : 'Trending'}
              </Text>
              {!query.trim() && !category ? (
                <View style={styles.trending}>
                  <Ionicons name="flame" size={10} color="#FFFFFF" />
                  <Text style={styles.trendingText}>TRENDING</Text>
                </View>
              ) : null}
            </View>
            <Grid
              items={base}
              width={cellWidth}
              height={cellHeight}
              onOpen={(gif) => go(`/giphy/${gif.id}`)}
              onFavorite={(gif) => void toggleFavorite(gif)}
            />
          </>
        ) : null}
        <Text style={styles.credit}>Powered by GIPHY</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function Grid({
  items,
  width,
  height,
  onOpen,
  onFavorite,
}: {
  items: GiphyGif[];
  width: number;
  height: number;
  onOpen: (gif: GiphyGif) => void;
  onFavorite: (gif: GiphyGif) => void;
}) {
  return (
    <View style={styles.grid}>
      {items.map((gif) => (
        <Pressable
          key={gif.id}
          onPress={() => {
            Haptics.selectionAsync().catch(() => {});
            onOpen(gif);
          }}
          onLongPress={() => onFavorite(gif)}
          delayLongPress={320}
          style={[styles.cell, { width, height }, gif.isSticker && styles.cellSticker]}
          accessibilityRole="button"
          accessibilityLabel={gif.title || 'GIF'}>
          <Image
            source={{ uri: gifPreview(gif) }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            autoplay
            accessibilityLabel={gif.title}
          />
          <View style={styles.badge} pointerEvents="none">
            <Text style={styles.badgeText}>GIPHY</Text>
          </View>
          {gif.isFavorite ? (
            <View style={styles.star} pointerEvents="none">
              <Ionicons name="star" size={11} color="#FFC107" />
            </View>
          ) : null}
        </Pressable>
      ))}
    </View>
  );
}

function Skeleton({ width, height }: { width: number; height: number }) {
  const pulse = useMemo(() => new Animated.Value(0.35), []);
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 0.85, duration: 600, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.35, duration: 600, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  return (
    <View style={styles.grid}>
      {Array.from({ length: 9 }).map((_, index) => (
        <Animated.View key={index} style={[styles.skeleton, { width, height, opacity: pulse }]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 16, fontWeight: '700' },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 40,
    marginTop: 10,
    borderRadius: 10,
    backgroundColor: GIPHY_COLORS.searchBg,
    paddingHorizontal: 10,
  },
  searchInput: { flex: 1, fontSize: 14, color: '#000000', paddingVertical: 0 },
  clear: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  tabs: { flexDirection: 'row', gap: 18, paddingTop: 4 },
  tab: { minHeight: 40, justifyContent: 'center', alignItems: 'center' },
  tabText: { fontSize: 14, fontWeight: '700' },
  tabLine: { height: 2, alignSelf: 'stretch', borderRadius: 1, marginTop: 4 },
  chips: { gap: 8, paddingVertical: 8 },
  chip: { height: 30, paddingHorizontal: 12, borderRadius: 15, justifyContent: 'center' },
  chipText: { fontSize: 12, fontWeight: '700' },
  body: { paddingBottom: 28 },
  section: { fontSize: 12, fontWeight: '700', color: GIPHY_COLORS.muted, marginTop: 8, marginBottom: 6 },
  sectionRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  trending: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: GIPHY_COLORS.trendingBg,
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  trendingText: { color: '#FFFFFF', fontSize: 9, fontWeight: '800' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GIPHY_SIZES.gridGap },
  cell: { borderRadius: GIPHY_SIZES.radius, overflow: 'hidden', backgroundColor: '#EFEFEF' },
  cellSticker: { backgroundColor: 'transparent' },
  badge: {
    position: 'absolute',
    left: 5,
    bottom: 5,
    backgroundColor: '#000000',
    borderRadius: 3,
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  badgeText: { color: '#FFFFFF', fontSize: 8, fontWeight: '800', letterSpacing: 0.3 },
  star: {
    position: 'absolute',
    top: 4,
    left: 4,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  skeleton: { borderRadius: GIPHY_SIZES.radius, backgroundColor: '#E4E4E4' },
  empty: { fontSize: 14, color: GIPHY_COLORS.muted, textAlign: 'center', paddingVertical: 40 },
  credit: { fontSize: 11, color: GIPHY_COLORS.muted, textAlign: 'center', marginTop: 18 },
});
