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
import { useIsFocused } from '@react-navigation/native';
import { Image } from 'expo-image';
import * as MediaLibrary from 'expo-media-library';
import * as ImagePicker from 'expo-image-picker';
import { Audio, ResizeMode, Video } from 'expo-av';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AlbumDropdown, type GalleryAlbum } from '../components/AlbumDropdown';
import { GalleryGrid, galleryRowHeight } from '../components/GalleryGrid';
import { Slider } from '../components/Slider';
import { emptyGalleryPageState, GalleryPager } from '../lib/galleryPager';
import type { RootStackScreenProps } from '../navigation/types';
import { colors, radius, TOUCH } from '../theme';
import type { CreateMode, MediaAsset } from '../types/create';
import { clamp, formatDuration } from '../utils/format';

const MAX_SELECT = 10;
const MIN_IMPORT_SECONDS = 1;

// On web, expo-av maps shouldPlay to the HTML autoplay attribute, which does
// not pause or resume a video that has already started.
function syncWebVideo(video: Video | null, shouldPlay: boolean) {
  if (Platform.OS === 'web' && video) {
    void video.setStatusAsync({ shouldPlay }).catch(() => {});
  }
}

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
  shouldPlay: boolean;
  start: number;
  end: number;
  onChangeStart: (value: number) => void;
  onChangeEnd: (value: number) => void;
  onCancel: () => void;
  onImport: () => void;
};

function TrimImportModal({
  asset,
  shouldPlay,
  start,
  end,
  onChangeStart,
  onChangeEnd,
  onCancel,
  onImport,
}: TrimModalProps) {
  const videoRef = useRef<Video>(null);
  useEffect(() => {
    syncWebVideo(videoRef.current, shouldPlay);
  }, [asset?.uri, shouldPlay]);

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
                ref={videoRef}
                source={{ uri: asset.uri }}
                style={StyleSheet.absoluteFill}
                resizeMode={ResizeMode.CONTAIN}
                shouldPlay={shouldPlay}
                onLoad={() => syncWebVideo(videoRef.current, shouldPlay)}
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

export default function GalleryPicker({ navigation, route, onOpenStory }: RootStackScreenProps<'GalleryPicker'> & {
  onOpenStory?: (asset: MediaAsset) => void;
}) {
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const isWeb = Platform.OS === 'web';
  const { height: winH, width: winW } = useWindowDimensions();
  const [mode, setMode] = useState<CreateMode>(route.params?.mode ?? 'reel');
  const modeScroll = useRef<ScrollView>(null);
  const modeItemWidth = Math.max(110, winW * 0.3);
  const [gridHeight, setGridHeight] = useState(0);
  // Keep the selector at the bottom of the second row on taller phones.
  const secondRowBottom = 2 * galleryRowHeight(winW);
  const modeBarTop = Math.max(0, Math.min(secondRowBottom - TOUCH, gridHeight - TOUCH - Math.max(insets.bottom, 8)));
  const [permission, requestPermission, getPermission] = MediaLibrary.usePermissions({
    granularPermissions: ['photo', 'video'],
  });

  const [albums, setAlbums] = useState<GalleryAlbum[]>([
    { id: 'recents', title: 'Recents', count: 0, cover: null },
  ]);
  const [albumId, setAlbumId] = useState('recents');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const selectedAssets = useRef(new Map<string, MediaAsset>());
  const [library, setLibrary] = useState(() => emptyGalleryPageState<MediaAsset>());
  const [pager] = useState(() => new GalleryPager<MediaAsset>(async (targetAlbumId, cursor) => {
    const page = await MediaLibrary.getAssetsAsync({
      first: 100,
      mediaType: ['photo', 'video'],
      sortBy: [[MediaLibrary.SortBy.creationTime, false]],
      ...(cursor ? { after: cursor } : {}),
      ...(targetAlbumId !== 'recents' ? { album: targetAlbumId } : {}),
    });
    return { ...page, assets: page.assets.map((asset) => selectedAssets.current.get(asset.id) ?? toAsset(asset)), endCursor: page.endCursor || null };
  }, setLibrary));
  const allAssets = library.assets;
  const [refreshing, setRefreshing] = useState(false);
  const albumRequest = useRef(0);
  const returningFromSettings = useRef(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [multiSelect, setMultiSelect] = useState(false);
  const [previewCrop, setPreviewCrop] = useState(true);
  const [previewPlaying, setPreviewPlaying] = useState(true);
  const previewRef = useRef<Video>(null);
  const [appActive, setAppActive] = useState(() => AppState.currentState !== 'background' && AppState.currentState !== 'inactive');
  const [trimAsset, setTrimAsset] = useState<MediaAsset | null>(null);
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(0);
  const [browserError, setBrowserError] = useState('');

  const previewHeight = Math.min(winH * 0.46, 430);
  const activeAlbum = albums.find((album) => album.id === albumId) ?? albums[0];

  const assetMap = useMemo(() => {
    const map = new Map<string, MediaAsset>();
    for (const asset of allAssets) map.set(asset.id, asset);
    return map;
  }, [allAssets]);

  const activeAsset = activeId ? selectedAssets.current.get(activeId) ?? assetMap.get(activeId) ?? null : null;

  // The first gallery photo is a preview. Reel import still requires a clip.
  const previewAsset = activeAsset ?? allAssets.find((asset) => asset.type === 'photo' && asset.uri);
  const shouldPlayPreview = previewPlaying && focused && appActive && !trimAsset;

  useEffect(() => {
    syncWebVideo(previewRef.current, shouldPlayPreview);
  }, [previewAsset?.uri, shouldPlayPreview]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => setAppActive(state === 'active'));
    return () => subscription.remove();
  }, []);

  /* ------------------------------- Library -------------------------------- */

  const loadAlbums = useCallback(async (cover: string | null, recentsCount: number | null, request: number) => {
    try {
      const list = await MediaLibrary.getAlbumsAsync({ includeSmartAlbums: true });
      if (request !== albumRequest.current) return;
      const used = new Set<string>();
      const rows = list.filter((album) => {
        if (album.id === 'recents' || used.has(album.id)) return false;
        used.add(album.id);
        return true;
      }).map((album) => ({ id: album.id, title: album.title, count: album.assetCount ?? 0, cover: null }));
      setAlbums((previous) => [{
        id: 'recents', title: 'Recents',
        count: recentsCount ?? previous[0]?.count ?? 0,
        cover: cover ?? previous[0]?.cover ?? null,
      }, ...rows]);
    } catch {
      // Recents stays available when the album list cannot be read.
    }
  }, []);

  const loadAssets = useCallback(
    async (targetAlbumId: string) => {
      const request = ++albumRequest.current;
      const page = await pager.reset(targetAlbumId);
      if (request === albumRequest.current) {
        void loadAlbums(targetAlbumId === 'recents' ? page?.assets[0]?.uri ?? null : null,
          targetAlbumId === 'recents' ? page?.totalCount ?? null : null, request);
      }
    },
    [loadAlbums, pager]
  );

  useEffect(() => {
    if (isWeb) return;
    if (!permission?.granted) {
      pager.cancel();
      return;
    }
    selectedAssets.current.clear();
    setSelectedIds([]);
    setActiveId(null);
    setMultiSelect(false);
    void loadAssets(albumId);
  }, [isWeb, permission?.granted, albumId, loadAssets, pager]);

  useEffect(() => () => { albumRequest.current += 1; pager.cancel(); }, [pager]);

  useEffect(() => {
    if (isWeb) return;
    let alive = true;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active' || !returningFromSettings.current) return;
      returningFromSettings.current = false;
      void getPermission().then((status) => {
        if (!alive || !status.granted) return;
        selectedAssets.current.clear();
        setSelectedIds([]);
        setActiveId(null);
        setMultiSelect(false);
        void loadAssets(albumId);
      }).catch(() => {});
    });
    return () => { alive = false; subscription.remove(); };
  }, [albumId, getPermission, isWeb, loadAssets]);

  const onRefresh = useCallback(async () => {
    if (isWeb) return;
    setRefreshing(true);
    await loadAssets(albumId);
    setRefreshing(false);
  }, [albumId, isWeb, loadAssets]);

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
    if (!multiSelect) selectedAssets.current.clear();
    selectedAssets.current.set(asset.id, asset);
    pager.updateAssets((previous) => {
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
    if (mode === 'story' && asset.type === 'photo' && !multiSelect && onOpenStory) {
      onOpenStory(asset);
      return;
    }
    if (mode === 'reel' && asset.type === 'photo' && !multiSelect) {
      // One photo opens in the TikTok-style editor, the same as a video.
      navigation.navigate('Editor', { assets: [asset], type: 'post', direct: true });
      return;
    }
    if (selectedIds.includes(asset.id)) {
      if (!multiSelect) return;
      const next = selectedIds.filter((id) => id !== asset.id);
      selectedAssets.current.delete(asset.id);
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
        selectedAssets.current.set(asset.id, asset);
        pager.updateAssets((previous) => previous.map((item) => (item.id === asset.id ? asset : item)));
        setSelectedIds((previous) => [...previous, asset.id]);
        setActiveId(asset.id);
      }
    } else {
      setActiveId(asset.id);
    }
  };

  const chooseBrowserFile = async () => {
    if (multiSelect && selectedIds.length >= MAX_SELECT) {
      setBrowserError('Choose up to 10 items. Remove one to add another.');
      return;
    }
    try {
      // Calling the picker directly from the button keeps the browser's user
      // gesture, which mobile browsers require before opening the file chooser.
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images', 'videos'],
        allowsMultipleSelection: false,
        quality: 1,
      });
      if (result.canceled || !result.assets[0]) return;
      const picked = result.assets[0];
      const isVideo = picked.type === 'video';
      // Expo's web picker gets video.duration directly from HTMLVideoElement,
      // which reports seconds (native ImagePicker assets use milliseconds).
      const duration = isVideo && Number.isFinite(picked.duration) ? Number(picked.duration) : 0;
      if (isVideo && duration <= 0) {
        setBrowserError('Could not read this video. Try a different file.');
        return;
      }
      const asset: MediaAsset = {
        id: picked.uri,
        uri: picked.uri,
        type: isVideo ? 'video' : 'photo',
        width: picked.width,
        height: picked.height,
        duration,
        filename: picked.fileName ?? undefined,
      };
      setBrowserError('');
      pager.updateAssets((previous) => [asset, ...previous.filter((item) => item.id !== asset.id)]);
      if (isVideo && duration < MIN_IMPORT_SECONDS) addAsset(asset);
      else handlePress(asset);
    } catch {
      setBrowserError('Could not open your files. Please try again.');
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
        for (const id of selectedAssets.current.keys()) {
          if (id !== keep) selectedAssets.current.delete(id);
        }
        setSelectedIds([keep]);
      }
      return next;
    });
  };

  const goNext = () => {
    const assets = selectedIds
      .map((id) => selectedAssets.current.get(id) ?? assetMap.get(id))
      .filter((asset): asset is MediaAsset => Boolean(asset));
    if (assets.length === 0) return;
    if (mode === 'story' && assets.length === 1 && assets[0].type === 'photo' && onOpenStory) {
      onOpenStory(assets[0]);
      return;
    }
    const hasVideo = assets.some((asset) => asset.type === 'video');
    if (hasVideo && assets.some((asset) => asset.type === 'photo')) {
      Alert.alert('Choose one media type', 'Choose only videos for a Reel or only photos for a photo post.');
      return;
    }
    // A single photo opens in the TikTok-style editor; several photos keep the carousel path.
    const singlePhoto = !hasVideo && assets.length === 1;
    navigation.navigate('Editor', { assets, type: hasVideo ? 'reel' : 'post', direct: singlePhoto });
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

  if (!isWeb && !permission) {
    return (
      <SafeAreaView style={styles.root} edges={['top']}>
        {header}
        <View style={styles.center}>
          <ActivityIndicator color={colors.text} />
        </View>
      </SafeAreaView>
    );
  }

  if (!isWeb && !permission?.granted) {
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
          {!permission?.canAskAgain ? (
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
        {previewAsset ? (
          previewAsset.type === 'video' ? (
            <>
              <Video
                ref={previewRef}
                source={{ uri: previewAsset.uri }}
                style={StyleSheet.absoluteFill}
                resizeMode={previewCrop ? ResizeMode.COVER : ResizeMode.CONTAIN}
                shouldPlay={shouldPlayPreview}
                onLoad={() => syncWebVideo(previewRef.current, shouldPlayPreview)}
                isLooping
                isMuted={mode !== 'reel'}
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
                <Text style={styles.durationText}>{formatDuration(previewAsset.duration)}</Text>
              </View>
            </>
          ) : (
            <Image
              source={{ uri: previewAsset.uri }}
              style={StyleSheet.absoluteFill}
              contentFit={previewCrop ? 'cover' : 'contain'}
              cachePolicy="memory-disk"
            />
          )
        ) : null}

        {previewAsset ? (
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
          onPress={isWeb ? () => void chooseBrowserFile() : () => setDropdownOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={isWeb ? 'Choose photos and videos' : `Album ${activeAlbum?.title ?? 'Recents'}. Change album`}>
          <Text style={styles.albumBtnText} numberOfLines={1}>
            {isWeb ? 'Choose files' : activeAlbum?.title ?? 'Recents'}
          </Text>
          <Ionicons name={isWeb ? 'add' : 'chevron-down'} size={16} color={colors.text} />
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

      {!isWeb && permission?.accessPrivileges === 'limited' ? (
        <Pressable
          style={styles.limitedAccess}
          accessibilityRole="button"
          accessibilityLabel="Manage photo and video access in settings"
          onPress={() => {
            returningFromSettings.current = true;
            void Linking.openSettings().catch(() => { returningFromSettings.current = false; });
          }}>
          <Text style={styles.limitedAccessText}>Only selected photos and videos are available. Manage access</Text>
        </Pressable>
      ) : null}
      {browserError ? <Text accessibilityRole="alert" style={styles.limitedAccessText}>{browserError}</Text> : null}

      {/* Grid */}
      <View style={styles.gridWrap} onLayout={(event) => setGridHeight(event.nativeEvent.layout.height)}>
        {library.loading && allAssets.length === 0 ? (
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
            onLoadMore={() => void pager.next()}
            loadingMore={library.loadingMore}
            moreError={library.moreError}
            onRetryMore={() => void pager.next(true)}
            onPress={handlePress}
            onLongPress={handleLongPress}
            empty={
              <View style={styles.empty}>
                <Ionicons name={library.error ? 'cloud-offline-outline' : 'images-outline'} size={34} color={colors.secondary} />
                <Text style={styles.emptyText}>{isWeb ? 'Choose photos or videos from your device.' : library.error ? 'Could not read your photos and videos.' : 'No photos or videos found.'}</Text>
                {isWeb ? <TouchableOpacity style={styles.retryButton} onPress={() => void chooseBrowserFile()} accessibilityRole="button" accessibilityLabel="Choose photos and videos"><Text style={styles.retryText}>Choose files</Text></TouchableOpacity> : null}
                {library.error ? <TouchableOpacity style={styles.retryButton} onPress={() => void loadAssets(albumId)} accessibilityRole="button" accessibilityLabel="Retry loading media"><Text style={styles.retryText}>Try again</Text></TouchableOpacity> : null}
              </View>
            }
          />
        )}
        {/* Mode selector overlays the bottom of the second gallery row. */}
        {gridHeight > 0 ? (
          <View pointerEvents="box-none" style={[styles.modeBar, { top: modeBarTop }]}>
            <ScrollView
              ref={modeScroll}
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.modeContent}
              onLayout={() => {
                const index = MODE_BAR.findIndex((item) => item.mode === mode);
                if (index >= 0) modeScroll.current?.scrollTo({ x: Math.max(0, index * modeItemWidth - (winW - modeItemWidth) / 2), animated: false });
              }}>
              {MODE_BAR.map((item, index) => {
                const active = mode === item.mode;
                return (
                  <TouchableOpacity
                    key={item.mode}
                    style={[styles.modeItem, { width: modeItemWidth }]}
                    onPress={() => {
                      if (item.mode === 'live') {
                        navigation.navigate('Camera', { mode: 'live' });
                        return;
                      }
                      setMode(item.mode);
                      modeScroll.current?.scrollTo({ x: Math.max(0, index * modeItemWidth - (winW - modeItemWidth) / 2), animated: true });
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={item.label}>
                    <Text style={[styles.modeText, active ? styles.modeTextActive : null]}>{item.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        ) : null}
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
        shouldPlay={focused && appActive}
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
  limitedAccess: {
    minHeight: TOUCH,
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  limitedAccessText: {
    color: colors.text,
    fontSize: 13,
  },
  retryButton: {
    minHeight: TOUCH,
    justifyContent: 'center',
    padding: 10,
  },
  retryText: { color: colors.primary },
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
    position: 'absolute',
    left: 0,
    right: 0,
    height: TOUCH,
    backgroundColor: 'transparent',
  },
  modeContent: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  modeItem: {
    minHeight: TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeText: {
    color: 'rgba(255,255,255,0.8)',
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 1,
    textShadowColor: 'rgba(0,0,0,0.9)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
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
