/**
 * Three-column square grid for the profile, saved and tagged tabs.
 *
 * Layout rules:
 *   - `FlatList numColumns={3}` keeps the Instagram-style three-column layout.
 *   - Each tile uses `aspectRatio: 4 / 5`, the portrait frame of the feed.
 *   - The list is at most 600 wide and centred, so a tablet does not stretch
 *     the three photo columns across a huge row.
 *   - `useWindowDimensions()` reads the live width; a rotation or an unfolded
 *     device re-renders with new tiles.
 *
 * The profile screen keeps its own ScrollView so the tabs can stay stuck to the
 * top. This list therefore has `scrollEnabled={false}`: it draws all rows and
 * the outer ScrollView does the scrolling, so there is no second scroll area.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image as ExpoImage, type ImageSource } from 'expo-image';
import type { MediaSource } from '@/lib/feed';
import {
  ActivityIndicator,
  FlatList,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { SmartPressable as TouchableOpacity } from '@/components/SmartPressable';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';

export type GridItem = {
  key: string;
  id: string;
  type: 'post' | 'reel';
  image: MediaSource;
  sensitive?: boolean;
  video?: boolean;
  /** Reels show a play icon and the view count. */
  views?: number;
  username?: string;
  createdAt?: string;
  /** A carousel shows the stacked-squares mark in the top-right corner. */
  carousel?: boolean;
  /** Video length in milliseconds; the slim grid returns it beside type. */
  duration?: number | null;
};

const MAX_WIDTH = 600;
/** Neutral blurred placeholder painted under a loading thumbnail. */
const GRID_PLACEHOLDER = { blurhash: 'L1R{_R%M00t700t700t7~q00t700', width: 4, height: 4 };

/** Grid tiles always show the 320 px thumbnail/poster, cached on disk. */
function gridImageSource(source: MediaSource): ImageSource | number {
  if (typeof source === 'number') return source;
  if (typeof source === 'string') return { uri: source };
  if (source && typeof source === 'object' && 'uri' in source) {
    return { uri: source.uri, ...(source.headers ? { headers: source.headers } : {}) };
  }
  return { uri: '' };
}

function compact(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 10_000) return `${Math.round(value / 1000)}K`;
  if (value >= 1_000) return `${(value / 1000).toFixed(1)}K`;
  return String(value);
}

function formatDuration(duration?: number | null): string {
  if (typeof duration !== 'number' || !Number.isFinite(duration) || duration <= 0) return '';
  const totalSeconds = Math.max(1, Math.round(duration / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

function timeAgo(value?: string): string {
  if (!value) return '';
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return '';
  const minutes = Math.max(0, Math.floor((Date.now() - timestamp) / 60_000));
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  return `${Math.floor(days / 7)}w`;
}

export function ProfileGrid({
  items,
  emptyText,
  emptyIcon = 'images-outline',
  loading = false,
  onPressPost,
  onPressReel,
  tagged = false,
  emptyDescription,
  emptyActionLabel,
  onEmptyAction,
}: {
  items: GridItem[];
  emptyText: string;
  /** Icon under the empty text: the grid, a Reels camera or a tag. */
  emptyIcon?: keyof typeof Ionicons.glyphMap;
  /** True while the next 15-tile page is on its way. */
  loading?: boolean;
  onPressPost: (postId: string) => void;
  onPressReel?: (reelId: string) => void;
  /** Tagged thumbnails are square and always carry the person-tag marker. */
  tagged?: boolean;
  emptyDescription?: string;
  /** Optional retry action shown under an error message. */
  emptyActionLabel?: string;
  onEmptyAction?: () => void;
}) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const { gridMaxWidth } = useLayout();
  // Instagram profile grid: always three fixed square columns.
  const columns = 3;
  const gap = 2;
  const gridWidth = Math.min(width, gridMaxWidth);
  const tileWidth = Math.floor((gridWidth - gap * (columns - 1)) / columns);

  if (items.length === 0) {
    if (loading) {
      return (
        <View
          style={[styles.skeletonGrid, { width: gridWidth, alignSelf: 'center' }]}
          accessibilityLabel="Loading posts">
          {Array.from({ length: 9 }, (_, index) => (
            <View
              key={`grid-skeleton-${index}`}
              style={{ width: tileWidth, aspectRatio: 1, backgroundColor: theme.skeleton }}
            />
          ))}
        </View>
      );
    }
    return (
      <View style={[styles.empty, { maxWidth: MAX_WIDTH, alignSelf: 'center' }]}>
        <Ionicons name={tagged ? 'pricetag-outline' : emptyIcon} size={tagged ? 58 : 38} color={theme.textMuted} />
        <Text style={[styles.emptyText, { color: theme.text, fontWeight: tagged ? '700' : '500', fontSize: tagged ? 16 : 14 }]}>{emptyText}</Text>
        {emptyDescription ? <Text style={[styles.emptyDescription, { color: theme.textMuted }]}>{emptyDescription}</Text> : null}
        {onEmptyAction ? (
          <TouchableOpacity
            onPress={onEmptyAction}
            accessibilityRole="button"
            style={[styles.emptyAction, { borderColor: theme.border }]}>
            <Text style={[styles.emptyActionText, { color: theme.text }]}>{emptyActionLabel ?? 'Try again'}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    );
  }

  return (
    <FlatList
      data={items}
      keyExtractor={(item) => item.key}
      // A new column count remounts the rows, so the measure stays correct.
      key={`grid-${columns}`}
      numColumns={3}
      scrollEnabled={false}
      // The outer ScrollView owns the scroll. Pages arrive 12 at a time, so
      // only the loaded tiles are mounted and the next page is prefetched.
      initialNumToRender={items.length}
      maxToRenderPerBatch={12}
      updateCellsBatchingPeriod={16}
      removeClippedSubviews={false}
      style={{ width: gridWidth, alignSelf: 'center' }}
      contentContainerStyle={styles.grid}
      columnWrapperStyle={styles.row}
      ListFooterComponent={
        loading ? (
          <View style={styles.footer}>
            <ActivityIndicator color={theme.textMuted} />
          </View>
        ) : null
      }
      renderItem={({ item }) => (
        <TouchableOpacity
          onPress={() => (item.type === 'reel' ? onPressReel?.(item.id) : onPressPost(item.id))}
          style={{ width: tileWidth, aspectRatio: 1 }}
          accessibilityRole="button"
          accessibilityLabel={item.type === 'reel' ? `Open reel ${item.id}` : `Open post ${item.id}`}>
          {item.sensitive ? <View style={[styles.tile, { backgroundColor: theme.skeleton, alignItems: 'center', justifyContent: 'center' }]}><Ionicons name="eye-off-outline" size={24} color={theme.textMuted} /></View> : <ExpoImage source={gridImageSource(item.image)} style={[styles.tile, { backgroundColor: theme.skeleton }]} contentFit="cover" cachePolicy="memory-disk" transition={100} recyclingKey={item.id} placeholder={GRID_PLACEHOLDER} />}
          {tagged ? (
            <View style={styles.taggedBadge}>
              <Ionicons name="person-outline" size={17} color="#171717" />
            </View>
          ) : item.type === 'reel' ? (
            <>
              <View style={styles.reelPlayCircle}>
                <Ionicons name="play" size={19} color="#FFFFFF" />
              </View>
              {formatDuration(item.duration) ? (
                <View style={styles.carouselBadge}>
                  <Text style={styles.durationBadge}>{formatDuration(item.duration)}</Text>
                </View>
              ) : null}
              <View style={styles.reelMeta}>
                <View style={styles.reelViews}>
                  <Ionicons name="play" size={12} color="#FFFFFF" />
                  {typeof item.views === 'number' ? <Text style={styles.badgeText}>{compact(item.views)}</Text> : null}
                </View>
                <Text style={styles.reelAuthor} numberOfLines={1}>
                  {item.username ? '@' + item.username : ''}{timeAgo(item.createdAt) ? ' · ' + timeAgo(item.createdAt) : ''}
                </Text>
              </View>
            </>
          ) : item.carousel ? (
            <View style={styles.carouselBadge}>
              <Ionicons name="copy-outline" size={14} color="#FFFFFF" />
            </View>
          ) : null}
        </TouchableOpacity>
      )}
    />
  );
}

const styles = StyleSheet.create({
  // No outer padding: the grid starts flush, with a 2 px gap between tiles.
  grid: { paddingVertical: 0 },
  row: { justifyContent: 'flex-start', gap: 2 },
  skeletonGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 2 },
  durationBadge: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  tile: { width: '100%', height: '100%' },
  badge: {
    position: 'absolute',
    left: 7,
    bottom: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  badgeText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  reelPlayCircle: { position: 'absolute', top: '50%', left: '50%', width: 43, height: 43, marginLeft: -21.5, marginTop: -21.5, borderRadius: 22, borderWidth: 2, borderColor: '#FFFFFF', backgroundColor: 'rgba(0,0,0,0.18)', alignItems: 'center', justifyContent: 'center', paddingLeft: 2 },
  reelMeta: { position: 'absolute', left: 7, right: 5, bottom: 7, gap: 3, paddingTop: 24, paddingBottom: 2 },
  reelViews: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  reelAuthor: { color: '#FFFFFF', fontSize: 11, fontWeight: '500' },
  carouselBadge: { position: 'absolute', right: 7, top: 6 },
  empty: { paddingVertical: 44, alignItems: 'center', gap: 8, width: '100%' },
  footer: { paddingVertical: 16, alignItems: 'center', width: '100%' },
  emptyText: { fontSize: 14, textAlign: 'center' },
  emptyDescription: { fontSize: 13, textAlign: 'center', lineHeight: 19, maxWidth: 260 },
  emptyAction: { marginTop: 4, paddingHorizontal: 18, paddingVertical: 9, borderRadius: 10, borderWidth: 1 },
  emptyActionText: { fontSize: 14, fontWeight: '600' },
  taggedBadge: { position: 'absolute', right: 7, top: 7, width: 27, height: 27, borderRadius: 9, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', elevation: 2 },
});
