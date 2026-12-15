/**
 * Gallery Picker - November 2026.
 *
 * Top bar: [X] [New post] [Next]
 * Preview: large selected photo or video, with a crop/expand button bottom-left
 * Toolbar: Recents album dropdown, multi-select toggle, camera button
 * Grid: 4 rounded columns with blue order badges (up to 10)
 * Bottom bar: POST / STORY / REEL / LIVE mode selector
 * Trim on Import: a video opens a trim popup before it is added, and only the
 * picked source range goes to the Editor.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as MediaLibrary from 'expo-media-library';
import { Audio, ResizeMode, Video } from 'expo-av';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AlbumDropdown, type GalleryAlbum } from '../components/AlbumDropdown';
import { GalleryGrid } from '../components/GalleryGrid';
import { Slider } from '../components/Slider';
import type { RootStackScreenProps } from '../navigation/types';
import { colors, radius, TOUCH } from '../theme';
import type { CreateMode, MediaAsset } from '../types/create';
import { clamp, formatDuration } from '../utils/format';

const MAX_SELECT = 10;
const MIN_IMPORT_SECONDS = 1;

function titleForMode(mode: CreateMode): string {
  if (mode === 'post') return 'New post';
  if (mode === 'story') return 'New story';
  return 'New reel';
}

const MODE_BAR: { mode: CreateMode; label: string }[] = [
  { mode: 'post', label: 'POST' },
  { mode: 'story', label: 'STORY' },
  { mode: 'reel', label: 'REEL' },
  { mode: 'live', label: 'LIVE' },
];

function toAsset(asset: MediaLibrary.Asset): MediaAsset {
  return {
    id: asset.id,
    uri: asset.uri,
    type: asset.mediaType === 'video' ? 'video' : 'photo',
    width: asset.width,
    height: asset.height,
    duration: asset.mediaType === 'video' ? asset.duration : 0,
    filename: asset.filename,
    creationTime: asset.creationTime,
    albumId: asset.albumId ?? null,
  };
}

/* -------------------------------------------------------------------------- */
/* Trim on Import popup                                                       */
/* -------------------------------------------------------------------------- */

type TrimModalProps = {
  asset: MediaAsset | null;
  start: number;
  end: number;
  onChangeStart: (value: number) => void;
  onChangeEnd: (value: number) => void;
  onCancel: () => void;
  onImport: () => void;
};

function TrimImportModal({
  asset,
  start,
  end,
  onChangeStart,
  onChangeEnd,
  onCancel,
  onImport,
}: TrimModalProps) {
  return (
    <Modal visible={asset !== null} transparent animationType="slide" statusBarTranslucent onRequestClose={onCancel}>
      <View style={styles.trimRoot}>
        <Pressable style={styles.trimBackdrop} onPress={onCancel} />
        {asset ? (
          <View style={styles.trimPanel}>
            <View style={styles.trimHeader}>
              <View style={styles.trimHeaderText}>
                <Text style={styles.trimTitle}>Trim on Import</Text>
                <Text style={styles.trimSubtitle}>Only the part you pick enters the timeline.</Text>
              </View>
              <TouchableOpacity style={styles.trimClose} onPress={onCancel} accessibilityLabel="Close trim popup">
                <Ionicons name="close" size={22} color={colors.text} />
              </TouchableOpacity>
            </View>

            <View style={styles.trimPreview}>
              <Video
                source={{ uri: asset.uri }}
                style={StyleSheet.absoluteFill}
                resizeMode={ResizeMode.CONTAIN}
                shouldPlay
                isLooping
                volume={1}
                useNativeControls={false}
              />
            </View>

            <View style={styles.trimTimes}>
              <Text style={styles.trimTimeText}>Start {formatDuration(start)}</Text>
              <Text style={styles.trimTimeLength}>Length {formatDuration(end - start)}</Text>
              <Text style={styles.trimTimeText}>End {formatDuration(end)}</Text>
            </View>

            <Text style={styles.sliderLabel}>Start</Text>
            <Slider
              value={start}
              min={0}
              max={Math.max(0, end - MIN_IMPORT_SECONDS)}
              onChange={(value) => onChangeStart(clamp(value, 0, end - MIN_IMPORT_SECONDS))}
            />
            <Text style={styles.sliderLabel}>End</Text>
            <Slider
              value={end}
              min={Math.min(asset.duration, start + MIN_IMPORT_SECONDS)}
              max={asset.duration}
              onChange={(value) =>
                onChangeEnd(clamp(value, start + MIN_IMPORT_SECONDS, asset.duration))
              }
            />

            <View style={styles.trimActions}>
              <TouchableOpacity style={styles.trimCancel} onPress={onCancel}>
                <Text style={styles.trimCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.trimImport} onPress={onImport}>
                <Text style={styles.trimImportText}>Import clip</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

/* -------------------------------------------------------------------------- */
/* Gallery Picker                                                             */
/* -------------------------------------------------------------------------- */

export default function GalleryPicker({ navigation, route }: RootStackScreenProps<'GalleryPicker'>) {
  const insets = useSafeAreaInsets();
  const { height: winH } = useWindowDimensions();
  const [mode, setMode] = useState<CreateMode>(route.params?.mode ?? 'reel');
  const [permission, requestPermission] = MediaLibrary.usePermissions({
    granularPermissions: ['photo', 'video'],
  });

  const [albums, setAlbums] = useState<GalleryAlbum[]>([
    { id: 'recents', title: 'Recents', count: 0, cover: null },
  ]);
  const [albumId, setAlbumId] = useState('recents');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [allAssets, setAllAssets] = useState<MediaAsset[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [multiSelect, setMultiSelect] = useState(false);
  const [previewCrop, setPreviewCrop] = useState(true);
  const [previewPlaying, setPreviewPlaying] = useState(true);
  const [trimAsset, setTrimAsset] = useState<MediaAsset | null>(null);
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(0);

  const previewHeight = Math.min(winH * 0.46, 430);
  const activeAlbum = albums.find((album) => album.id === albumId) ?? albums[0];

  const assetMap = useMemo(() => {
    const map = new Map<string, MediaAsset>();
    for (const asset of allAssets) map.set(asset.id, asset);
    return map;
  }, [allAssets]);

  const activeAsset = activeId ? assetMap.get(activeId) ?? null : null;

  /* ------------------------------- Library -------------------------------- */

  const loadAlbums = useCallback(async (cover: string | null, recentsCount: number | null) => {
    try {
      const list = await MediaLibrary.getAlbumsAsync({ includeSmartAlbums: true });
      const rows: GalleryAlbum[] = [
        {
          id: 'recents',
          title: 'Recents',
          count: recentsCount ?? 0,
          cover,
        },
      ];
      const wanted: { name: string; pattern: RegExp }[] = [
        { name: 'Camera', pattern: /^camera$/i },
        { name: 'Screenshots', pattern: /^screenshots?$/i },
        { name: 'Downloads', pattern: /^downloads?$/i },
      ];
      const used = new Set<string>();
      for (const item of wanted) {
        let album: MediaLibrary.Album | undefined = list.find((entry) => item.pattern.test(entry.title));
        if (!album) {
          try {
            album = await MediaLibrary.getAlbumAsync(item.name);
          } catch {
            album = undefined;
          }
        }
        if (album && !used.has(album.id) && item.pattern.test(album.title)) {
          used.add(album.id);
          rows.push({
            id: album.id,
            title: item.name,
            count: album.assetCount ?? 0,
            cover: null,
          });
        }
      }
      setAlbums(rows);
    } catch {
      // Recents stays available when the album list cannot be read.
    }
  }, []);

  const loadAssets = useCallback(
    async (targetAlbumId: string) => {
      setLoading(true);
      setError(null);
      try {
        const page = await MediaLibrary.getAssetsAsync({
          first: 100,
          mediaType: ['photo', 'video'],
          sortBy: 'creationTime',
          ...(targetAlbumId !== 'recents' ? { album: targetAlbumId } : {}),
        });
        const mapped = page.assets.map(toAsset);
        setAllAssets(mapped);
        void loadAlbums(
          mapped[0]?.uri ?? null,
          targetAlbumId === 'recents' ? mapped.length : null
        );
      } catch {
        setError('Could not read your photos. Try again.');
      } finally {
        setLoading(false);
      }
    },
    [loadAlbums]
  );

  useEffect(() => {
    if (!permission?.granted) return;
    void loadAlbums(null, null);
  }, [permission?.granted, loadAlbums]);

  useEffect(() => {
    if (!permission?.granted) return;
    setSelectedIds([]);
    setActiveId(null);
    setMultiSelect(false);
    void loadAssets(albumId);
  }, [permission?.granted, albumId, loadAssets]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadAssets(albumId);
    setRefreshing(false);
  }, [albumId, loadAssets]);

  /* ------------------------------ Selection ------------------------------- */

  const openTrim = (asset: MediaAsset) => {
    void Audio.setAudioModeAsync({ playsInSilentModeIOS: true, allowsRecordingIOS: false }).catch(
      () => undefined
    );
    setTrimAsset(asset);
    setTrimStart(asset.trim?.start ?? 0);
    setTrimEnd(asset.trim?.end ?? asset.duration);
  };

  const addAsset = (asset: MediaAsset) => {
    const already = selectedIds.includes(asset.id);
    if (!already && selectedIds.length >= MAX_SELECT) {
      Alert.alert('Maximum 10 items', 'Remove one item before you add another.');
      return;
    }
    setAllAssets((previous) => {
      if (previous.some((item) => item.id === asset.id)) {
        return previous.map((item) => (item.id === asset.id ? asset : item));
      }
      return [...previous, asset];
    });
    if (multiSelect) {
      setSelectedIds((previous) =>
        previous.includes(asset.id) ? previous : [...previous, asset.id]
      );
    } else {
      setSelectedIds([asset.id]);
    }
    setActiveId(asset.id);
    setPreviewPlaying(true);
  };

  const handlePress = (asset: MediaAsset) => {
    if (selectedIds.includes(asset.id)) {
      if (!multiSelect) return;
      const next = selectedIds.filter((id) => id !== asset.id);
      setSelectedIds(next);
      if (activeId === asset.id) setActiveId(next.length > 0 ? next[next.length - 1] : null);
      return;
    }
    if (asset.type === 'video') {
      openTrim(asset);
      return;
    }
    addAsset(asset);
  };

  const handleLongPress = (asset: MediaAsset) => {
    setMultiSelect(true);
    if (!selectedIds.includes(asset.id)) {
      if (asset.type === 'video') {
        openTrim(asset);
      } else if (selectedIds.length < MAX_SELECT) {
        setAllAssets((previous) => previous.map((item) => (item.id === asset.id ? asset : item)));
        setSelectedIds((previous) => [...previous, asset.id]);
        setActiveId(asset.id);
      }
    } else {
      setActiveId(asset.id);
    }
  };

  const confirmTrimImport = () => {
    if (!trimAsset) return;
    const start = clamp(trimStart, 0, Math.max(0, trimAsset.duration - MIN_IMPORT_SECONDS));
    const end = clamp(trimEnd, start + MIN_IMPORT_SECONDS, trimAsset.duration);
    const trimmed: MediaAsset = { ...trimAsset, trim: { start, end } };
    if (!selectedIds.includes(trimmed.id) && selectedIds.length >= MAX_SELECT) {
      Alert.alert('Maximum 10 items', 'Remove one item before you add another.');
      return;
    }
    addAsset(trimmed);
    setTrimAsset(null);
  };

  const toggleMultiSelect = () => {
    setMultiSelect((previous) => {
      const next = !previous;
      if (!next && selectedIds.length > 1) {
        const keep = activeId ?? selectedIds[0];
        setSelectedIds([keep]);
      }
      return next;
    });
  };

  const goNext = () => {
    const assets = selectedIds
      .map((id) => assetMap.get(id))
      .filter((asset): asset is MediaAsset => Boolean(asset));
    if (assets.length === 0) return;
    const hasVideo = assets.some((asset) => asset.type === 'video');
    navigation.navigate('Editor', { assets, type: hasVideo ? 'reel' : 'post' });
  };

  const close = () => {
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.navigate('Main');
  };

  const askForPermission = async () => {
    if (permission && !permission.canAskAgain) {
      await Linking.openSettings();
      return;
    }
    await requestPermission();
  };

  /* ------------------------------- Render --------------------------------- */

  const header = (
    <View style={[styles.topBar, { paddingTop: insets.top + 4 }]}>
      <TouchableOpacity
        style={styles.closeBtn}
        onPress={close}
        accessibilityRole="button"
        accessibilityLabel="Close gallery">
        <Ionicons name="close" size={26} color={colors.text} />
      </TouchableOpacity>
      <View style={styles.titleWrap}>
        <Text style={styles.title}>{titleForMode(mode)}</Text>
      </View>
      <TouchableOpacity
        style={[styles.nextBtn, selectedIds.length === 0 ? styles.nextBtnDisabled : null]}
        onPress={goNext}
        disabled={selectedIds.length === 0}
        accessibilityRole="button"
        accessibilityLabel="Next">
        <Text style={styles.nextText}>Next</Text>
      </TouchableOpacity>
    </View>
  );

  if (!permission) {
    return (
      <SafeAreaView style={styles.root} edges={['top']}>
        {header}
        <View style={styles.center}>
          <ActivityIndicator color={colors.text} />
        </View>
      </SafeAreaView>
    );
  }

  if (!permission.granted) {
    return (
      <SafeAreaView style={styles.root} edges={['top']}>
        {header}
        <View style={styles.center}>
          <Ionicons name="images-outline" size={52} color={colors.text} />
          <Text style={styles.permTitle}>Allow access to photos</Text>
          <Text style={styles.permText}>
            Esogram needs your photos and videos to continue.
          </Text>
          <TouchableOpacity style={styles.permBtn} onPress={() => void askForPermission()}>
            <Text style={styles.permBtnText}>Allow access to photos</Text>
          </TouchableOpacity>
          {!permission.canAskAgain ? (
            <TouchableOpacity onPress={() => void Linking.openSettings()} style={styles.settingsLink}>
              <Text style={styles.settingsLinkText}>Open Settings</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      {header}

      {/* Large preview of the selected photo or video */}
      <View style={[styles.stage, { height: previewHeight }]}>
        {activeAsset ? (
          activeAsset.type === 'video' ? (
            <>
              <Video
                source={{ uri: activeAsset.uri }}
                style={StyleSheet.absoluteFill}
                resizeMode={previewCrop ? ResizeMode.COVER : ResizeMode.CONTAIN}
                shouldPlay={previewPlaying}
                isLooping
                isMuted
                useNativeControls={false}
              />
              <TouchableOpacity
                style={styles.previewPlay}
                onPress={() => setPreviewPlaying((value) => !value)}
                accessibilityRole="button"
                accessibilityLabel={previewPlaying ? 'Pause preview' : 'Play preview'}>
                <Ionicons name={previewPlaying ? 'pause' : 'play'} size={22} color={colors.text} />
              </TouchableOpacity>
              <View style={styles.durationBadge}>
                <Text style={styles.durationText}>{formatDuration(activeAsset.duration)}</Text>
              </View>
            </>
          ) : (
            <Image
              source={{ uri: activeAsset.uri }}
              style={StyleSheet.absoluteFill}
              contentFit={previewCrop ? 'cover' : 'contain'}
              cachePolicy="memory-disk"
            />
          )
        ) : null}

        {activeAsset ? (
          <TouchableOpacity
            style={styles.cropBtn}
            onPress={() => setPreviewCrop((value) => !value)}
            accessibilityRole="button"
            accessibilityLabel={previewCrop ? 'Show the whole photo' : 'Fill the preview'}>
            <Ionicons name="scan-outline" size={19} color={colors.text} />
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Recents album, multi-select and camera */}
      <View style={styles.toolbar}>
        <Pressable
          style={styles.albumBtn}
          onPress={() => setDropdownOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={`Album ${activeAlbum?.title ?? 'Recents'}. Change album`}>
          <Text style={styles.albumBtnText} numberOfLines={1}>
            {activeAlbum?.title ?? 'Recents'}
          </Text>
          <Ionicons name="chevron-down" size={16} color={colors.text} />
        </Pressable>
        <View style={styles.toolbarRight}>
          <TouchableOpacity
            style={[styles.iconBtn, multiSelect ? styles.iconBtnActive : null]}
            onPress={toggleMultiSelect}
            accessibilityRole="button"
            accessibilityState={{ selected: multiSelect }}
            accessibilityLabel="Select multiple">
            <Ionicons name="copy-outline" size={19} color={colors.text} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.iconBtn}
            onPress={() => navigation.navigate('Camera', { mode })}
            accessibilityRole="button"
            accessibilityLabel="Open camera">
            <Ionicons name="camera-outline" size={22} color={colors.text} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Grid */}
      <View style={styles.gridWrap}>
        {loading && allAssets.length === 0 ? (
          <View style={styles.center}>
            <ActivityIndicator color={colors.text} />
            <Text style={styles.loadingText}>Loading gallery…</Text>
          </View>
        ) : (
          <GalleryGrid
            assets={allAssets}
            selectedIds={selectedIds}
            activeId={activeId}
            refreshing={refreshing}
            onRefresh={() => void onRefresh()}
            onPress={handlePress}
            onLongPress={handleLongPress}
            empty={
              <View style={styles.empty}>
                <Ionicons name={error ? 'cloud-offline-outline' : 'images-outline'} size={34} color={colors.secondary} />
                <Text style={styles.emptyText}>{error ?? 'No photos or videos found.'}</Text>
              </View>
            }
          />
        )}
      </View>

      {/* Mode selector */}
      <View style={[styles.modeBar, { paddingBottom: Math.max(insets.bottom, 8) }]}>
        {MODE_BAR.map((item) => {
          const active = mode === item.mode;
          return (
            <TouchableOpacity
              key={item.mode}
              style={styles.modeItem}
              onPress={() => {
                if (item.mode === 'live') {
                  navigation.navigate('Camera', { mode: 'live' });
                  return;
                }
                setMode(item.mode);
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={item.label}>
              <Text style={[styles.modeText, active ? styles.modeTextActive : null]}>{item.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <AlbumDropdown
        visible={dropdownOpen}
        albums={albums}
        selectedAlbumId={albumId}
        topOffset={insets.top + 64}
        onClose={() => setDropdownOpen(false)}
        onSelect={(id) => {
          setDropdownOpen(false);
          setAlbumId(id);
        }}
      />

      <TrimImportModal
        asset={trimAsset}
        start={trimStart}
        end={trimEnd}
        onChangeStart={(value) => setTrimStart(clamp(value, 0, Math.max(0, trimEnd - MIN_IMPORT_SECONDS)))}
        onChangeEnd={(value) =>
          setTrimEnd(clamp(value, trimStart + MIN_IMPORT_SECONDS, trimAsset ? trimAsset.duration : value))
        }
        onCancel={() => setTrimAsset(null)}
        onImport={confirmTrimImport}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingBottom: 4,
  },
  closeBtn: {
    width: TOUCH,
    height: TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
  },
  title: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '800',
  },
  nextBtn: {
    minWidth: 64,
    height: 40,
    paddingHorizontal: 12,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  nextBtnDisabled: {
    opacity: 0.45,
  },
  nextText: {
    color: colors.primary,
    fontSize: 16,
    fontWeight: '700',
  },
  stage: {
    width: '100%',
    backgroundColor: colors.background,
    overflow: 'hidden',
  },
  cropBtn: {
    position: 'absolute',
    left: 14,
    bottom: 14,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 10,
  },
  albumBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    flexShrink: 1,
  },
  albumBtnText: {
    color: colors.text,
    fontSize: 20,
    fontWeight: '800',
    maxWidth: 180,
  },
  toolbarRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtnActive: {
    backgroundColor: colors.primary,
  },
  previewPlay: {
    position: 'absolute',
    alignSelf: 'center',
    top: '44%',
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  durationBadge: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    backgroundColor: 'rgba(0,0,0,0.68)',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  durationText: {
    color: colors.text,
    fontSize: 11,
    fontWeight: '700',
  },
  gridWrap: {
    flex: 1,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 12,
  },
  loadingText: {
    color: colors.secondary,
    fontSize: 13,
  },
  permTitle: {
    color: colors.text,
    fontSize: 20,
    fontWeight: '800',
    textAlign: 'center',
  },
  permText: {
    color: colors.secondary,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  permBtn: {
    marginTop: 8,
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingHorizontal: 22,
    minHeight: TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  permBtnText: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '800',
  },
  settingsLink: {
    padding: 10,
  },
  settingsLinkText: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: '700',
  },
  empty: {
    alignItems: 'center',
    paddingVertical: 40,
    gap: 8,
  },
  emptyText: {
    color: colors.secondary,
    fontSize: 13,
  },
  modeBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingTop: 10,
    backgroundColor: colors.background,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  modeItem: {
    flex: 1,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeText: {
    color: colors.secondary,
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 1,
  },
  modeTextActive: {
    color: colors.text,
  },
  /* Trim popup */
  trimRoot: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  trimBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.scrim,
  },
  trimPanel: {
    backgroundColor: colors.card,
    borderTopLeftRadius: radius.md,
    borderTopRightRadius: radius.md,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 28,
  },
  trimHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  trimHeaderText: {
    flex: 1,
  },
  trimTitle: {
    color: colors.text,
    fontSize: 17,
    fontWeight: '800',
  },
  trimSubtitle: {
    color: colors.secondary,
    fontSize: 12,
    marginTop: 2,
  },
  trimClose: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trimPreview: {
    height: 150,
    borderRadius: radius.sm,
    overflow: 'hidden',
    backgroundColor: colors.background,
    marginBottom: 10,
  },
  trimTimes: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  trimTimeText: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '700',
  },
  trimTimeLength: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '800',
  },
  sliderLabel: {
    color: colors.secondary,
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginTop: 4,
  },
  trimActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 12,
  },
  trimCancel: {
    minHeight: TOUCH,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
  },
  trimCancelText: {
    color: colors.secondary,
    fontSize: 14,
    fontWeight: '700',
  },
  trimImport: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: TOUCH,
    minWidth: 156,
    paddingHorizontal: 22,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    flexShrink: 0,
  },
  trimImportText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '800',
  },
});
