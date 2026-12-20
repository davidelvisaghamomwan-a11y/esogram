/** 4-column gallery grid with blue order badges and video thumbnails. */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as VideoThumbnails from 'expo-video-thumbnails';
import { useCallback, useEffect, useState, type ReactElement } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { SmartPressable as TouchableOpacity } from '@/components/SmartPressable';
import { colors, radius } from '../theme';
import type { MediaAsset } from '../types/create';
import { formatDuration } from '../utils/format';

const COLUMNS = 4;
const GAP = 2;

export function galleryRowHeight(width: number): number {
  return Math.floor((width - GAP * (COLUMNS - 1)) / COLUMNS) + GAP;
}

const thumbCache = new Map<string, string>();
const pendingThumbs = new Map<string, Promise<string | null>>();

function loadVideoThumb(uri: string): Promise<string | null> {
  const cached = thumbCache.get(uri);
  if (cached) return Promise.resolve(cached);
  const pending = pendingThumbs.get(uri);
  if (pending) return pending;
  const request = VideoThumbnails.getThumbnailAsync(uri, { time: 0, quality: 0.5 })
    .then((result) => {
      thumbCache.set(uri, result.uri);
      return result.uri;
    })
    .catch(() => null)
    .finally(() => {
      pendingThumbs.delete(uri);
    });
  pendingThumbs.set(uri, request);
  return request;
}

function VideoThumb({ asset }: { asset: MediaAsset }) {
  const [thumb, setThumb] = useState<string | null>(
    () => asset.thumbnail ?? thumbCache.get(asset.uri) ?? null
  );

  useEffect(() => {
    if (thumb) return;
    let alive = true;
    void loadVideoThumb(asset.uri).then((uri) => {
      if (alive && uri) setThumb(uri);
    });
    return () => {
      alive = false;
    };
  }, [asset.uri, thumb]);

  if (!thumb) {
    return (
      <View style={styles.videoFallback}>
        <Ionicons name="videocam" size={18} color={colors.secondary} />
      </View>
    );
  }
  return (
    <Image
      source={{ uri: thumb }}
      style={StyleSheet.absoluteFill}
      contentFit="cover"
      cachePolicy="memory-disk"
      recyclingKey={asset.id}
    />
  );
}

type Props = {
  assets: MediaAsset[];
  selectedIds: string[];
  activeId: string | null;
  refreshing: boolean;
  onRefresh: () => void;
  onLoadMore: () => void;
  loadingMore: boolean;
  moreError: boolean;
  onRetryMore: () => void;
  onPress: (asset: MediaAsset) => void;
  onLongPress: (asset: MediaAsset) => void;
  empty?: ReactElement | null;
};

export function GalleryGrid({
  assets,
  selectedIds,
  activeId,
  refreshing,
  onRefresh,
  onLoadMore,
  loadingMore,
  moreError,
  onRetryMore,
  onPress,
  onLongPress,
  empty = null,
}: Props) {
  const { width } = useWindowDimensions();
  const rowHeight = galleryRowHeight(width);
  const cell = rowHeight - GAP;

  const getItemLayout = useCallback(
    (_data: ArrayLike<MediaAsset> | null | undefined, index: number) => ({
      // FlatList groups columns into rows before calling getItemLayout.
      length: rowHeight,
      offset: rowHeight * index,
      index,
    }),
    [rowHeight]
  );

  const renderItem = useCallback(
    ({ item }: { item: MediaAsset }) => {
      const order = selectedIds.indexOf(item.id);
      const selected = order >= 0;
      return (
        <TouchableOpacity
          onPress={() => onPress(item)}
          onLongPress={() => onLongPress(item)}
          delayLongPress={300}
          style={[styles.tile, { width: cell, height: cell }]}
          accessibilityRole="button"
          accessibilityState={{ selected }}
          accessibilityLabel={`${item.type === 'video' ? 'Video' : 'Photo'}${selected ? `, selected number ${order + 1}` : ''}`}>
          {item.type === 'photo' ? (
            <Image
              source={{ uri: item.uri }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              cachePolicy="memory-disk"
              recyclingKey={item.id}
            />
          ) : (
            <VideoThumb asset={item} />
          )}

          {activeId === item.id && selected ? <View style={styles.activeRing} /> : null}

          {selected ? (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{order + 1}</Text>
            </View>
          ) : (
            <View style={styles.emptyCircle} />
          )}

          {item.type === 'video' ? (
            <>
              <View style={styles.videoPill}>
                <Ionicons name="play" size={9} color={colors.text} />
                <Text style={styles.videoPillText}>{formatDuration(item.duration)}</Text>
              </View>
              {item.trim ? (
                <View style={styles.trimmedPill}>
                  <Ionicons name="cut" size={10} color={colors.text} />
                </View>
              ) : null}
            </>
          ) : null}
        </TouchableOpacity>
      );
    },
    [activeId, cell, onLongPress, onPress, selectedIds]
  );

  return (
    <FlatList
      data={assets}
      key={`gallery-${COLUMNS}`}
      keyExtractor={(item) => item.id}
      renderItem={renderItem}
      numColumns={COLUMNS}
      getItemLayout={getItemLayout}
      columnWrapperStyle={styles.row}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      removeClippedSubviews
      initialNumToRender={24}
      maxToRenderPerBatch={24}
      windowSize={7}
      ListEmptyComponent={empty}
      onEndReached={onLoadMore}
      onEndReachedThreshold={0.5}
      ListFooterComponent={loadingMore ? (
        <ActivityIndicator style={styles.footer} color={colors.text} />
      ) : moreError ? (
        <TouchableOpacity style={styles.footer} onPress={onRetryMore} accessibilityRole="button" accessibilityLabel="Retry loading more media">
          <Text style={styles.footerText}>Could not load more photos and videos. Try again</Text>
        </TouchableOpacity>
      ) : null}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor={colors.text}
          colors={[colors.background]}
          progressBackgroundColor={colors.card}
        />
      }
    />
  );
}

const styles = StyleSheet.create({
  footer: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 10,
  },
  footerText: {
    color: colors.text,
    textAlign: 'center',
  },
  content: {
    paddingBottom: 120,
  },
  row: {
    gap: GAP,
    marginBottom: GAP,
  },
  tile: {
    borderRadius: radius.sm,
    overflow: 'hidden',
    backgroundColor: colors.card,
  },
  videoFallback: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.card,
  },
  activeRing: {
    ...StyleSheet.absoluteFillObject,
    borderWidth: 2,
    borderColor: colors.text,
    borderRadius: radius.sm,
  },
  badge: {
    position: 'absolute',
    top: 5,
    right: 5,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '800',
  },
  emptyCircle: {
    position: 'absolute',
    top: 5,
    right: 5,
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.75)',
    backgroundColor: 'rgba(0,0,0,0.18)',
  },
  videoPill: {
    position: 'absolute',
    bottom: 4,
    right: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(0,0,0,0.62)',
    borderRadius: 6,
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  videoPillText: {
    color: colors.text,
    fontSize: 10,
    fontWeight: '700',
  },
  trimmedPill: {
    position: 'absolute',
    bottom: 4,
    left: 4,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
