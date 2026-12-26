/**
 * Three-column portrait grid for the profile, saved and tagged tabs.
 *
 * Layout rules:
 *   - `FlatList numColumns={3}` keeps the Instagram-style three-column layout.
 *   - Photo tiles use `aspectRatio: 1`; Reels tiles use the tall 3:4 frame.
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
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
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
  /** Video URL used to generate a cover frame when a reel has no thumbnail. */
  videoUrl?: MediaSource;
  /** Reels show a play icon and the view count. */
  views?: number;
  /** A carousel shows the stacked-squares mark in the top-right corner. */
  carousel?: boolean;
  /** Only-you posts show a lock icon on the owner's grid. */
  audience?: string;
  privacyLabels?: string[];
  /** Pinned posts sit first and show a pin badge for every viewer. */
  pinned?: boolean;
  pinnedAt?: string | null;
  createdAt?: string;
};

const MAX_WIDTH = 600;
/** Profile Reels tiles use the tall Instagram cover frame (width / height). */
export const REEL_TILE_ASPECT_RATIO = 3 / 4;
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

function mediaUri(source: MediaSource | undefined): string {
  if (typeof source === 'string') return source;
  if (typeof source === 'number') return '';
  if (source && typeof source === 'object' && 'uri' in source) return String(source.uri ?? '');
  return '';
}

function compact(value: number): string {
  if (value >= 1_000_000) {
    const short = (value / 1_000_000).toFixed(1).replace(/\.0$/, '');
    return `${short}M`;
  }
  if (value >= 1_000) {
    const short = (value / 1_000).toFixed(1).replace(/\.0$/, '');
    return `${short}K`;
  }
  return String(value);
}

/**
 * Reel tile cover. It fills the whole 3:4 tile with a centre crop. When the
 * cover is missing or fails to load, it takes a frame from the video once.
 */
function ReelCover({ item, style }: { item: GridItem; style: object }) {
  const theme = useTheme();
  const imageUri = mediaUri(item.image);
  const videoUri = mediaUri(item.videoUrl);
  const [generatedUri, setGeneratedUri] = useState('');
  const [imageFailed, setImageFailed] = useState(false);
  const [generationFailed, setGenerationFailed] = useState(false);

  useEffect(() => {
    setGeneratedUri('');
    setImageFailed(false);
    setGenerationFailed(false);
  }, [imageUri, item.id, videoUri]);

  useEffect(() => {
    if (!videoUri || generationFailed || generatedUri) return;
    if (imageUri && !imageFailed) return;
    let alive = true;
    (async () => {
      try {
        const thumbnails = await import('expo-video-thumbnails');
        const frame = await thumbnails.getThumbnailAsync(videoUri, { time: 500, quality: 0.7 });
        if (!alive) return;
        if (frame?.uri) setGeneratedUri(frame.uri);
        else setGenerationFailed(true);
      } catch {
        if (alive) setGenerationFailed(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, [generatedUri, generationFailed, imageFailed, imageUri, videoUri]);

  const uri = imageUri && !imageFailed ? imageUri : generatedUri;
  if (!uri) return <View style={[style, { backgroundColor: theme.skeleton }]} />;

  return (
    <ExpoImage
      source={{ uri }}
      style={[style, { backgroundColor: theme.skeleton }]}
      contentFit="cover"
      cachePolicy="memory-disk"
      transition={100}
      recyclingKey={`${item.id}-${uri === generatedUri ? 'frame' : 'cover'}`}
      placeholder={GRID_PLACEHOLDER}
      onError={() => {
        if (uri === imageUri) {
          setImageFailed(true);
        } else {
          setGeneratedUri('');
          setGenerationFailed(true);
        }
      }}
    />
  );
}

export function ProfileGrid({
  items,
  emptyText,
  emptyIcon = 'images-outline',
  loading = false,
  onPressPost,
  onPressReel,
  /** Own profile only: long-press opens the Pin to profile / Unpin sheet. */
  onLongPressItem,
  tagged = false,
  reels = false,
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
  onLongPressItem?: (item: GridItem) => void;
  /** Tagged thumbnails are square and always carry the person-tag marker. */
  tagged?: boolean;
  /** Reels tab: 3:4 covers with only a bottom-left play triangle and view count. */
  reels?: boolean;
  emptyDescription?: string;
  /** Optional retry action shown under an error message. */
  emptyActionLabel?: string;
  onEmptyAction?: () => void;
}) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const { gridMaxWidth } = useLayout();
  // Instagram profile grid: always three fixed columns.
  const columns = 3;
  const gap = 2;
  const gridWidth = Math.min(width, gridMaxWidth);
  const tileWidth = Math.floor((gridWidth - gap * (columns - 1)) / columns);
  const tileAspectRatio = reels ? REEL_TILE_ASPECT_RATIO : 1;

  if (items.length === 0) {
    if (loading) {
      return (
        <View
          style={[styles.skeletonGrid, { width: gridWidth, alignSelf: 'center' }]}
          accessibilityLabel="Loading posts">
          {Array.from({ length: 9 }, (_, index) => (
            <View
              key={`grid-skeleton-${index}`}
              style={{ width: tileWidth, aspectRatio: tileAspectRatio, backgroundColor: theme.skeleton }}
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
      ItemSeparatorComponent={reels ? () => <View style={styles.rowGap} /> : undefined}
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
          onLongPress={onLongPressItem ? () => onLongPressItem(item) : undefined}
          delayLongPress={350}
          style={{ width: tileWidth, aspectRatio: tileAspectRatio }}
          accessibilityRole="button"
          accessibilityLabel={item.type === 'reel' ? `Open reel ${item.id}` : `Open post ${item.id}`}>
          {item.sensitive ? (
            <View style={[styles.tile, { backgroundColor: theme.skeleton, alignItems: 'center', justifyContent: 'center' }]}>
              <Ionicons name="eye-off-outline" size={24} color={theme.textMuted} />
            </View>
          ) : item.type === 'reel' ? (
            <ReelCover item={item} style={styles.tile} />
          ) : (
            <ExpoImage
              source={gridImageSource(item.image)}
              style={[styles.tile, { backgroundColor: theme.skeleton }]}
              contentFit="cover"
              cachePolicy="memory-disk"
              transition={100}
              recyclingKey={item.id}
              placeholder={GRID_PLACEHOLDER}
            />
          )}
          {item.pinned ? (
            <View style={styles.pinBadge} accessibilityLabel="Pinned to profile">
              <Ionicons name="pin" size={13} color="#FFFFFF" />
            </View>
          ) : null}
          {item.audience === 'ONLY_ME' ? (
            <View style={[styles.lockBadge, item.pinned ? styles.lockBadgeShifted : null]} accessibilityLabel="Only you can see this post">
              <Ionicons name="lock-closed" size={13} color="#FFFFFF" />
            </View>
          ) : null}
          {tagged ? (
            <View style={styles.taggedBadge}>
              <Ionicons name="person-outline" size={17} color="#171717" />
            </View>
          ) : item.type === 'reel' ? (
            <>
              <LinearGradient
                pointerEvents="none"
                colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.58)']}
                style={styles.reelGradient}
              />
              <View style={styles.reelViews}>
                <Ionicons name="play-outline" size={14} color="#FFFFFF" />
                {typeof item.views === 'number' ? <Text style={styles.badgeText}>{compact(item.views)}</Text> : null}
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
  rowGap: { height: 2 },
  skeletonGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 2 },
  tile: { width: '100%', height: '100%' },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    textShadowColor: 'rgba(0,0,0,0.65)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  reelGradient: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '34%', minHeight: 44 },
  reelViews: { position: 'absolute', left: 7, bottom: 6, flexDirection: 'row', alignItems: 'center', gap: 4 },
  carouselBadge: { position: 'absolute', right: 7, top: 6 },
  pinBadge: { position: 'absolute', left: 7, top: 7, width: 24, height: 24, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' },
  lockBadge: { position: 'absolute', left: 7, top: 7, width: 24, height: 24, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' },
  lockBadgeShifted: { left: 37 },
  empty: { paddingVertical: 44, alignItems: 'center', gap: 8, width: '100%' },
  footer: { paddingVertical: 16, alignItems: 'center', width: '100%' },
  emptyText: { fontSize: 14, textAlign: 'center' },
  emptyDescription: { fontSize: 13, textAlign: 'center', lineHeight: 19, maxWidth: 260 },
  emptyAction: { marginTop: 4, paddingHorizontal: 18, paddingVertical: 9, borderRadius: 10, borderWidth: 1 },
  emptyActionText: { fontSize: 14, fontWeight: '600' },
  taggedBadge: { position: 'absolute', right: 7, top: 7, width: 27, height: 27, borderRadius: 9, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', elevation: 2 },
});
