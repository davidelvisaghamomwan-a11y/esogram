/**
 * ReelPicker — the black "New reel" gallery (Reel flow only).
 *
 *   ┌──────────────────────────────────┐
 *   │ [X]       New post      Select □ │
 *   ├──────────────────────────────────┤
 *   │ Recents ⌄                    (i) │
 *   ├──────────────────────────────────┤
 *   │ [camera] [photo ] [photo ]       │  3-column grid
 *   │ [photo ] [photo ] [photo ]       │
 *   └──────────────────────────────────┘
 *
 * A tap on a photo opens the Edit page with that photo. The Select box turns
 * on the numbered multi-pick, and Next then carries every picked photo on.
 * Story and Reel keep their own picker; this layout is Post only.
 */
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useMemo } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AssetThumb } from '@/components/media-picker/AssetThumb';
import type { PickerAsset } from '@/lib/mediaPickerData';
import { useLayout } from '@/lib/layout';

const DARK = {
  background: '#000000',
  text: '#FFFFFF',
  muted: '#8E8E8E',
  border: '#262626',
  surface: '#1C1C1C',
  blue: '#0095F6',
};

type Item = { key: string; asset?: PickerAsset };

/** 15 -> 0:15, 115 -> 1:55. The badge under a video tile. */
function clock(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export function ReelPicker({
  limitedAccess,
  assets,
  previewPhoto,
  selected,
  multiSelect,
  album,
  error,
  loading,
  loadingMore,
  onClose,
  onSettings,
  onAlbum,
  onSelect,
  onCamera,
  onFiles,
  onToggleSelect,
  onNext,
  onDismissError,
  onEndReached,
  reelVideo,
  onOpenReel,
  onDismissReel,
}: {
  limitedAccess?: React.ReactNode;
  assets: PickerAsset[];
  previewPhoto?: PickerAsset;
  selected: PickerAsset[];
  multiSelect: boolean;
  album: string;
  error: string | null;
  /** True while the first page of the library loads. */
  loading?: boolean;
  loadingMore: boolean;
  onClose: () => void;
  onSettings: () => void;
  onAlbum: () => void;
  onSelect: (asset: PickerAsset) => void;
  onCamera: () => void;
  onFiles: () => void;
  onToggleSelect: () => void;
  onNext: () => void;
  onDismissError: () => void;
  onEndReached: () => void;
  /** A video picked with photos: it belongs in Reels, not in this post. */
  reelVideo?: { duration: number } | null;
  onOpenReel?: () => void;
  onDismissReel?: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { mediaWidth } = useLayout();
  const isReel = true;
  const size = Math.floor((mediaWidth - 16 - 8) / 3);
  const cellHeight = isReel ? Math.round(size * 1.25) : size;
  const pickedIds = useMemo(() => selected.map((item) => item.id), [selected]);
  const data = useMemo<Item[]>(
    () => [{ key: '__camera__' }, ...assets.map((asset) => ({ key: asset.id, asset }))],
    [assets]
  );

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={[styles.column, { width: mediaWidth }]}>
        {/* X · New post · gear, or Next while several photos are picked. */}
        <View style={styles.header}>
          <Pressable onPress={onClose} style={styles.headerSide} accessibilityRole="button" accessibilityLabel="Close">
            <Ionicons name="close" size={28} color={DARK.text} />
          </Pressable>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {isReel ? 'New reel' : 'New post'}
          </Text>
          {multiSelect && selected.length ? (
            <Pressable
              onPress={onNext}
              style={[styles.headerSide, styles.headerRight]}
              accessibilityRole="button"
              accessibilityLabel={`Next, ${selected.length} selected`}>
              <Text style={styles.next}>Next</Text>
            </Pressable>
          ) : (
            <Pressable
              onPress={onToggleSelect}
              style={[styles.headerSide, styles.headerRight, styles.selectHeader]}
              accessibilityRole="switch"
              accessibilityState={{ checked: multiSelect }}
              accessibilityLabel="Select several photos and videos">
              <Text style={styles.selectText}>Select</Text>
              <Ionicons
                name={multiSelect ? 'checkbox' : 'square-outline'}
                size={22}
                color={multiSelect ? DARK.blue : DARK.text}
              />
            </Pressable>
          )}
        </View>

        {/* Recents and the Select box. */}
        <View style={styles.albumRow}>
          <Pressable
            onPress={onAlbum}
            style={styles.albumButton}
            accessibilityRole="button"
            accessibilityLabel={`Album: ${album}. Change album`}>
            <Text style={styles.albumText} numberOfLines={1}>
              {album}
            </Text>
            <Ionicons name="chevron-down" size={16} color={DARK.text} />
          </Pressable>
          <Pressable
            onPress={onSettings}
            style={styles.infoButton}
            accessibilityRole="button"
            accessibilityLabel="Post settings">
            <Ionicons name="information-circle-outline" size={24} color={DARK.muted} />
          </Pressable>
        </View>

        {limitedAccess}
        {error ? (
          <Pressable style={styles.errorBar} onPress={onDismissError} accessibilityRole="button" accessibilityLabel="Dismiss message">
            <Text style={styles.errorText} numberOfLines={2}>
              {error}
            </Text>
          </Pressable>
        ) : null}

        {/* A video picked with the photos: say where it goes and open it here. */}
        {reelVideo ? (
          <View style={styles.reelBanner}>
            <Ionicons name="videocam" size={18} color={DARK.text} />
            <Text style={styles.reelBannerText} numberOfLines={2}>
              Photos with a video become a slideshow. A video alone opens Reels.
            </Text>
            <Pressable
              onPress={onOpenReel}
              style={styles.reelBannerButton}
              accessibilityRole="button"
              accessibilityLabel="Open the video in Reels">
              <Text style={styles.reelBannerButtonText}>Open Reels</Text>
            </Pressable>
            <Pressable
              onPress={onDismissReel}
              style={styles.reelBannerClose}
              accessibilityRole="button"
              accessibilityLabel="Dismiss the video note">
              <Ionicons name="close" size={18} color={DARK.muted} />
            </Pressable>
          </View>
        ) : null}

        <FlatList
          data={data}
          keyExtractor={(item) => item.key}
          numColumns={3}
          ListHeaderComponent={previewPhoto ? (
            <Image
              source={{ uri: previewPhoto.uri }}
              style={{ width: '100%', aspectRatio: 4 / 3 }}
              contentFit="cover"
              accessibilityLabel="Gallery photo preview"
            />
          ) : null}
          columnWrapperStyle={styles.gridRow}
          contentContainerStyle={{ paddingHorizontal: 8, paddingBottom: insets.bottom + 24 }}
          showsVerticalScrollIndicator={false}
          onEndReached={onEndReached}
          onEndReachedThreshold={0.6}
          renderItem={({ item }) => {
            if (!item.asset) {
              return (
                <Pressable
                  onPress={onCamera}
                  style={[styles.cell, styles.cameraCell, { width: size, height: cellHeight }]}
                  accessibilityRole="button"
                  accessibilityLabel="Open camera">
                  <Ionicons name="camera-outline" size={40} color={DARK.text} />
                  <Text style={styles.cameraLabel}>Camera</Text>
                </Pressable>
              );
            }
            const asset = item.asset;
            const order = pickedIds.indexOf(asset.id);
            return (
              <Pressable
                onPress={() => onSelect(asset)}
                style={[styles.cell, { width: size, height: cellHeight }]}
                accessibilityRole="button"
                accessibilityState={{ selected: order >= 0 }}
                accessibilityLabel={`${asset.type === 'video' ? 'Video' : 'Photo'}, ${asset.width} by ${asset.height}${
                  order >= 0 ? `, selected number ${order + 1}` : ''
                }`}>
                <AssetThumb asset={asset} />
                {asset.type === 'video' ? (
                  <View style={styles.durationBadge}>
                    <Ionicons name="play" size={10} color="#FFFFFF" />
                    <Text style={styles.durationText}>{clock(asset.duration)}</Text>
                  </View>
                ) : null}
                {order >= 0 ? (
                  <View style={styles.orderBadge}>
                    <Text style={styles.orderText}>{order + 1}</Text>
                  </View>
                ) : null}
              </Pressable>
            );
          }}
          ListFooterComponent={
            loading ? (
              <ActivityIndicator color={DARK.text} style={{ paddingVertical: 24 }} />
            ) : loadingMore ? (
              <ActivityIndicator color={DARK.text} style={{ paddingVertical: 16 }} />
            ) : !assets.length && !error ? (
              // The camera tile keeps the list non-empty, so the empty message lives here.
              <View style={styles.empty}>
                <Text style={styles.emptyText}>No photos or videos found.</Text>
                <Text style={styles.emptyHint}>
                  If your gallery has items, allow photo access in Settings or choose files instead.
                </Text>
                <Pressable onPress={onFiles} style={styles.filesButton} accessibilityRole="button" accessibilityLabel="Choose photos or videos">
                  <Text style={styles.filesText}>Choose photos or videos</Text>
                </Pressable>
              </View>
            ) : null
          }
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: DARK.background, alignItems: 'center' },
  column: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingHorizontal: 6 },
  headerSide: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  headerRight: { alignItems: 'flex-end' },
  headerTitle: { flex: 1, textAlign: 'center', color: DARK.text, fontSize: 20, fontWeight: '700' },
  next: { color: DARK.blue, fontSize: 16, fontWeight: '700' },
  albumRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 52,
    marginHorizontal: 8,
    marginBottom: 6,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: DARK.surface,
  },
  albumButton: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1, minHeight: 44 },
  albumText: { color: DARK.text, fontSize: 20, fontWeight: '700' },
  infoButton: { width: 40, height: 44, alignItems: 'flex-end', justifyContent: 'center' },
  selectText: { color: DARK.text, fontSize: 15 },
  errorBar: { marginHorizontal: 8, marginBottom: 6, padding: 10, borderRadius: 10, backgroundColor: 'rgba(255,48,64,0.9)' },
  reelBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 8,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.25)',
    backgroundColor: DARK.surface,
  },
  reelBannerText: { flex: 1, color: DARK.text, fontSize: 12, lineHeight: 17 },
  reelBannerButton: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 10, backgroundColor: DARK.blue },
  reelBannerButtonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  reelBannerClose: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  errorText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
  gridRow: { gap: 4, marginBottom: 4 },
  cell: { borderRadius: 8, overflow: 'hidden', backgroundColor: DARK.surface },
  cameraCell: { alignItems: 'center', justifyContent: 'center', gap: 8 },
  cameraLabel: { color: DARK.text, fontSize: 14, fontWeight: '600' },
  selectHeader: { width: 84, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 6 },
  durationBadge: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  durationText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  image: { width: '100%', height: '100%' },
  emptyHint: { color: DARK.muted, fontSize: 12, lineHeight: 17, textAlign: 'center', paddingHorizontal: 24 },
  videoBadge: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  orderBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: DARK.blue,
    borderWidth: 1,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  orderText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  empty: { alignItems: 'center', gap: 12, paddingVertical: 40 },
  emptyText: { color: DARK.muted, fontSize: 13 },
  filesButton: { minHeight: 44, paddingHorizontal: 18, borderRadius: 12, backgroundColor: DARK.blue, alignItems: 'center', justifyContent: 'center' },
  filesText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
});
