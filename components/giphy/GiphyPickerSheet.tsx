/**
 * The GIPHY picker — one bottom sheet for story, reel, DM and live.
 *
 * It opens over the screen (70% high) so the story, the chat or the live
 * keeps running behind it. Layout:
 *   GIF | Stickers tabs, a search box with a 300 ms debounce, category chips,
 *   then a grid. Trending is the first paint, never a blank screen.
 *
 * Grid widths follow the brief: 3 columns for a DM GIF, 2 columns for a
 * sticker (a sticker is transparent and needs the room).
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GIPHY_COLORS, GIPHY_SIZES } from '@/config/giphy';
import { gifPreview, isGiphyConfigured, type GiphyGif } from '@/lib/giphy';
import { useGiphyStore, type GiphyTab } from '@/store/giphyStore';

export type GiphyPickMode = 'dm' | 'story' | 'reel' | 'live';

const TABS: { key: GiphyTab; label: string }[] = [
  { key: 'gifs', label: 'GIF' },
  { key: 'stickers', label: 'Stickers' },
];

const CATEGORY_LABELS: Record<string, string> = {
  reactions: 'Reactions',
  'entertainment': 'Entertainment',
  'actions': 'Actions',
  'animals': 'Animals',
  'emotions': 'Emotions',
  'food-drink': 'Food & Drink',
  'memes': 'Memes',
  'sports': 'Sports',
  'stickers': 'Stickers',
  'trending': 'Trending',
};

export function GiphyPickerSheet({
  visible,
  mode = 'dm',
  initialTab = 'gifs',
  onClose,
  onPick,
  onOpenGif,
}: {
  visible: boolean;
  mode?: GiphyPickMode;
  initialTab?: GiphyTab;
  onClose: () => void;
  onPick: (gif: GiphyGif) => void;
  onOpenGif?: (gif: GiphyGif) => void;
}) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [tab, setTabState] = useState<GiphyTab>(initialTab);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string | null>(null);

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
  const addRecent = useGiphyStore((state) => state.addRecent);
  const toggleFavorite = useGiphyStore((state) => state.toggleFavorite);

  const columns = tab === 'stickers' ? 2 : 3;
  const cellHeight = mode === 'dm' ? GIPHY_SIZES.dmHeight : GIPHY_SIZES.stickerHeight;
  const gridWidth = width - GIPHY_SIZES.sheetPadding * 2;
  const cellWidth = (gridWidth - GIPHY_SIZES.gridGap * (columns - 1)) / columns;

  // The sheet opens on its tab, loads trending at once and never shows blank.
  useEffect(() => {
    if (!visible) return;
    setTabState(initialTab);
    setQuery('');
    setSelected(null);
    if (initialTab === 'stickers') void getStickers();
    else void getTrending();
    void getCategories();
  }, [getCategories, getStickers, getTrending, initialTab, visible]);

  // The store waits 300 ms and drops an older answer.
  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(() => void searchGifs(query), 0);
    return () => clearTimeout(timer);
  }, [query, searchGifs, visible]);

  const setTab = (next: GiphyTab) => {
    setTabState(next);
    setSelected(null);
    setQuery('');
    useGiphyStore.setState({ query: '', searchResults: [] });
    if (next === 'stickers') void getStickers();
    else void getTrending();
  };

  const trimmedQuery = query.trim();

  // A search or a category owns the grid: an empty answer must stay empty, not
  // fall back to trending GIFs that do not match the words on screen.
  const base: GiphyGif[] = useMemo(() => {
    if (trimmedQuery || category) return searchResults;
    if (tab === 'stickers') return trendingStickers;
    return trendingGifs;
  }, [category, searchResults, tab, trendingGifs, trendingStickers, trimmedQuery]);

  // Favorites and recents are local lists, so they show with no network too.
  const shownFavorites = favorites.filter((gif) => gif.isSticker === (tab === 'stickers'));
  const shownRecent = recentGifs.filter((gif) => gif.isSticker === (tab === 'stickers'));
  const categoryChips = categories.length
    ? categories.slice(0, 10)
    : [
        { name: 'Reactions', slug: 'reactions' },
        { name: 'Animals', slug: 'animals' },
        { name: 'Emotions', slug: 'emotions' },
        { name: 'Memes', slug: 'memes' },
        { name: 'Food & Drink', slug: 'food-drink' },
        { name: 'Sports', slug: 'sports' },
      ];

  const pick = (gif: GiphyGif) => {
    setSelected(gif.id);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    addRecent(gif);
    onPick(gif);
  };

  const grid = (items: GiphyGif[]) => (
    <View style={styles.grid}>
      {items.map((gif) => (
        <GifCell
          key={gif.id}
          gif={gif}
          width={cellWidth}
          height={cellHeight}
          selected={selected === gif.id}
          onPress={() => pick(gif)}
          onLongPress={() => toggleFavorite(gif)}
          onOpen={onOpenGif ? () => onOpenGif(gif) : undefined}
        />
      ))}
    </View>
  );

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close GIF picker" />
        <View style={[styles.sheet, { paddingBottom: insets.bottom, maxHeight: '70%' }]}>
          <View style={styles.grabber} />

          <View style={styles.titleRow}>
            <Text style={styles.title}>
              {mode === 'story' || mode === 'reel'
                ? 'Add a GIF'
                : mode === 'live'
                  ? 'Send a GIF'
                  : 'Send a GIF'}
            </Text>
            <View style={styles.giphyPill}>
              <Text style={styles.giphyPillText}>GIPHY</Text>
            </View>
            <Pressable
              onPress={onClose}
              style={styles.close}
              accessibilityRole="button"
              accessibilityLabel="Close">
              <Ionicons name="close" size={22} color={GIPHY_COLORS.text} />
            </Pressable>
          </View>

          {/* Search — always on top, above the tabs. */}
          <View style={styles.search}>
            <Ionicons name="search" size={16} color={GIPHY_COLORS.muted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search GIPHY"
              placeholderTextColor={GIPHY_COLORS.muted}
              style={styles.searchInput}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
              accessibilityLabel="Search GIPHY"
            />
            {query ? (
              <Pressable
                onPress={() => setQuery('')}
                style={styles.clear}
                accessibilityRole="button"
                accessibilityLabel="Clear search">
                <Ionicons name="close-circle" size={16} color={GIPHY_COLORS.muted} />
              </Pressable>
            ) : null}
          </View>

          <View style={styles.tabs}>
            {TABS.map((item) => (
              <Pressable
                key={item.key}
                onPress={() => setTab(item.key)}
                style={styles.tab}
                accessibilityRole="tab"
                accessibilityState={{ selected: tab === item.key }}
                accessibilityLabel={`${item.label} tab`}>
                <Text style={[styles.tabText, tab === item.key && styles.tabTextActive]}>
                  {item.label}
                </Text>
                {tab === item.key ? <View style={styles.tabLine} /> : null}
              </Pressable>
            ))}
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            <Pressable
              onPress={() => void setCategory(null)}
              style={[styles.chip, !category && styles.chipActive]}
              accessibilityRole="button"
              accessibilityLabel="Trending">
              <Text style={[styles.chipText, !category && styles.chipTextActive]}>Trending</Text>
            </Pressable>
            {categoryChips.map((chip) => (
              <Pressable
                key={chip.slug}
                onPress={() => void setCategory(chip.slug === category ? null : chip.slug)}
                style={[styles.chip, category === chip.slug && styles.chipActive]}
                accessibilityRole="button"
                accessibilityLabel={`${CATEGORY_LABELS[chip.slug] ?? chip.name} category`}>
                <Text style={[styles.chipText, category === chip.slug && styles.chipTextActive]}>
                  {CATEGORY_LABELS[chip.slug] ?? chip.name}
                </Text>
              </Pressable>
            ))}
          </ScrollView>

          <ScrollView
            contentContainerStyle={styles.body}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}>
            {isSearching || (isLoading && !base.length) ? <Shimmer width={cellWidth} height={cellHeight} /> : null}

            {!isSearching && !base.length && !isLoading ? (
              <View style={styles.emptyWrap}>
                <Text style={styles.empty}>
                  {trimmedQuery
                    ? `No results for “${trimmedQuery}”`
                    : category
                      ? 'Nothing in this category yet.'
                      : isGiphyConfigured()
                      ? 'GIPHY has nothing here right now. Try a search.'
                      : 'Add a GIPHY API key to load GIFs.'}
                </Text>
              </View>
            ) : null}

            {!query.trim() && !category && shownRecent.length ? (
              <>
                <Text style={styles.section}>Recent</Text>
                {grid(shownRecent)}
              </>
            ) : null}

            {!query.trim() && !category && shownFavorites.length ? (
              <>
                <Text style={styles.section}>Favorites</Text>
                {grid(shownFavorites)}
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
                    <View style={styles.trendingBadge}>
                      <Ionicons name="flame" size={10} color="#FFFFFF" />
                      <Text style={styles.trendingText}>TRENDING</Text>
                    </View>
                  ) : null}
                </View>
                {grid(base)}
              </>
            ) : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/** One tile: pops 200 ms on tap, carries the GIPHY credit and an optional open button. */
function GifCell({
  gif,
  width,
  height,
  selected,
  onPress,
  onLongPress,
  onOpen,
}: {
  gif: GiphyGif;
  width: number;
  height: number;
  selected: boolean;
  onPress: () => void;
  onLongPress: () => void;
  onOpen?: () => void;
}) {
  const pop = useRef(new Animated.Value(1)).current;
  const [favorite, setFavorite] = useState(gif.isFavorite);

  useEffect(() => {
    setFavorite(gif.isFavorite);
  }, [gif.isFavorite]);

  const press = () => {
    Animated.sequence([
      Animated.timing(pop, { toValue: 0.92, duration: 90, useNativeDriver: true }),
      Animated.spring(pop, { toValue: 1, friction: 4, tension: 140, useNativeDriver: true }),
    ]).start();
    onPress();
  };

  return (
    <Animated.View style={{ transform: [{ scale: pop }] }}>
      <Pressable
        onPress={press}
        onLongPress={onLongPress}
        delayLongPress={320}
        style={[
          styles.cell,
          { width, height },
          gif.isSticker && styles.cellSticker,
          selected && styles.cellSelected,
        ]}
        accessibilityRole="button"
        accessibilityLabel={gif.title || 'GIF'}>
        <Image
          source={{ uri: gifPreview(gif) }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          autoplay
          transition={80}
          accessibilityLabel={gif.title}
        />
        <View style={styles.gifBadge} pointerEvents="none">
          <Text style={styles.gifBadgeText}>GIPHY</Text>
        </View>
        {favorite ? (
          <View style={styles.star} pointerEvents="none">
            <Ionicons name="star" size={11} color="#FFC107" />
          </View>
        ) : null}
        {onOpen ? (
          <Pressable
            onPress={onOpen}
            style={styles.open}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Open GIF details">
            <Ionicons name="expand-outline" size={12} color="#FFFFFF" />
          </Pressable>
        ) : null}
      </Pressable>
    </Animated.View>
  );
}

/** The shimmer the brief asks for while a search runs. */
function Shimmer({ width, height }: { width: number; height: number }) {
  const pulse = useRef(new Animated.Value(0.35)).current;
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
    <View style={styles.grid} pointerEvents="none">
      {Array.from({ length: 9 }).map((_, index) => (
        <Animated.View
          key={index}
          style={[
            styles.skeleton,
            { width, height, opacity: pulse },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: {
    height: '70%',
    backgroundColor: GIPHY_COLORS.background,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    overflow: 'hidden',
  },
  grabber: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#DBDBDB',
    alignSelf: 'center',
    marginTop: 8,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: GIPHY_SIZES.sheetPadding,
    paddingTop: 6,
  },
  title: { flex: 1, fontSize: 16, fontWeight: '700', color: GIPHY_COLORS.text },
  giphyPill: {
    backgroundColor: GIPHY_COLORS.badgeBg,
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  giphyPillText: { color: '#FFFFFF', fontSize: 9, fontWeight: '800', letterSpacing: 0.5 },
  close: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: GIPHY_SIZES.sheetPadding,
    marginTop: 2,
    height: 40,
    borderRadius: 10,
    backgroundColor: GIPHY_COLORS.searchBg,
    paddingHorizontal: 10,
  },
  searchInput: { flex: 1, fontSize: 14, color: GIPHY_COLORS.text, paddingVertical: 0 },
  clear: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  tabs: { flexDirection: 'row', gap: 18, paddingHorizontal: GIPHY_SIZES.sheetPadding, paddingTop: 4 },
  tab: { minHeight: 40, justifyContent: 'center', alignItems: 'center' },
  tabText: { fontSize: 14, fontWeight: '700', color: GIPHY_COLORS.muted },
  tabTextActive: { color: '#000000' },
  tabLine: { height: 2, alignSelf: 'stretch', backgroundColor: '#000000', borderRadius: 1, marginTop: 4 },
  chips: { gap: GIPHY_SIZES.chipGap, paddingHorizontal: GIPHY_SIZES.sheetPadding, paddingVertical: 8 },
  chip: {
    height: 30,
    paddingHorizontal: 12,
    borderRadius: 15,
    backgroundColor: '#F2F2F2',
    justifyContent: 'center',
  },
  chipActive: { backgroundColor: '#000000' },
  chipText: { fontSize: 12, fontWeight: '700', color: GIPHY_COLORS.text },
  chipTextActive: { color: '#FFFFFF' },
  body: { paddingHorizontal: GIPHY_SIZES.sheetPadding, paddingBottom: 28 },
  sectionRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4, marginBottom: 6 },
  section: { fontSize: 12, fontWeight: '700', color: GIPHY_COLORS.muted, marginTop: 6, marginBottom: 6 },
  trendingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: GIPHY_COLORS.trendingBg,
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 2,
    marginTop: 1,
  },
  trendingText: { color: '#FFFFFF', fontSize: 9, fontWeight: '800', letterSpacing: 0.3 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GIPHY_SIZES.gridGap },
  cell: {
    borderRadius: GIPHY_SIZES.radius,
    overflow: 'hidden',
    backgroundColor: '#EFEFEF',
  },
  cellSticker: { backgroundColor: 'transparent' },
  cellSelected: { borderWidth: 2, borderColor: GIPHY_COLORS.selected },
  gifBadge: {
    position: 'absolute',
    left: 5,
    bottom: 5,
    backgroundColor: GIPHY_COLORS.badgeBg,
    borderRadius: 3,
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  gifBadgeText: { color: '#FFFFFF', fontSize: 8, fontWeight: '800', letterSpacing: 0.3 },
  star: {
    position: 'absolute',
    top: 4,
    left: 4,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 8,
    width: 16,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  open: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  skeleton: { borderRadius: GIPHY_SIZES.radius, backgroundColor: '#E4E4E4' },
  emptyWrap: { paddingVertical: 40, alignItems: 'center' },
  empty: { fontSize: 14, color: GIPHY_COLORS.muted, textAlign: 'center' },
});
