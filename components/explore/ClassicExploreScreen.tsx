/**
 * Explore — the discovery wall (/explore, esogram://explore).
 *
 * No title, no tabs: a search pill, one row of category chips and the photos.
 * That is deliberate. A title would brand a page whose job is to move the
 * viewer into someone else's photo; the pill is the only way in, and the grid is
 * the page. Reels with reach take a 2x2 cell so the wall has a rhythm instead of
 * forty identical squares. Pull down for a reshuffled page, scroll for more, and
 * long press a tile for Save / Not interested / Share.
 */
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ExploreWall } from '@/components/explore/ExploreWall';
import { PreferencesSheet, TileActionsSheet } from '@/components/explore/sheets';
import {
  CategoryChips,
  ExploreSkeleton,
  ExploreToast,
  PrimaryButton,
  SearchPill,
} from '@/components/explore/ui';
import { useExplorePalette } from '@/lib/exploreTheme';
import { generatePostLink, generateReelLink } from '@/utils/deepLink';
import { go } from '@/utils/navigation';
import { useExploreStore, useTileSaved } from '@/store/exploreStore';
import { useTabStore } from '@/store/tabStore';
import { useProfileStore } from '@/store/profileStore';
import { useReelsStore } from '@/store/reelsStore';
import { cacheVideo } from '@/lib/videoCache';
import type { ExploreTile } from '@/lib/exploreData';

export default function ExploreScreen() {
  const palette = useExplorePalette();
  const router = useRouter();
  const hydrate = useExploreStore((state) => state.hydrate);
  const status = useExploreStore((state) => state.status);
  const tiles = useExploreStore((state) => state.tiles);
  const pool = useExploreStore((state) => state.pool);
  const categories = useExploreStore((state) => state.categories);
  const activeCategory = useExploreStore((state) => state.activeCategory);
  const setCategory = useExploreStore((state) => state.setCategory);
  const refresh = useExploreStore((state) => state.refresh);
  const refreshing = useExploreStore((state) => state.refreshing);
  // A second tap on the Explore tab refreshes the grid.
  const exploreTick = useTabStore((state) => state.scrollTicks.explore);
  useEffect(() => {
    if (exploreTick > 0) void refresh();
  }, [exploreTick, refresh]);
  const loadMore = useExploreStore((state) => state.loadMore);
  const loadingMore = useExploreStore((state) => state.loadingMore);
  const profileUsers = useProfileStore((state) => state.users);
  const profileMe = useProfileStore((state) => state.me);
  const profileFollowing = useProfileStore((state) => state.following);

  /**
   * The wall never shows a private account's post or reel to a non-follower.
   * Public accounts and followers pass unchanged.
   */
  const canSee = useCallback(
    (username: string) => {
      const author = profileUsers[username];
      if (!author?.isPrivate) return true;
      if (username === profileMe) return true;
      return (profileFollowing[profileMe] ?? []).includes(username);
    },
    [profileFollowing, profileMe, profileUsers]
  );
  const visiblePool = useMemo(() => pool.filter((tile) => canSee(tile.username)), [canSee, pool]);
  const visibleTiles = useMemo(() => tiles.filter((tile) => canSee(tile.username)), [canSee, tiles]);

  // Keep the first reel videos on the wall in the disk cache, so tapping one
  // plays it from the phone instead of waiting for the network.
  const storeReels = useReelsStore((state) => state.reels);
  const deviceReels = useProfileStore((state) => state.reels);
  const prefetchedReels = useRef('');
  useEffect(() => {
    const urls = new Map<string, string>();
    for (const reel of storeReels) {
      if (typeof reel.video === 'string') urls.set(reel.id, reel.video);
    }
    for (const reel of deviceReels) {
      if (typeof reel.video === 'string' && !urls.has(reel.id)) urls.set(reel.id, reel.video);
    }
    const targets = visibleTiles
      .filter((tile) => tile.reelId && tile.isVideo && urls.has(tile.reelId))
      .slice(0, 4)
      .map((tile) => urls.get(tile.reelId!)!);
    const key = targets.join('|');
    if (!key || key === prefetchedReels.current) return;
    prefetchedReels.current = key;
    for (const url of targets) void cacheVideo(url);
  }, [deviceReels, storeReels, visibleTiles]);

  const toast = useExploreStore((state) => state.toast);
  const clearToast = useExploreStore((state) => state.clearToast);
  const hide = useExploreStore((state) => state.hide);
  const toggleSave = useExploreStore((state) => state.toggleSave);
  const [sheetTile, setSheetTile] = useState<ExploreTile | null>(null);
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  /** The reels in this wall, in wall order, so the player swipes through it. */
  const reelOrder = useMemo(
    () => visiblePool.filter((tile) => tile.reelId).map((tile) => tile.reelId!).slice(0, 24),
    [visiblePool]
  );

  const openTile = useCallback(
    (tile: ExploreTile) => {
      Haptics.selectionAsync().catch(() => {});
      if (tile.kind === 'sponsored') {
        go(`/profile/${tile.username}`);
        return;
      }
      if (tile.reelId) {
        const order = reelOrder.length ? `&order=${reelOrder.join(',')}` : '';
        go(`/reel/${tile.reelId}?source=explore${order}`);
        return;
      }
      if (tile.postId) go(`/post/${tile.postId}?from=explore`);
    },
    [reelOrder]
  );

  const copyLink = useCallback(async (tile: ExploreTile) => {
    const link = tile.reelId ? generateReelLink(tile.reelId) : generatePostLink(tile.postId ?? '');
    await Clipboard.setStringAsync(link);
    setNotice('Link copied');
  }, []);

  const flash = useCallback((text: string) => {
    setNotice(text);
    setTimeout(() => setNotice(''), 2400);
  }, []);

  const header = (
    <View>
      <Pressable
        onLongPress={() => setPreferencesOpen(true)}
        delayLongPress={450}
        accessibilityLabel="Explore preferences"
        onPress={() => {}}
        style={styles.topBlock}>
        <SearchPill
          onPress={() => go('/explore/search')}
          onLongPress={() => setPreferencesOpen(true)}
        />
      </Pressable>
      <Pressable onLongPress={() => setPreferencesOpen(true)} delayLongPress={450} onPress={() => {}}>
        <CategoryChips
          active={activeCategory}
          categories={categories}
          onSelect={(category) => {
            Haptics.selectionAsync().catch(() => {});
            setCategory(category.id);
            // Typed routes do not declare this screen's query, so the URL is
            // written through one local cast: the chip and the address match.
            (router.setParams as unknown as (params: Record<string, string>) => void)({
              category: category.id,
            });
          }}
        />
      </Pressable>
      <View style={[styles.hairline, { backgroundColor: palette.border }]} />
    </View>
  );

  const empty =
    status === 'loading' ? (
      <ExploreSkeleton />
    ) : (
      <View style={styles.empty}>
        <Text style={[styles.emptyTitle, { color: palette.text }]}>
          No posts found for this category
        </Text>
        <Text style={[styles.emptyText, { color: palette.secondary }]}>
          {activeCategory === 'all'
            ? 'Follow a few accounts or like a post to fill the wall.'
            : 'Try another category, or go back to everything.'}
        </Text>
        <PrimaryButton label="Reset filter" onPress={() => setCategory('all')} />
      </View>
    );

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: palette.background }]} edges={['top']}>
      <ExploreWall
        tiles={visibleTiles}
        header={header}
        empty={empty}
        refreshing={refreshing}
        onRefresh={refresh}
        onEndReached={loadMore}
        loadingMore={loadingMore}
        onPressTile={openTile}
        onLongPressTile={(tile) => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
          setSheetTile(tile);
        }}
      />

      <TileActionsSheet
        tile={sheetTile}
        saved={useSavedFor(sheetTile)}
        onClose={() => setSheetTile(null)}
        onSave={() => {
          if (!sheetTile) return;
          toggleSave(sheetTile);
          flash(sheetTile.reelId || sheetTile.postId ? 'Saved to Saved' : 'Saved');
          setSheetTile(null);
        }}
        onNotInterested={() => {
          if (!sheetTile) return;
          hide(sheetTile);
          setSheetTile(null);
        }}
        onCopyLink={() => {
          if (!sheetTile) return;
          void copyLink(sheetTile);
          setSheetTile(null);
        }}
        onOpen={() => {
          if (!sheetTile) return;
          openTile(sheetTile);
          setSheetTile(null);
        }}
        onReport={() => {
          if (!sheetTile) return;
          const path = sheetTile.reelId
            ? `/report/reel/${sheetTile.reelId}`
            : `/report/post/${sheetTile.postId}`;
          setSheetTile(null);
          go(path);
        }}
        onProfile={() => {
          if (!sheetTile) return;
          const path = `/profile/${sheetTile.username}`;
          setSheetTile(null);
          go(path);
        }}
      />

      <PreferencesSheet visible={preferencesOpen} onClose={() => setPreferencesOpen(false)} />

      {toast ? (
        <ExploreToast text={toast.text} onUndo={toast.undo} onDismiss={clearToast} />
      ) : notice ? (
        <ExploreToast text={notice} onDismiss={() => setNotice('')} />
      ) : null}
    </SafeAreaView>
  );
}

/** The saved flag needs the tile, so the sheet reads it through a wrapper. */
function useSavedFor(tile: ExploreTile | null) {
  return useTileSaved(
    tile ?? {
      id: '',
      kind: 'post',
      username: '',
      avatar: '',
      image: '',
      caption: '',
      tags: [],
      category: 'all',
      likes: 0,
      comments: 0,
      isCarousel: false,
      mediaCount: 1,
      isVideo: false,
      createdAt: '',
      source: 'post',
    }
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  topBlock: { paddingHorizontal: 12, paddingTop: 8, paddingBottom: 4 },
  hairline: { height: StyleSheet.hairlineWidth },
  empty: { alignItems: 'center', paddingHorizontal: 32, paddingTop: 64, gap: 10 },
  emptyTitle: { fontSize: 16, fontWeight: '700', textAlign: 'center' },
  emptyText: { fontSize: 14, textAlign: 'center', lineHeight: 19, marginBottom: 6 },
});
