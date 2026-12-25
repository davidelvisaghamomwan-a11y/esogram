/**
 * MediaGrid — the thumb grid under the preview.
 *
 * One component for the three pickers:
 *   Story / Reel -> 4 columns, small thumbs, 1px gap.
 *   Post         -> 3 columns, bigger thumbs.
 *
 * A photo tile is the photo. A video tile is its still frame, a play icon and
 * the duration; a clip over the mode's limit stays visible but is marked
 * "Too long", and a tap asks the parent to open the trim action.
 *
 * The selected order (1..10) is drawn as a blue circle. Multi-select on: taps
 * add or remove. Multi-select off: a tap replaces the previous choice.
 */
import { Ionicons } from '@expo/vector-icons';
import { memo } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { AssetThumb } from '@/components/media-picker/AssetThumb';
import { formatDuration, withinLimit, type PickerAsset } from '@/lib/mediaPickerData';
import { storyDuration } from '@/lib/media/storyCut';
import { PICKER_LAYOUT, type PickerTokens } from '@/lib/mediaPickerTheme';

type Props = {
  assets: PickerAsset[];
  tileRatio?: number;
  cameraAction?: () => void;
  columns: number;
  /** Width of the screen; the grid is full-bleed, like Instagram. */
  width: number;
  selectedIds: string[];
  tokens: PickerTokens;
  maxSeconds: number;
  storyMode?: boolean;
  emptyLabel: string;
  onSelect: (asset: PickerAsset, index: number) => void;
  onLongPress?: (asset: PickerAsset) => void;
  onTooLong: (asset: PickerAsset) => void;
  onEmptyAction?: () => void;
  emptyActionLabel?: string;
  showUnselectedOrder?: boolean;
  trimOnTooLong?: boolean;
  /** Called near the bottom, so the caller can fetch the next page. */
  onEndReached?: () => void;
  /** True while the next page of the library loads. */
  loadingMore?: boolean;
  /** Shown under the last row (e.g. "Total: 45s / 90s"). */
  footer?: React.ReactNode;
  header?: React.ReactNode;
};

function MediaGrid({
  assets,
  tileRatio = 1,
  cameraAction,
  columns,
  width,
  selectedIds,
  tokens,
  maxSeconds,
  storyMode = false,
  emptyLabel,
  onSelect,
  onLongPress,
  onTooLong,
  onEmptyAction,
  emptyActionLabel = 'Open Camera',
  showUnselectedOrder = true,
  trimOnTooLong = true,
  onEndReached,
  loadingMore,
  footer,
  header,
}: Props) {
  const gap = PICKER_LAYOUT.gridGap;
  const tile = Math.floor((width - gap * (columns - 1)) / columns);

  return (
    <FlatList
      data={cameraAction ? [{ id: 'story-camera-tile' } as PickerAsset, ...assets] : assets}
      // numColumns cannot change on the fly without a new key.
      key={`grid-${columns}`}
      keyExtractor={(item) => item.id}
      numColumns={columns}
      style={styles.list}
      showsVerticalScrollIndicator={false}
      contentContainerStyle={styles.content}
      ListHeaderComponent={header ? <>{header}</> : null}
      ListFooterComponent={
        footer || loadingMore ? (
          <>
            {footer}
            {loadingMore ? (
              <View style={styles.more}>
                <ActivityIndicator color={tokens.muted} />
              </View>
            ) : null}
          </>
        ) : null
      }
      onEndReached={onEndReached}
      onEndReachedThreshold={0.6}
      ListEmptyComponent={
        <View style={styles.empty}>
          <Ionicons name="images-outline" size={40} color={tokens.muted} />
          <Text style={[styles.emptyText, { color: tokens.muted }]}>{emptyLabel}</Text>
          {onEmptyAction ? (
            <Pressable onPress={onEmptyAction} style={styles.emptyButton} accessibilityRole="button">
              <Text style={styles.emptyButtonText}>{emptyActionLabel}</Text>
            </Pressable>
          ) : null}
        </View>
      }
      renderItem={({ item, index }) => {
        if (cameraAction && item.id === 'story-camera-tile') return (
          <Pressable onPress={cameraAction} accessibilityRole="button" accessibilityLabel="Camera"
            style={{ width: tile, height: tile / tileRatio, padding: gap / 2 }}>
            <View style={[styles.tile, { backgroundColor: tokens.surface, alignItems: 'center', justifyContent: 'center' }]}>
              <Ionicons name="camera-outline" size={28} color={tokens.text} />
              <Text style={{ position: 'absolute', left: 12, bottom: 12, color: tokens.text, fontWeight: '700' }}>Camera</Text>
            </View>
          </Pressable>
        );
        const order = selectedIds.indexOf(item.id);
        const tooLong = !storyMode && !withinLimit(item, maxSeconds);
        return (
          <Pressable
            onPress={() => (tooLong ? onTooLong(item) : onSelect(item, index))}
            onLongPress={onLongPress ? () => onLongPress(item) : undefined}
            style={{ width: tile, height: tile / tileRatio, padding: gap / 2 }}
            accessibilityRole="button"
            accessibilityLabel={`${item.type === 'video' ? 'Video' : 'Photo'}${
              order >= 0 ? `, selected ${order + 1}` : ''
            }${tooLong ? (trimOnTooLong ? ', too long, tap to trim' : ', too long') : ''}`}>
            <View style={[styles.tile, { backgroundColor: tokens.surface }]}>
              <AssetThumb asset={item} />

              {/* Video: duration bottom-left + play icon in the middle. */}
              {item.type === 'video' ? (
                <>
                  <View style={styles.playBadge} pointerEvents="none">
                    <Ionicons name="play" size={14} color="#FFFFFF" />
                  </View>
                  <Text style={styles.duration} numberOfLines={1}>
                    {tooLong ? 'Too long' : formatDuration(storyMode ? storyDuration(item.type, item.duration) : item.duration)}
                  </Text>
                </>
              ) : storyMode ? <Text style={styles.duration}>15s</Text> : null}

              {/* Selected: blue border + numbered circle; else a hollow circle. */}
              {order >= 0 ? (
                <>
                  <View style={styles.selectedBorder} pointerEvents="none" />
                  <View style={styles.orderBadge}>
                    <Text style={styles.orderText}>{order + 1}</Text>
                  </View>
                  {/* Like Instagram, an unselected thumb shows a faint circle. */}
                </>
              ) : showUnselectedOrder ? (
                <View style={styles.hollowCheck} pointerEvents="none">
                  <Ionicons name="ellipse-outline" size={PICKER_LAYOUT.check} color="rgba(255,255,255,0.85)" />
                </View>
              ) : null}
            </View>
          </Pressable>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  list: { flex: 1 },
  content: { paddingBottom: 8 },
  tile: { flex: 1, overflow: 'hidden', minHeight: 1 },
  playBadge: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    marginTop: -12,
    marginLeft: -12,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  duration: {
    position: 'absolute',
    left: 4,
    bottom: 4,
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowRadius: 3,
  },
  selectedBorder: {
    ...StyleSheet.absoluteFillObject,
    borderWidth: 2,
    borderColor: '#0095F6',
  },
  orderBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: PICKER_LAYOUT.check,
    height: PICKER_LAYOUT.check,
    borderRadius: PICKER_LAYOUT.check / 2,
    backgroundColor: '#0095F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  orderText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  hollowCheck: { position: 'absolute', top: 2, right: 2 },
  more: { paddingVertical: 16, alignItems: 'center' },
  empty: { paddingVertical: 36, alignItems: 'center', gap: 10 },
  emptyText: { fontSize: 13 },
  emptyButton: {
    minHeight: 44,
    borderRadius: 22,
    paddingHorizontal: 18,
    justifyContent: 'center',
    backgroundColor: '#0095F6',
  },
  emptyButtonText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
});

export { MediaGrid };
export default memo(MediaGrid);
