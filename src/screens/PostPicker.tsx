/**
 * Esogram Post — New Post picker (/create/post/picker).
 *
 * White Instagram-style page:
 *   [X]             New post             [Next]
 *   ┌──────────────────────────────────┐
 *   │        big square preview        │  1:1 -> FULL -> 4:5
 *   │  [expand]                        │  expand button bottom-left
 *   └──────────────────────────────────┘
 *   Recents ⌄                    [multi] [camera]
 *   DECEMBER
 *   [ ] [ ] [ ]   real device photos, or empty dashed boxes
 *   [ ] [ ] [ ]
 *                          ( POST | VIDEO | REEL | STORY | LIVE )
 *
 * Real gallery photos fill the big box as soon as they are tapped. When the
 * device has no photos yet (or on the web build), the tiles stay empty dashed
 * boxes so the design is visible without demo images.
 */
import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { Image } from 'expo-image';
import * as MediaLibrary from 'expo-media-library';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { pickMedia, validateMedia } from '@/lib/uploads';
import { goToPostCrop } from '../navigation/PostFlow';
import { fonts2026 } from '../theme/fonts2026';

const TOP_BAR = 52;
const TOOLBAR_H = 50;
const GRID_PAD = 16;
const GRID_GAP = 10;
const COLUMNS = 3;
const MAX_ALBUM_PAGES = 4;

const WHITE = '#FFFFFF';
const TEXT = '#111111';
const MUTED = '#B0B0B0';
const BLUE = '#0095F6';
const PLACEHOLDER_BG = '#F3F3F3';
const PLACEHOLDER_BORDER = '#CFCFCF';
const PREVIEW_BG = '#F4F4F4';

const MONTHS = [
  'JANUARY',
  'FEBRUARY',
  'MARCH',
  'APRIL',
  'MAY',
  'JUNE',
  'JULY',
  'AUGUST',
  'SEPTEMBER',
  'OCTOBER',
  'NOVEMBER',
  'DECEMBER',
] as const;

export type PickerPhoto = {
  id: string;
  uri: string;
  width: number;
  height: number;
  /** Milliseconds since the epoch. */
  createdAt: number;
  filename?: string;
  mimeType?: string;
  fileSize?: number | null;
};

export type PhotoGroup = {
  id: string;
  title: string;
  photos: PickerPhoto[];
};

type AlbumKey = 'recents' | 'downloads' | 'camera' | 'screenshots' | 'favorites';
type SizeMode = 'square' | 'full' | 'feed45';
type PillMode = 'post' | 'video' | 'reel' | 'story' | 'live';

const ALBUM_OPTIONS: { key: AlbumKey; label: string }[] = [
  { key: 'recents', label: 'Recents' },
  { key: 'downloads', label: 'Downloads' },
  { key: 'camera', label: 'Camera' },
  { key: 'screenshots', label: 'Screenshots' },
  { key: 'favorites', label: 'Favorites' },
];

const ALBUM_PATTERNS: Record<Exclude<AlbumKey, 'recents'>, RegExp> = {
  downloads: /download/i,
  camera: /camera|dcim/i,
  screenshots: /screenshot/i,
  favorites: /favorit/i,
};

const SIZE_CYCLE: Record<SizeMode, SizeMode> = {
  square: 'full',
  full: 'feed45',
  feed45: 'square',
};

const PILL_MODES: { key: PillMode; label: string }[] = [
  { key: 'post', label: 'POST' },
  { key: 'video', label: 'VIDEO' },
  { key: 'reel', label: 'REEL' },
  { key: 'story', label: 'STORY' },
  { key: 'live', label: 'LIVE' },
];

const PILL_ITEM_W = 64;

const PILL_ROUTES: Record<Exclude<PillMode, 'post'>, string> = {
  video: '/create-flow/gallery?mode=post',
  reel: '/create/reel/picker',
  story: '/create/story/picker',
  live: '/create/live',
};

/** Keeps the picked photo highlighted when the user returns from crop. */
export const postPickerMemory: { selectedId: string | null; selectedIds: string[] } = {
  selectedId: null,
  selectedIds: [],
};

/* -------------------------------------------------------------------------- */
/* Device gallery                                                             */
/* -------------------------------------------------------------------------- */

export function sortPhotosNewestFirst(photos: PickerPhoto[]): PickerPhoto[] {
  return [...photos].sort((a, b) => b.createdAt - a.createdAt);
}

function toPickerPhoto(asset: MediaLibrary.Asset): PickerPhoto {
  return {
    id: asset.id,
    uri: asset.uri,
    width: asset.width || 1,
    height: asset.height || 1,
    createdAt: asset.creationTime ?? Date.now(),
    filename: asset.filename,
  };
}

async function ensurePhotoPermission(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    const current = await MediaLibrary.getPermissionsAsync();
    if (current.granted) return true;
    if (!current.canAskAgain) return false;
    const asked = await MediaLibrary.requestPermissionsAsync();
    return asked.granted;
  } catch {
    return false;
  }
}

async function loadGalleryAssets(albumId?: string): Promise<MediaLibrary.Asset[]> {
  const collected: MediaLibrary.Asset[] = [];
  let after: string | undefined;
  for (let pageIndex = 0; pageIndex < MAX_ALBUM_PAGES; pageIndex += 1) {
    const page = await MediaLibrary.getAssetsAsync({
      first: 500,
      mediaType: ['photo'],
      sortBy: [MediaLibrary.SortBy.creationTime],
      ...(albumId ? { album: albumId } : {}),
      ...(after ? { after } : {}),
    });
    collected.push(...page.assets);
    if (!page.hasNextPage || !page.endCursor) break;
    after = page.endCursor;
  }
  return collected;
}

async function findAlbumId(pattern: RegExp): Promise<string | null> {
  try {
    const albums = await MediaLibrary.getAlbumsAsync({ includeSmartAlbums: true });
    const match = albums.find((album) => pattern.test(album.title));
    return match ? match.id : null;
  } catch {
    return null;
  }
}

/** Reads every photo from the device, newest first. */
export async function getSortedPhotos(): Promise<PickerPhoto[]> {
  try {
    if (!(await ensurePhotoPermission())) return [];
    const assets = await loadGalleryAssets();
    return sortPhotosNewestFirst(assets.map(toPickerPhoto));
  } catch {
    return [];
  }
}

async function getPhotosForAlbum(album: AlbumKey): Promise<PickerPhoto[]> {
  try {
    if (!(await ensurePhotoPermission())) return [];
    if (album === 'recents') {
      const assets = await loadGalleryAssets();
      return sortPhotosNewestFirst(assets.map(toPickerPhoto));
    }
    const albumId = await findAlbumId(ALBUM_PATTERNS[album]);
    if (!albumId) return [];
    const assets = await loadGalleryAssets(albumId);
    return sortPhotosNewestFirst(assets.map(toPickerPhoto));
  } catch {
    return [];
  }
}

/** Groups sorted photos by calendar month, newest month first. */
export function groupPhotosByMonth(photos: PickerPhoto[], now: Date = new Date()): PhotoGroup[] {
  const buckets = new Map<string, { year: number; month: number; photos: PickerPhoto[] }>();
  for (const photo of sortPhotosNewestFirst(photos)) {
    const date = new Date(photo.createdAt);
    const year = date.getFullYear();
    const month = date.getMonth();
    const key = `${year}-${String(month).padStart(2, '0')}`;
    const bucket = buckets.get(key);
    if (bucket) bucket.photos.push(photo);
    else buckets.set(key, { year, month, photos: [photo] });
  }
  return [...buckets.entries()]
    .sort(([, a], [, b]) => (b.year !== a.year ? b.year - a.year : b.month - a.month))
    .map(([key, bucket]) => ({
      id: key,
      title: bucket.year === now.getFullYear() ? MONTHS[bucket.month] : `${MONTHS[bucket.month]} ${bucket.year}`,
      photos: bucket.photos,
    }));
}

function chunkRows(photos: PickerPhoto[]): PickerPhoto[][] {
  const rows: PickerPhoto[][] = [];
  for (let index = 0; index < photos.length; index += COLUMNS) {
    rows.push(photos.slice(index, index + COLUMNS));
  }
  return rows;
}

function monthTitle(year: number, month: number, now: Date): string {
  return year === now.getFullYear() ? MONTHS[month] : `${MONTHS[month]} ${year}`;
}

/* -------------------------------------------------------------------------- */
/* Screen                                                                     */
/* -------------------------------------------------------------------------- */

export default function PostPicker() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();

  const [album, setAlbum] = useState<AlbumKey>('recents');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [galleryPhotos, setGalleryPhotos] = useState<PickerPhoto[]>([]);
  const [fileError, setFileError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [sizeMode, setSizeMode] = useState<SizeMode>('square');
  const [multiSelect, setMultiSelect] = useState(false);
  const [selection, setSelection] = useState<{ ids: string[]; activeId: string | null }>(() => ({
    ids: postPickerMemory.selectedIds.slice(),
    activeId: postPickerMemory.selectedId,
  }));
  const [pillMode, setPillMode] = useState<PillMode>('post');
  const [galleryHeight, setGalleryHeight] = useState(0);

  const pillScrollRef = useRef<ScrollView>(null);
  const pillModeRef = useRef<PillMode>('post');
  const navTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const preview = useMemo(() => {
    const maxWidth = Math.min(width - 32, width >= 600 ? 520 : width - 32);
    const maxHeight = Math.max(220, height * 0.52);
    const square = Math.min(maxWidth, maxHeight);
    const portraitW = Math.min(maxWidth, Math.max(170, maxHeight * 0.8));
    const portraitH = portraitW / 0.8;
    if (sizeMode === 'square') return { width: square, height: square };
    return { width: portraitW, height: portraitH };
  }, [height, sizeMode, width]);

  const placeholderMonths = useMemo(() => {
    const now = new Date();
    const current = new Date(now.getFullYear(), now.getMonth(), 1);
    const previous = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    return [
      { id: 'ph-current', title: monthTitle(current.getFullYear(), current.getMonth(), now), count: 9 },
      { id: 'ph-previous', title: monthTitle(previous.getFullYear(), previous.getMonth(), now), count: 3 },
    ];
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    let alive = true;
    void getPhotosForAlbum(album).then((list) => {
      if (!alive) return;
      setGalleryPhotos(list);
    });
    return () => {
      alive = false;
    };
  }, [album, reloadKey]);

  useEffect(
    () => () => {
      if (navTimerRef.current) clearTimeout(navTimerRef.current);
    },
    []
  );

  const groups = useMemo(() => groupPhotosByMonth(galleryPhotos), [galleryPhotos]);
  const activePhoto = useMemo(
    () =>
      selection.activeId
        ? galleryPhotos.find((photo) => photo.id === selection.activeId) ?? null
        : null,
    [galleryPhotos, selection.activeId]
  );
  const selectedLabel = ALBUM_OPTIONS.find((item) => item.key === album)?.label ?? 'Recents';

  const onClose = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/home' as never);
  }, []);

  const onOpenCamera = useCallback(() => {
    router.push('/create-flow/camera?mode=post' as never);
  }, []);

  const onAlbumPress = useCallback(async () => {
    if (Platform.OS === 'web') {
      try {
        const media = await pickMedia('image');
        if (!media) return;
        if (validateMedia(media)) {
          setFileError('Choose a supported photo under 8 MB.');
          return;
        }
        const photo: PickerPhoto = { id: media.uri, uri: media.uri, width: media.width, height: media.height,
          filename: media.fileName, mimeType: media.mimeType, fileSize: media.fileSize, createdAt: Date.now() };
        setGalleryPhotos((current) => [photo, ...current.filter((item) => item.id !== photo.id)]);
        setSelection((current) => {
          const ids = multiSelect ? [...current.ids.filter((id) => id !== photo.id), photo.id] : [photo.id];
          postPickerMemory.selectedId = photo.id;
          postPickerMemory.selectedIds = ids;
          return { ids, activeId: photo.id };
        });
        setFileError('');
      } catch {
        setFileError('Could not open your photos. Try again.');
      }
      return;
    }
    if (galleryPhotos.length === 0) {
      const granted = await ensurePhotoPermission();
      if (granted) setReloadKey((value) => value + 1);
    }
    setDropdownOpen(true);
  }, [galleryPhotos.length, multiSelect]);

  const onSelectPhoto = useCallback(
    (photo: PickerPhoto) => {
      setSelection((current) => {
        if (multiSelect) {
          const exists = current.ids.includes(photo.id);
          const ids = exists
            ? current.ids.filter((id) => id !== photo.id)
            : [...current.ids, photo.id];
          const activeId = exists
            ? current.activeId === photo.id
              ? ids[ids.length - 1] ?? null
              : current.activeId
            : photo.id;
          postPickerMemory.selectedId = activeId;
          postPickerMemory.selectedIds = ids;
          return { ids, activeId };
        }
        const activeId = current.activeId === photo.id ? null : photo.id;
        const ids = activeId ? [activeId] : [];
        postPickerMemory.selectedId = activeId;
        postPickerMemory.selectedIds = ids;
        return { ids, activeId };
      });
    },
    [multiSelect]
  );

  const onToggleMulti = useCallback(() => {
    if (multiSelect) {
      setSelection((current) => {
        const activeId = current.activeId ?? current.ids[0] ?? null;
        const ids = activeId ? [activeId] : [];
        postPickerMemory.selectedId = activeId;
        postPickerMemory.selectedIds = ids;
        return { ids, activeId };
      });
    }
    setMultiSelect((value) => !value);
  }, [multiSelect]);

  const onNext = useCallback(() => {
    if (!activePhoto) {
      Alert.alert('Pick a photo', 'Tap a photo in the gallery to continue.');
      return;
    }
    const ordered = [
      activePhoto,
      ...selection.ids
        .filter((id) => id !== activePhoto.id)
        .map((id) => galleryPhotos.find((photo) => photo.id === id))
        .filter((photo): photo is PickerPhoto => Boolean(photo)),
    ];
    goToPostCrop(activePhoto, ordered);
  }, [activePhoto, galleryPhotos, selection.ids]);

  const onCycleSize = useCallback(() => {
    setSizeMode((current) => SIZE_CYCLE[current]);
  }, []);

  const onGalleryLayout = useCallback((event: LayoutChangeEvent) => {
    setGalleryHeight(event.nativeEvent.layout.height);
  }, []);

  const goToPillMode = useCallback((mode: PillMode) => {
    if (mode === 'post') return;
    router.push(PILL_ROUTES[mode] as never);
  }, []);

  const selectPillMode = useCallback(
    (mode: PillMode, index: number) => {
      if (navTimerRef.current) clearTimeout(navTimerRef.current);
      setPillMode(mode);
      pillModeRef.current = mode;
      pillScrollRef.current?.scrollTo({ x: index * PILL_ITEM_W, animated: true });
      if (mode === 'post') return;
      navTimerRef.current = setTimeout(() => goToPillMode(mode), 140);
    },
    [goToPillMode]
  );

  const onPillMomentumEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const index = Math.max(
        0,
        Math.min(PILL_MODES.length - 1, Math.round(event.nativeEvent.contentOffset.x / PILL_ITEM_W))
      );
      const mode = PILL_MODES[index].key;
      if (mode === pillModeRef.current) return;
      setPillMode(mode);
      pillModeRef.current = mode;
      goToPillMode(mode);
    },
    [goToPillMode]
  );

  const pillWidth = Math.min(width * 0.55, 280);
  const pillPadding = Math.max(0, (pillWidth - PILL_ITEM_W) / 2);
  const dropdownTop = insets.top + TOP_BAR + preview.height + TOOLBAR_H + 2;
  const expandIcon = sizeMode === 'full' ? 'contract-outline' : 'expand-outline';
  const expandLabel =
    sizeMode === 'full'
      ? 'Shrink photo to feed size'
      : sizeMode === 'square'
        ? 'Show full portrait photo'
        : 'Crop photo to square';

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <StatusBar style="dark" backgroundColor={WHITE} />

      {/* Top bar: X / New post / Next */}
      <View style={styles.topBar}>
        <TouchableOpacity
          style={styles.topSide}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close and cancel post">
          <Ionicons name="close" size={30} color={TEXT} />
        </TouchableOpacity>
        <View style={styles.titleWrap} pointerEvents="none">
          <Text style={styles.title}>New post</Text>
        </View>
        <TouchableOpacity
          style={[styles.topSide, styles.topRight]}
          onPress={onNext}
          accessibilityRole="button"
          accessibilityLabel="Next, filter and caption">
          <Text style={styles.nextText}>Next</Text>
        </TouchableOpacity>
      </View>

      {/* Big photo box */}
      <View style={styles.previewWrap}>
        <View
          style={[
            styles.previewBox,
            { width: preview.width, height: preview.height },
            sizeMode === 'full' ? styles.previewFull : null,
            activePhoto ? null : styles.previewEmpty,
          ]}>
          {activePhoto ? (
            <Image
              source={{ uri: activePhoto.uri }}
              style={styles.previewImage}
              contentFit={sizeMode === 'full' ? 'contain' : 'cover'}
              cachePolicy="memory-disk"
              accessibilityLabel="Selected photo preview"
            />
          ) : (
            <View pointerEvents="none" style={styles.emptyTextWrap}>
              <Text style={[styles.emptyBig, { fontSize: Math.max(22, preview.width * 0.098) }]}>
                EMPTY BIG
              </Text>
              <Text style={[styles.emptyBig, { fontSize: Math.max(22, preview.width * 0.098) }]}>
                PHOTO
              </Text>
              <Text style={[styles.emptySmall, { fontSize: Math.max(15, preview.width * 0.068) }]}>
                GOES HERE
              </Text>
            </View>
          )}

          <TouchableOpacity
            style={styles.expandBtn}
            onPress={onCycleSize}
            accessibilityRole="button"
            accessibilityLabel={expandLabel}>
            <Ionicons name={expandIcon} size={20} color={TEXT} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Recents row: album dropdown, multi-select, camera */}
      <View style={styles.toolbar}>
        <Pressable
          style={styles.albumBtn}
          onPress={() => void onAlbumPress()}
          accessibilityRole="button"
          accessibilityLabel={Platform.OS === 'web' ? 'Choose post photo' : `${selectedLabel}. Change folder`}>
          <Text style={styles.albumText}>{Platform.OS === 'web' ? 'Choose photo' : selectedLabel}</Text>
          <Ionicons name="chevron-down" size={18} color={TEXT} style={styles.albumChevron} />
        </Pressable>
        <View style={styles.toolbarIcons}>
          <TouchableOpacity
            style={styles.iconBtn}
            onPress={onToggleMulti}
            accessibilityRole="button"
            accessibilityState={{ selected: multiSelect }}
            accessibilityLabel="Select multiple photos">
            <Ionicons
              name={multiSelect ? 'copy' : 'copy-outline'}
              size={24}
              color={multiSelect ? BLUE : TEXT}
            />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.iconBtn}
            onPress={onOpenCamera}
            accessibilityRole="button"
            accessibilityLabel="Open camera">
            <Ionicons name="camera-outline" size={29} color={TEXT} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Gallery + floating mode pill */}
      <View style={styles.galleryWrap} onLayout={onGalleryLayout}>
        {fileError ? <Text accessibilityRole="alert">{fileError}</Text> : null}
        <ScrollView
          style={styles.gallery}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: Math.max(100, insets.bottom + 72) }}>
          {galleryPhotos.length > 0
            ? groups.map((group) => (
                <View key={group.id}>
                  <Text style={styles.monthLabel}>{group.title}</Text>
                  {chunkRows(group.photos).map((row, rowIndex) => (
                    <View key={`${group.id}-${rowIndex}`} style={styles.gridRow}>
                      {row.map((photo) => {
                        const selected = selection.ids.includes(photo.id);
                        return (
                          <Pressable
                            key={photo.id}
                            style={[styles.tile, selected ? styles.tileSelected : null]}
                            onPress={() => onSelectPhoto(photo)}
                            accessibilityRole="button"
                            accessibilityState={{ selected }}
                            accessibilityLabel={selected ? 'Selected photo' : 'Photo'}>
                            <Image
                              source={{ uri: photo.uri }}
                              style={StyleSheet.absoluteFill}
                              contentFit="cover"
                              cachePolicy="memory-disk"
                              recyclingKey={photo.id}
                            />
                            {selected ? (
                              <>
                                <View pointerEvents="none" style={styles.tileBorder} />
                                <View style={styles.tileCheck}>
                                  <Ionicons name="checkmark" size={14} color={WHITE} />
                                </View>
                              </>
                            ) : null}
                          </Pressable>
                        );
                      })}
                      {Array.from({ length: Math.max(0, COLUMNS - row.length) }).map((_, index) => (
                        <View key={`spacer-${index}`} style={styles.tileSpacer} />
                      ))}
                    </View>
                  ))}
                </View>
              ))
            : placeholderMonths.map((month) => (
                <View key={month.id}>
                  <Text style={styles.monthLabel}>{month.title}</Text>
                  {chunkRows(
                    Array.from({ length: month.count }, (_, index) => ({
                      id: `${month.id}-${index}`,
                      uri: '',
                      width: 1,
                      height: 1,
                      createdAt: 0,
                    }))
                  ).map((row, rowIndex) => (
                    <View key={`${month.id}-${rowIndex}`} style={styles.gridRow}>
                      {row.map((tile) => (
                        <View key={tile.id} style={[styles.tile, styles.tilePlaceholder]} />
                      ))}
                      {Array.from({ length: Math.max(0, COLUMNS - row.length) }).map((_, index) => (
                        <View key={`spacer-${index}`} style={styles.tileSpacer} />
                      ))}
                    </View>
                  ))}
                </View>
              ))}
        </ScrollView>

        {/* Floating horizontal pill: POST | VIDEO | REEL | STORY | LIVE */}
        <View
          style={[
            styles.pill,
            {
              width: pillWidth,
              right: 12,
              bottom: Math.max(insets.bottom + 28, Math.min(96, galleryHeight * 0.24)),
            },
          ]}>
          <BlurView
            intensity={38}
            tint="dark"
            experimentalBlurMethod="dimezisBlurView"
            style={StyleSheet.absoluteFill}
          />
          <View pointerEvents="none" style={styles.pillTint} />
          <ScrollView
            ref={pillScrollRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            bounces={false}
            snapToInterval={PILL_ITEM_W}
            decelerationRate="fast"
            onMomentumScrollEnd={onPillMomentumEnd}
            contentContainerStyle={{ paddingHorizontal: pillPadding, alignItems: 'center' }}>
            {PILL_MODES.map((item, index) => {
              const active = pillMode === item.key;
              return (
                <Pressable
                  key={item.key}
                  style={styles.pillItem}
                  onPress={() => selectPillMode(item.key, index)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={item.label}>
                  <Text style={[styles.pillText, active ? styles.pillTextActive : null]}>
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      </View>

      {/* Folder dropdown: Recents / Downloads / Camera / Screenshots / Favorites */}
      <Modal
        visible={dropdownOpen}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setDropdownOpen(false)}>
        <Pressable
          style={styles.dropdownBackdrop}
          onPress={() => setDropdownOpen(false)}
          accessibilityLabel="Close folder menu"
        />
        <View
          style={[
            styles.dropdownPanel,
            { top: dropdownTop, maxHeight: Math.max(160, height - dropdownTop - 48) },
          ]}>
          {ALBUM_OPTIONS.map((option) => {
            const active = option.key === album;
            return (
              <Pressable
                key={option.key}
                style={styles.dropdownRow}
                onPress={() => {
                  setDropdownOpen(false);
                  setAlbum(option.key);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}>
                <Text style={[styles.dropdownText, active ? styles.dropdownTextActive : null]}>
                  {option.label}
                </Text>
                {active ? <Ionicons name="checkmark" size={19} color={BLUE} /> : null}
              </Pressable>
            );
          })}
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: WHITE,
  },
  topBar: {
    height: TOP_BAR,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    backgroundColor: WHITE,
  },
  topSide: {
    width: 64,
    height: 48,
    alignItems: 'flex-start',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  topRight: {
    alignItems: 'flex-end',
  },
  titleWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    color: TEXT,
    fontSize: 18,
    fontFamily: fonts2026.sansSemiBold,
    includeFontPadding: false,
  },
  nextText: {
    color: BLUE,
    fontSize: 18,
    fontFamily: fonts2026.sansBold,
    includeFontPadding: false,
  },
  previewWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  previewBox: {
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: PREVIEW_BG,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewFull: {
    backgroundColor: '#000000',
  },
  previewEmpty: {
    borderWidth: 1.5,
    borderColor: PLACEHOLDER_BORDER,
    borderStyle: 'dashed',
    backgroundColor: PREVIEW_BG,
  },
  previewImage: {
    width: '100%',
    height: '100%',
    backgroundColor: '#000000',
  },
  emptyTextWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  emptyBig: {
    color: MUTED,
    fontFamily: fonts2026.sansMedium,
    textAlign: 'center',
    letterSpacing: 0.4,
    lineHeight: 38,
    includeFontPadding: false,
  },
  emptySmall: {
    marginTop: 2,
    color: MUTED,
    fontFamily: fonts2026.sansMedium,
    textAlign: 'center',
    letterSpacing: 0.4,
    includeFontPadding: false,
  },
  expandBtn: {
    position: 'absolute',
    left: 12,
    bottom: 12,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: WHITE,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOpacity: 0.22,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  toolbar: {
    height: TOOLBAR_H,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  albumBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    flexShrink: 1,
  },
  albumText: {
    color: TEXT,
    fontSize: 18,
    fontFamily: fonts2026.sansMedium,
    includeFontPadding: false,
  },
  albumChevron: {
    marginLeft: 5,
    marginTop: 2,
  },
  toolbarIcons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 20,
  },
  iconBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  galleryWrap: {
    flex: 1,
    position: 'relative',
  },
  gallery: {
    flex: 1,
  },
  monthLabel: {
    color: TEXT,
    fontSize: 15,
    fontFamily: fonts2026.sansBold,
    letterSpacing: 0.2,
    paddingHorizontal: GRID_PAD,
    paddingTop: 14,
    paddingBottom: 10,
    backgroundColor: WHITE,
  },
  gridRow: {
    flexDirection: 'row',
    gap: GRID_GAP,
    paddingHorizontal: GRID_PAD,
    marginBottom: GRID_GAP,
  },
  tile: {
    flex: 1,
    aspectRatio: 1,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#ECECEC',
  },
  tilePlaceholder: {
    backgroundColor: PLACEHOLDER_BG,
    borderWidth: 1.25,
    borderColor: PLACEHOLDER_BORDER,
    borderStyle: 'dashed',
  },
  tileSelected: {
    borderWidth: 2,
    borderColor: BLUE,
  },
  tileSpacer: {
    flex: 1,
  },
  tileBorder: {
    ...StyleSheet.absoluteFillObject,
    borderWidth: 2,
    borderColor: BLUE,
    borderRadius: 12,
  },
  tileCheck: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pill: {
    position: 'absolute',
    height: 40,
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    shadowColor: '#000000',
    shadowOpacity: 0.28,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 7,
  },
  pillTint: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
  },
  pillItem: {
    width: PILL_ITEM_W,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillText: {
    color: 'rgba(255, 255, 255, 0.66)',
    fontSize: 14,
    lineHeight: 18,
    fontFamily: fonts2026.sansMedium,
    includeFontPadding: false,
  },
  pillTextActive: {
    color: WHITE,
    fontFamily: fonts2026.sansBold,
  },
  dropdownBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.18)',
  },
  dropdownPanel: {
    position: 'absolute',
    left: 16,
    width: 232,
    backgroundColor: WHITE,
    borderRadius: 14,
    paddingVertical: 6,
    paddingHorizontal: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#DBDBDB',
    shadowColor: '#000000',
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 10,
  },
  dropdownRow: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  dropdownText: {
    color: TEXT,
    fontSize: 16,
    fontFamily: fonts2026.sansMedium,
    includeFontPadding: false,
  },
  dropdownTextActive: {
    fontFamily: fonts2026.sansSemiBold,
  },
});
