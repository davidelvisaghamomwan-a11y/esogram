/**
 * Gallery Picker - November 2026.
 *
 * Top bar: [X] [New Reel + album dropdown] [Next]
 * Preview: 9:16 with the Safe Zone overlay toggle
 * Grid: 4 rounded columns, search bar, blue order badges (up to 10)
 * Trim on Import: a video opens a trim popup before it is added, and only the
 * picked source range goes to the Editor.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as MediaLibrary from 'expo-media-library';
import { ResizeMode, Video } from 'expo-av';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AlbumDropdown, type GalleryAlbum } from '../components/AlbumDropdown';
import { GalleryGrid } from '../components/GalleryGrid';
import { Slider } from '../components/Slider';
import type { RootStackScreenProps } from '../navigation/types';
import { SAFE_ZONE, colors, radius, TOUCH } from '../theme';
import type { CreateMode, MediaAsset } from '../types/create';
import { clamp, formatDuration } from '../utils/format';

const MAX_SELECT = 10;
const MIN_IMPORT_SECONDS = 1;

function titleForMode(mode: CreateMode): string {
  if (mode === 'post') return 'New Post';
  if (mode === 'story') return 'New Story';
  return 'New Reel';
}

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
                isMuted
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
                <Ionicons name="cut" size={15} color={colors.text} />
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
  const mode: CreateMode = route.params?.mode ?? 'reel';
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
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
  const [query, setQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [multiSelect, setMultiSelect] = useState(false);
  const [safeZone, setSafeZone] = useState(true);
  const [previewPlaying, setPreviewPlaying] = useState(true);
  const [trimAsset, setTrimAsset] = useState<MediaAsset | null>(null);
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(0);

  const stageHeight = Math.min(winH * 0.36, 320);
  const frameWidth = Math.min(winW * 0.56, (stageHeight * 9) / 16);
  const frameHeight = (frameWidth * 16) / 9;
  const activeAlbum = albums.find((album) => album.id === albumId) ?? albums[0];

  const assetMap = useMemo(() => {
    const map = new Map<string, MediaAsset>();
    for (const asset of allAssets) map.set(asset.id, asset);
    return map;
  }, [allAssets]);

  const visibleAssets = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return allAssets;
    return allAssets.filter((asset) => (asset.filename ?? '').toLowerCase().includes(needle));
  }, [allAssets, query]);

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
      <Pressable
        style={styles.titleWrap}
        onPress={() => setDropdownOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`Album ${activeAlbum?.title ?? 'Recents'}. Change album`}>
        <Text style={styles.title}>{titleForMode(mode)}</Text>
        <View style={styles.albumRow}>
          <Text style={styles.albumName} numberOfLines={1}>
            {activeAlbum?.title ?? 'Recents'}
          </Text>
          <Ionicons name="chevron-down" size={14} color={colors.text} />
        </View>
      </Pressable>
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
            Esogram needs your photos and videos to build your Reel.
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

      {/* 9:16 preview with safe zone */}
      <View style={[styles.stage, { height: frameHeight + 8 }]}>
        <View style={[styles.frame, { width: frameWidth, height: frameHeight }]}>
          {activeAsset ? (
            activeAsset.type === 'video' ? (
              <>
                <Video
                  source={{ uri: activeAsset.uri }}
                  style={StyleSheet.absoluteFill}
                  resizeMode={ResizeMode.CONTAIN}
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
                contentFit="contain"
                cachePolicy="memory-disk"
              />
            )
          ) : (
            <View style={styles.previewEmpty}>
              <Ionicons name="images-outline" size={34} color={colors.secondary} />
              <Text style={styles.previewEmptyText}>Select a photo or video</Text>
            </View>
          )}

          {safeZone && activeAsset ? (
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <View style={styles.zoneTop} />
              <View style={styles.zoneBottom} />
              <View style={styles.zoneLeft} />
              <View style={styles.zoneRight} />
            </View>
          ) : null}
        </View>
      </View>

      {/* Safe zone toggle + multi select */}
      <View style={styles.controlsRow}>
        <View style={styles.safeZoneToggle}>
          <Text style={styles.safeZoneLabel}>Show Safe Zone</Text>
          <Switch
            value={safeZone}
            onValueChange={setSafeZone}
            trackColor={{ false: colors.border, true: colors.primary }}
            thumbColor={colors.text}
            style={styles.switch}
          />
        </View>
        <Text style={styles.countText}>
          {selectedIds.length}/{MAX_SELECT}
        </Text>
        <TouchableOpacity
          style={[styles.multiBtn, multiSelect ? styles.multiBtnActive : null]}
          onPress={toggleMultiSelect}
          accessibilityRole="button"
          accessibilityState={{ selected: multiSelect }}
          accessibilityLabel="Select multiple">
          <Ionicons name="copy-outline" size={16} color={multiSelect ? colors.text : colors.secondary} />
          <Text style={[styles.multiBtnText, multiSelect ? styles.multiBtnTextActive : null]}>
            Select
          </Text>
        </TouchableOpacity>
      </View>

      {/* Search bar */}
      <View style={styles.searchBar}>
        <Ionicons name="search" size={16} color={colors.secondary} />
        <TextInput
          style={styles.searchInput}
          value={query}
          onChangeText={setQuery}
          placeholder="Search photos"
          placeholderTextColor={colors.secondary}
          returnKeyType="search"
          autoCorrect={false}
          autoCapitalize="none"
        />
        {query.length > 0 ? (
          <TouchableOpacity onPress={() => setQuery('')} accessibilityLabel="Clear search">
            <Ionicons name="close-circle" size={18} color={colors.secondary} />
          </TouchableOpacity>
        ) : null}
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
            assets={visibleAssets}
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
  albumRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    marginTop: 1,
  },
  albumName: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '600',
    maxWidth: 140,
  },
  nextBtn: {
    minWidth: 64,
    height: 36,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nextBtnDisabled: {
    backgroundColor: colors.border,
  },
  nextText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '800',
  },
  stage: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0A0A0A',
  },
  frame: {
    backgroundColor: colors.background,
    borderRadius: radius.sm,
    overflow: 'hidden',
  },
  previewEmpty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  previewEmptyText: {
    color: colors.secondary,
    fontSize: 13,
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
  zoneTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: `${SAFE_ZONE.top * 100}%`,
    backgroundColor: 'rgba(0,0,0,0.4)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.85)',
    borderStyle: 'dashed',
  },
  zoneBottom: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: `${SAFE_ZONE.bottom * 100}%`,
    backgroundColor: 'rgba(0,0,0,0.4)',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.85)',
  },
  zoneLeft: {
    position: 'absolute',
    top: `${SAFE_ZONE.top * 100}%`,
    bottom: `${SAFE_ZONE.bottom * 100}%`,
    left: 0,
    width: `${SAFE_ZONE.side * 100}%`,
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  zoneRight: {
    position: 'absolute',
    top: `${SAFE_ZONE.top * 100}%`,
    bottom: `${SAFE_ZONE.bottom * 100}%`,
    right: 0,
    width: `${SAFE_ZONE.side * 100}%`,
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingTop: 4,
    gap: 10,
  },
  safeZoneToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  safeZoneLabel: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '600',
  },
  switch: {
    transform: [{ scaleX: 0.75 }, { scaleY: 0.75 }],
  },
  countText: {
    color: colors.secondary,
    fontSize: 12,
    fontWeight: '700',
  },
  multiBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    height: 32,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
  },
  multiBtnActive: {
    backgroundColor: colors.primary,
  },
  multiBtnText: {
    color: colors.secondary,
    fontSize: 12,
    fontWeight: '700',
  },
  multiBtnTextActive: {
    color: colors.text,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.card,
    borderRadius: radius.md,
    marginHorizontal: 12,
    marginTop: 8,
    marginBottom: 8,
    paddingHorizontal: 12,
    height: 42,
  },
  searchInput: {
    flex: 1,
    color: colors.text,
    fontSize: 14,
    paddingVertical: 0,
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
    justifyContent: 'flex-end',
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
    gap: 8,
    minHeight: TOUCH,
    paddingHorizontal: 20,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
  },
  trimImportText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '800',
  },
});
