/**
 * Hashtag page (/explore/tags/:tag, instaclone://explore/tags/travel, and the
 * older /explore/hashtag/:tag).
 *
 * A hashtag is a community, so the page leads with its name, its size and one
 * Follow button. Three tabs then split the same rows three ways: Top by likes,
 * Recent by time, Reels only the videos. Followed tags put their posts in the
 * feed.
 */
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { TileGrid } from '@/components/explore/TileGrid';
import {
  ExploreHeader,
  ExploreToast,
  FollowButton,
  PrimaryButton,
  ShareLinkButton,
  SmallChips,
} from '@/components/explore/ui';
import { useExplorePalette } from '@/lib/exploreTheme';
import {
  formatCount,
  hashtagPostCount,
  postCountLabel,
  relatedTags,
  tilesForTag,
  type ExploreTile,
} from '@/lib/exploreData';
import { tagImage } from '@/lib/searchData';
import { generateHashtagLink } from '@/utils/deepLink';
import { go } from '@/utils/navigation';
import { useExploreStore } from '@/store/exploreStore';

type Tab = 'top' | 'recent' | 'reels';

const TABS: { id: Tab; label: string }[] = [
  { id: 'top', label: 'Top' },
  { id: 'recent', label: 'Recent' },
  { id: 'reels', label: 'Reels' },
];

export default function HashtagScreen() {
  const { tag: raw } = useLocalSearchParams<{ tag?: string }>();
  const tag = (typeof raw === 'string' ? decodeURIComponent(raw) : '').replace(/^#/, '').toLowerCase();
  const palette = useExplorePalette();
  const hydrate = useExploreStore((state) => state.hydrate);
  const pool = useExploreStore((state) => state.pool);
  const followedTags = useExploreStore((state) => state.followedTags);
  const followTag = useExploreStore((state) => state.followTag);
  const [tab, setTab] = useState<Tab>('top');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  const tiles = useMemo(
    () => tilesForTag(pool.filter((tile) => tile.kind !== 'sponsored'), tag || ' '),
    [pool, tag]
  );

  const visible = useMemo(() => {
    const copy = [...tiles];
    if (tab === 'top') return copy.sort((a, b) => b.likes - a.likes);
    if (tab === 'recent') return copy.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    return copy.filter((tile) => tile.kind === 'reel');
  }, [tiles, tab]);

  const total = hashtagPostCount(pool, tag);
  const following = followedTags.includes(tag);
  // The header tile: the best post that carries the tag, or the grey # tile.
  const tile = useMemo(() => tagImage(pool, tag), [pool, tag]);
  const related = useMemo(() => relatedTags(pool, tag), [pool, tag]);

  const copy = async () => {
    await Clipboard.setStringAsync(generateHashtagLink(tag));
    setNotice('Link copied');
  };

  const openTile = (tile: ExploreTile) => {
    if (tile.reelId) go(`/reel/${tile.reelId}?source=explore`);
    else if (tile.postId) go(`/post/${tile.postId}?from=explore`);
  };

  const header = (
    <View>
      <View style={[styles.card, { borderBottomColor: palette.border }]}>
        {tile ? (
          <Image
            source={{ uri: tile }}
            style={[styles.tagTile, { backgroundColor: palette.skeleton }]}
          />
        ) : (
          <View style={[styles.tagTile, styles.tagTileEmpty, { backgroundColor: palette.searchBg }]}>
            <Text style={[styles.tagTileMark, { color: palette.text }]}>#</Text>
          </View>
        )}
        <Text style={[styles.tag, { color: palette.text }]} numberOfLines={1}>
          #{tag}
        </Text>
        <Text style={[styles.count, { color: palette.secondary }]}>
          {postCountLabel(total)}
        </Text>
        <View style={styles.cardActions}>
          <FollowButton
            following={following}
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              followTag(tag);
            }}
          />
          <Pressable
            onPress={() => go(`/explore/search/${encodeURIComponent(tag)}`)}
            style={[styles.secondaryButton, { borderColor: palette.border }]}
            accessibilityRole="button"
            accessibilityLabel={`Search inside ${tag}`}>
            <Text style={[styles.secondaryText, { color: palette.text }]}>Search tag</Text>
          </Pressable>
        </View>
        <Text style={[styles.hint, { color: palette.secondary }]}>
          {following
            ? 'Posts with this tag now appear in your feed.'
            : 'Follow the tag to see its posts in your feed.'}
        </Text>
      </View>

      <View style={[styles.tabs, { borderBottomColor: palette.border }]}>
        {TABS.map((item) => {
          const selected = item.id === tab;
          return (
            <Pressable
              key={item.id}
              onPress={() => setTab(item.id)}
              style={styles.tab}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              accessibilityLabel={item.label}>
              <Text
                style={[
                  styles.tabText,
                  { color: selected ? palette.text : palette.secondary },
                  selected ? styles.tabActive : null,
                ]}>
                {item.label}
              </Text>
              <View style={[styles.tabLine, { backgroundColor: selected ? palette.text : 'transparent' }]} />
            </Pressable>
          );
        })}
      </View>

      {related.length ? (
        <View style={styles.related}>
          <Text style={[styles.relatedTitle, { color: palette.text }]}>Related hashtags</Text>
          <SmallChips
            items={related.map((item) => ({ id: item, label: `#${item}` }))}
            onSelect={(item) => go(`/explore/tags/${encodeURIComponent(item.id)}`)}
          />
        </View>
      ) : null}

      <Text style={[styles.resultCount, { color: palette.secondary }]}>
        {formatCount(visible.length)} {visible.length === 1 ? 'post' : 'posts'} on this screen
      </Text>
    </View>
  );

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: palette.background }]} edges={['top']}>
      <ExploreHeader title={`#${tag}`} right={<ShareLinkButton onPress={copy} />} />
      <TileGrid
        tiles={visible}
        header={header}
        onPressTile={openTile}
        empty={
          <View style={styles.empty}>
            <Text style={[styles.emptyTitle, { color: palette.text }]}>
              {tab === 'reels' ? `No reels with #${tag} yet` : `No posts with #${tag} yet`}
            </Text>
            <Text style={[styles.emptyText, { color: palette.secondary }]}>
              Posts from this device will appear here. Explore more tags to find the big ones.
            </Text>
            <PrimaryButton label="Explore tags" onPress={() => go('/explore')} />
          </View>
        }
      />
      {notice ? <ExploreToast text={notice} onDismiss={() => setNotice('')} /> : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  card: { alignItems: 'center', paddingVertical: 20, paddingHorizontal: 16, borderBottomWidth: StyleSheet.hairlineWidth },
  tagTile: { width: 64, height: 64, borderRadius: 12, marginBottom: 10 },
  tagTileEmpty: { alignItems: 'center', justifyContent: 'center' },
  tagTileMark: { fontSize: 30, fontWeight: '700' },
  tag: { fontSize: 34, fontWeight: '700' },
  count: { fontSize: 14, marginTop: 4 },
  cardActions: { flexDirection: 'row', gap: 8, marginTop: 14 },
  secondaryButton: { borderRadius: 8, borderWidth: 1, paddingHorizontal: 16, minHeight: 32, justifyContent: 'center' },
  secondaryText: { fontSize: 13, fontWeight: '700' },
  hint: { fontSize: 12, marginTop: 12, textAlign: 'center' },
  tabs: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  tab: { flex: 1, alignItems: 'center', paddingTop: 10 },
  tabText: { fontSize: 14, fontWeight: '600', paddingBottom: 8 },
  tabActive: { fontWeight: '700' },
  tabLine: { height: 1.5, width: '100%' },
  related: { paddingTop: 10 },
  relatedTitle: { fontSize: 14, fontWeight: '700', paddingHorizontal: 12, paddingBottom: 8 },
  resultCount: { fontSize: 12, paddingHorizontal: 12, paddingVertical: 10 },
  empty: { alignItems: 'center', paddingHorizontal: 32, paddingTop: 48, gap: 10 },
  emptyTitle: { fontSize: 16, fontWeight: '700', textAlign: 'center' },
  emptyText: { fontSize: 14, textAlign: 'center', lineHeight: 19, marginBottom: 4 },
});
