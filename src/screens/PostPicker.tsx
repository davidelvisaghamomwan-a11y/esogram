/**
 * Esogram Post — Photo Picker Screen (Instagram 2026 style).
 *
 *   ┌──────────────────────────────────┐
 *   │ [X]       New post        [Next] │  56
 *   ├──────────────────────────────────┤
 *   │         SQUARE PREVIEW           │  = screen width
 *   ├──────────────────────────────────┤
 *   │ Recents ⌄            [lay] [cam] │  48
 *   ├──────────────────────────────────┤
 *   │ TODAY                            │  sticky headers
 *   │ [ ][ ][ ]                        │  3 columns, gray placeholders
 *   │ YESTERDAY                        │
 *   │ …                                │  scroll loads more date groups
 *   ├──────────────────────────────────┤
 *   │ POST   STORY   REEL   LIVE       │  48
 *   └──────────────────────────────────┘
 *   ┌──────────────────────────────────┐
 *   │  Home Reels DMs Search Profile   │  floating pill
 *   └──────────────────────────────────┘
 *
 * Ordering rule: every photo is sorted by createdAt DESCENDING before it is
 * grouped, and the groups always come out in this fixed order:
 * TODAY -> YESTERDAY -> THIS WEEK -> THIS MONTH (month name) ->
 * OLDER months (newest first) -> 4 YEARS AGO -> 5+ YEARS AGO.
 *
 * Design placeholders only: tiles and the preview are gray boxes, never an
 * <Image />. Real gallery metadata is read only for the dates and ids.
 */
import { Ionicons } from '@expo/vector-icons';
import * as MediaLibrary from 'expo-media-library';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  SectionList,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { goToPostCrop } from '../navigation/PostFlow';
import { colors } from '../theme';
import { fonts2026 } from '../theme/fonts2026';

const TOP_BAR = 56;
const MIDDLE_BAR = 48;
const MODE_BAR = 48;
const GRID_GAP = 8;
const INITIAL_GROUPS = 4;
const GROUPS_PER_PAGE = 2;

/** Light gray photo placeholder and dark preview box, as in the reference. */
const PREVIEW_FILL = '#1A1A1A';
const TILE_FILL = '#C7C7CC';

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

const DAY_MS = 86_400_000;

/** Keeps the selected tile when the user returns from the crop page. */
export const postPickerMemory: { selectedId: string | null } = { selectedId: null };

export type PickerPhoto = {
  id: string;
  uri: string;
  width: number;
  height: number;
  /** Milliseconds since epoch: the photo's creation date. */
  createdAt: number;
  filename?: string;
  /** True for the gray design placeholders. */
  placeholder?: boolean;
};

export type PhotoGroup = {
  id: string;
  title: string;
  photos: PickerPhoto[];
};

type AlbumKey = 'recents' | 'favorites' | 'screenshots' | 'videos';

const ALBUM_OPTIONS: { key: AlbumKey; label: string }[] = [
  { key: 'recents', label: 'Recents' },
  { key: 'favorites', label: 'Favorites' },
  { key: 'screenshots', label: 'Screenshots' },
  { key: 'videos', label: 'Videos' },
];

/* -------------------------------------------------------------------------- */
/* Sorting and grouping                                                       */
/* -------------------------------------------------------------------------- */

/** Sorts a list newest first. Never shuffles, never keeps gallery order. */
export function sortPhotosNewestFirst(photos: PickerPhoto[]): PickerPhoto[] {
  const sorted = [...photos];
  sorted.sort((a, b) => b.createdAt - a.createdAt);
  return sorted;
}

function toPickerPhoto(asset: MediaLibrary.Asset): PickerPhoto {
  return {
    id: asset.id,
    uri: asset.uri,
    width: asset.width || 1,
    height: asset.height || 1,
    createdAt: asset.creationTime ?? 0,
    filename: asset.filename,
    placeholder: false,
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

async function loadGalleryAssets(
  mediaType: 'photo' | 'video',
  albumId?: string
): Promise<MediaLibrary.Asset[]> {
  const collected: MediaLibrary.Asset[] = [];
  let after: string | undefined;
  for (let pageIndex = 0; pageIndex < 4; pageIndex += 1) {
    const page = await MediaLibrary.getAssetsAsync({
      first: 500,
      mediaType: [mediaType],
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

/**
 * Reads every photo from the phone gallery with its createdAt date and returns
 * the list sorted DESCENDING (newest first, oldest last).
 */
export async function getSortedPhotos(): Promise<PickerPhoto[]> {
  try {
    if (!(await ensurePhotoPermission())) return [];
    const assets = await loadGalleryAssets('photo');
    const photos = assets.map(toPickerPhoto);
    photos.sort((a, b) => b.createdAt - a.createdAt);
    return photos;
  } catch {
    return [];
  }
}

/** Same as getSortedPhotos, narrowed to the album picked in the menu. */
async function getPhotosForAlbum(album: AlbumKey): Promise<PickerPhoto[]> {
  try {
    if (!(await ensurePhotoPermission())) return [];
    if (album === 'recents') return await getSortedPhotos();
    if (album === 'videos') {
      const assets = await loadGalleryAssets('video');
      return sortPhotosNewestFirst(assets.map(toPickerPhoto));
    }
    const albumId = await findAlbumId(album === 'favorites' ? /favorit/i : /screenshot/i);
    if (!albumId) return [];
    const assets = await loadGalleryAssets('photo', albumId);
    return sortPhotosNewestFirst(assets.map(toPickerPhoto));
  } catch {
    return [];
  }
}

function daysAgo(now: Date, date: Date): number {
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const photoStart = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  return Math.round((todayStart - photoStart) / DAY_MS);
}

/**
 * Groups already-sorted photos into the fixed order:
 * TODAY, YESTERDAY, THIS WEEK, THIS MONTH, OLDER months (newest first),
 * 4 YEARS AGO, 5+ YEARS AGO. It sorts first, so an unsorted list can never mix.
 */
export function groupPhotosByDate(photos: PickerPhoto[], now: Date = new Date()): PhotoGroup[] {
  const sorted = sortPhotosNewestFirst(photos);
  const today: PickerPhoto[] = [];
  const yesterday: PickerPhoto[] = [];
  const thisWeek: PickerPhoto[] = [];
  const thisMonth: PickerPhoto[] = [];
  const olderMonths = new Map<string, { year: number; month: number; photos: PickerPhoto[] }>();
  const fourYearsAgo: PickerPhoto[] = [];
  const fiveYearsAgo: PickerPhoto[] = [];

  for (const photo of sorted) {
    const date = new Date(photo.createdAt);
    const diff = daysAgo(now, date);
    if (diff <= 0) {
      today.push(photo);
      continue;
    }
    if (diff === 1) {
      yesterday.push(photo);
      continue;
    }
    if (diff <= 6) {
      thisWeek.push(photo);
      continue;
    }
    const year = date.getFullYear();
    const month = date.getMonth();
    if (year === now.getFullYear() && month === now.getMonth()) {
      thisMonth.push(photo);
      continue;
    }
    const yearDiff = now.getFullYear() - year;
    if (yearDiff === 4) {
      fourYearsAgo.push(photo);
      continue;
    }
    if (yearDiff >= 5) {
      fiveYearsAgo.push(photo);
      continue;
    }
    const key = `${year}-${String(month).padStart(2, '0')}`;
    const bucket = olderMonths.get(key);
    if (bucket) bucket.photos.push(photo);
    else olderMonths.set(key, { year, month, photos: [photo] });
  }

  const groups: PhotoGroup[] = [];
  if (today.length) groups.push({ id: 'today', title: 'TODAY', photos: today });
  if (yesterday.length) groups.push({ id: 'yesterday', title: 'YESTERDAY', photos: yesterday });
  if (thisWeek.length) groups.push({ id: 'this-week', title: 'THIS WEEK', photos: thisWeek });
  if (thisMonth.length) {
    groups.push({
      id: 'this-month',
      title: MONTHS[now.getMonth()],
      photos: thisMonth,
    });
  }
  const olderOrdered = [...olderMonths.entries()].sort(([, a], [, b]) =>
    b.year !== a.year ? b.year - a.year : b.month - a.month
  );
  for (const [key, bucket] of olderOrdered) {
    groups.push({
      id: `month-${key}`,
      title: `${MONTHS[bucket.month]} ${bucket.year}`,
      photos: bucket.photos,
    });
  }
  if (fourYearsAgo.length) {
    groups.push({ id: 'years-4', title: '4 YEARS AGO', photos: fourYearsAgo });
  }
  if (fiveYearsAgo.length) {
    groups.push({ id: 'years-5', title: '5 YEARS AGO', photos: fiveYearsAgo });
  }
  return groups;
}

/* -------------------------------------------------------------------------- */
/* Design placeholders                                                        */
/* -------------------------------------------------------------------------- */

function placeholder(id: string, createdAt: number): PickerPhoto {
  return { id, uri: '', width: 1080, height: 1080, createdAt, placeholder: true };
}

function makeMonthPhotos(
  prefix: string,
  year: number,
  month: number,
  days: number[]
): PickerPhoto[] {
  return days.map((day, index) =>
    placeholder(`${prefix}-${day}`, new Date(year, month, day, 12 - index, 0, 0, 0).getTime())
  );
}

/**
 * Gray placeholder photos that produce the reference groups without any real
 * image. Initial view shows TODAY, YESTERDAY, THIS WEEK and the current month
 * (like the reference); scrolling reveals older months, 4 YEARS AGO and
 * 5 YEARS AGO at the bottom.
 */
function makeDesignPlaceholders(now: Date = new Date()): PickerPhoto[] {
  const year = now.getFullYear();
  const month = now.getMonth();
  const todayStart = new Date(year, month, now.getDate()).getTime();
  const photos: PickerPhoto[] = [];

  // TODAY: three photos from earlier today.
  for (let index = 0; index < 3; index += 1) {
    photos.push(placeholder(`ph-today-${index}`, Math.max(todayStart, now.getTime() - (index + 1) * 3_600_000)));
  }
  // YESTERDAY: three photos.
  photos.push(
    placeholder('ph-yesterday-0', todayStart - 4 * 3_600_000),
    placeholder('ph-yesterday-1', todayStart - 6 * 3_600_000),
    placeholder('ph-yesterday-2', todayStart - 10 * 3_600_000)
  );
  // THIS WEEK: three photos from 3, 4 and 5 days ago.
  photos.push(
    placeholder('ph-week-0', todayStart - 3 * DAY_MS + 3 * 3_600_000),
    placeholder('ph-week-1', todayStart - 4 * DAY_MS + 3 * 3_600_000),
    placeholder('ph-week-2', todayStart - 5 * DAY_MS + 3 * 3_600_000)
  );
  // THIS MONTH: early days of the current month, older than a week.
  for (const day of [1, 2, 3]) {
    const time = new Date(year, month, day, 12, 0, 0, 0).getTime();
    if (daysAgo(now, new Date(time)) > 6) photos.push(placeholder(`ph-month-${day}`, time));
  }
  // OLDER months, newest first (the previous three months).
  for (let back = 1; back <= 3; back += 1) {
    const date = new Date(year, month - back, 1);
    photos.push(
      ...makeMonthPhotos(`ph-old-${date.getFullYear()}-${date.getMonth()}`, date.getFullYear(), date.getMonth(), [20, 15, 10])
    );
  }
  // 4 YEARS AGO, then 5 YEARS AGO at the very bottom.
  photos.push(...makeMonthPhotos(`ph-4y-${year - 4}`, year - 4, month, [14, 12, 10]));
  photos.push(...makeMonthPhotos(`ph-5y-${year - 5}`, year - 5, month, [14, 12, 10]));

  return sortPhotosNewestFirst(photos);
}

function chunkRows(photos: PickerPhoto[], columns: number): PickerPhoto[][] {
  const rows: PickerPhoto[][] = [];
  for (let index = 0; index < photos.length; index += columns) {
    rows.push(photos.slice(index, index + columns));
  }
  return rows;
}

/* -------------------------------------------------------------------------- */
/* Screen                                                                     */
/* -------------------------------------------------------------------------- */

export default function PostPicker() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const previewHeight = width;

  const [album, setAlbum] = useState<AlbumKey>('recents');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [galleryPhotos, setGalleryPhotos] = useState<PickerPhoto[]>([]);
  const [columns, setColumns] = useState(3);
  const [selectedId, setSelectedId] = useState<string | null>(postPickerMemory.selectedId);
  const [visibleGroups, setVisibleGroups] = useState(INITIAL_GROUPS);
  const [mode, setMode] = useState<'post' | 'story' | 'reel' | 'live'>('post');

  const placeholderPhotos = useMemo(() => makeDesignPlaceholders(), []);
  const photos = galleryPhotos.length > 0 ? galleryPhotos : placeholderPhotos;

  useEffect(() => {
    let alive = true;
    void getPhotosForAlbum(album).then((list) => {
      if (!alive) return;
      setGalleryPhotos(list);
      setVisibleGroups(INITIAL_GROUPS);
    });
    return () => {
      alive = false;
    };
  }, [album]);

  const groups = useMemo(() => groupPhotosByDate(photos), [photos]);
  const shownGroups = groups.slice(0, visibleGroups);
  const sections = useMemo(
    () =>
      shownGroups.map((group) => ({
        ...group,
        data: chunkRows(group.photos, columns),
      })),
    [shownGroups, columns]
  );

  const selectedPhoto = useMemo(
    () => (selectedId ? photos.find((photo) => photo.id === selectedId) ?? null : null),
    [photos, selectedId]
  );
  const selectedLabel = ALBUM_OPTIONS.find((item) => item.key === album)?.label ?? 'Recents';

  const onSelectPhoto = useCallback((photo: PickerPhoto) => {
    setSelectedId((current) => {
      const next = current === photo.id ? null : photo.id;
      postPickerMemory.selectedId = next;
      return next;
    });
  }, []);

  const onNext = useCallback(() => {
    if (!selectedPhoto) return;
    // Pass only the selected photo { uri, createdAt } to the Crop page.
    goToPostCrop({ uri: selectedPhoto.uri, createdAt: selectedPhoto.createdAt });
  }, [selectedPhoto]);

  const onClose = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/home' as never);
  }, []);

  const onOpenCamera = useCallback(() => {
    router.push('/create-flow/camera?mode=post' as never);
  }, []);

  const onEndReached = useCallback(() => {
    setVisibleGroups((current) => {
      if (current >= groups.length) return current;
      return Math.min(groups.length, current + GROUPS_PER_PAGE);
    });
  }, [groups.length]);

  const onPickMode = useCallback((next: 'post' | 'story' | 'reel' | 'live') => {
    setMode(next);
    if (next === 'story') router.push('/create/story/picker' as never);
    else if (next === 'reel') router.push('/create/reel/picker' as never);
    else if (next === 'live') router.push('/create/live' as never);
  }, []);

  const dropdownTop = insets.top + TOP_BAR + previewHeight + MIDDLE_BAR;

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      {/* Top bar: X, New post, Next */}
      <View style={styles.topBar}>
        <TouchableOpacity
          style={styles.closeBtn}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close">
          <Ionicons name="close" size={28} color={colors.text} />
        </TouchableOpacity>
        <View style={styles.titleWrap}>
          <Text style={styles.title}>New post</Text>
        </View>
        <TouchableOpacity
          style={[styles.nextBtn, selectedPhoto ? null : styles.nextBtnDisabled]}
          onPress={onNext}
          disabled={!selectedPhoto}
          accessibilityRole="button"
          accessibilityLabel="Next">
          <Text style={styles.nextText}>Next</Text>
        </TouchableOpacity>
      </View>

      {/* Square preview: dark placeholder until a photo is picked */}
      <View style={[styles.preview, { height: previewHeight }]}>
        {selectedPhoto ? (
          <View style={styles.previewSelected}>
            <View style={styles.previewCheck}>
              <Ionicons name="checkmark" size={16} color={colors.text} />
            </View>
          </View>
        ) : null}
      </View>

      {/* Middle bar: Recents dropdown, layout and camera circles */}
      <View style={styles.middleBar}>
        <Pressable
          style={styles.albumBtn}
          onPress={() => setDropdownOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={`${selectedLabel}. Change album`}>
          <Text style={styles.albumText}>{selectedLabel}</Text>
          <Ionicons name="chevron-down" size={18} color={colors.text} />
        </Pressable>
        <View style={styles.iconRow}>
          <TouchableOpacity
            style={styles.circleBtn}
            onPress={() => setColumns((current) => (current === 3 ? 4 : 3))}
            accessibilityRole="button"
            accessibilityLabel={columns === 3 ? 'Switch to 4 column grid' : 'Switch to 3 column grid'}>
            <Ionicons name="grid-outline" size={19} color={colors.text} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.circleBtn}
            onPress={onOpenCamera}
            accessibilityRole="button"
            accessibilityLabel="Open camera">
            <Ionicons name="camera-outline" size={20} color={colors.text} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Date groups with sticky headers */}
      <SectionList
        style={styles.list}
        sections={sections}
        keyExtractor={(row, index) => row.map((photo) => photo.id).join('|') || `row-${index}`}
        stickySectionHeadersEnabled
        showsVerticalScrollIndicator={false}
        onEndReached={onEndReached}
        onEndReachedThreshold={0.4}
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: insets.bottom + MODE_BAR + 58 + 36 },
        ]}
        renderSectionHeader={({ section }) => (
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>{section.title}</Text>
          </View>
        )}
        renderItem={({ item: row }) => (
          <View style={styles.gridRow}>
            {row.map((photo) => {
              const selected = photo.id === selectedId;
              return (
                <Pressable
                  key={photo.id}
                  style={styles.tile}
                  onPress={() => onSelectPhoto(photo)}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={selected ? 'Selected photo' : 'Photo placeholder'}>
                  <View style={styles.tileFill} />
                  {selected ? (
                    <>
                      <View pointerEvents="none" style={styles.tileBorder} />
                      <View style={styles.tileCheck}>
                        <Ionicons name="checkmark" size={14} color={colors.text} />
                      </View>
                    </>
                  ) : null}
                </Pressable>
              );
            })}
            {Array.from({ length: Math.max(0, columns - row.length) }).map((_, index) => (
              <View key={`spacer-${index}`} style={styles.tileSpacer} />
            ))}
          </View>
        )}
      />

      {/* Album menu: Recents, Favorites, Screenshots, Videos */}
      <Modal
        visible={dropdownOpen}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setDropdownOpen(false)}>
        <Pressable
          style={styles.dropdownBackdrop}
          onPress={() => setDropdownOpen(false)}
          accessibilityLabel="Close album menu"
        />
        <View style={[styles.dropdownPanel, { top: dropdownTop, maxHeight: height - dropdownTop - 120 }]}>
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
                {active ? <Ionicons name="checkmark" size={18} color={colors.primary} /> : null}
              </Pressable>
            );
          })}
        </View>
      </Modal>

      {/* Mode bar: POST / STORY / REEL / LIVE */}
      <View style={[styles.modeBar, { height: MODE_BAR + insets.bottom, paddingBottom: insets.bottom }]}>
        {(['post', 'story', 'reel', 'live'] as const).map((item) => {
          const active = mode === item;
          const label = item.toUpperCase();
          return (
            <TouchableOpacity
              key={item}
              style={styles.modeItem}
              onPress={() => onPickMode(item)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={label}>
              <Text style={[styles.modeText, active ? styles.modeTextActive : null]}>{label}</Text>
              {active ? <View style={styles.modeUnderline} /> : null}
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Floating pill nav: Home, Reels, DMs, Search, Profile */}
      <View pointerEvents="box-none" style={[styles.navWrap, { bottom: insets.bottom + MODE_BAR + 12 }]}>
        <View style={styles.navPill}>
          {(
            [
              { key: 'home', label: 'Home', icon: 'home', path: '/home' },
              { key: 'reels', label: 'Reels', icon: 'play-circle', path: '/reels' },
              { key: 'dms', label: 'DMs', icon: 'paper-plane', path: '/direct/inbox' },
              { key: 'search', label: 'Search', icon: 'search', path: '/explore' },
              { key: 'profile', label: 'Profile', icon: 'person-circle', path: '/profile' },
            ] as const
          ).map((tab) => (
            <Pressable
              key={tab.key}
              style={styles.navTab}
              onPress={() => router.replace(tab.path as never)}
              accessibilityRole="button"
              accessibilityLabel={tab.label}>
              <Ionicons name={tab.icon} size={20} color={colors.text} />
              <Text style={styles.navLabel}>{tab.label}</Text>
            </Pressable>
          ))}
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  topBar: {
    height: TOP_BAR,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  closeBtn: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    color: colors.text,
    fontSize: 17,
    fontFamily: fonts2026.sansBold,
  },
  nextBtn: {
    minWidth: 64,
    height: 48,
    alignItems: 'flex-end',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  nextBtnDisabled: {
    opacity: 0.4,
  },
  nextText: {
    color: colors.primary,
    fontSize: 17,
    fontFamily: fonts2026.sansBold,
  },
  preview: {
    width: '100%',
    backgroundColor: PREVIEW_FILL,
    borderRadius: 12,
    overflow: 'hidden',
  },
  previewSelected: {
    flex: 1,
    backgroundColor: TILE_FILL,
    borderWidth: 3,
    borderColor: colors.primary,
    borderRadius: 12,
  },
  previewCheck: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  middleBar: {
    height: MIDDLE_BAR,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
  },
  albumBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 48,
    flexShrink: 1,
  },
  albumText: {
    color: colors.text,
    fontSize: 17,
    fontFamily: fonts2026.sansBold,
  },
  iconRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  circleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: {
    flex: 1,
  },
  listContent: {
    paddingBottom: 24,
  },
  sectionHeader: {
    backgroundColor: colors.background,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 10,
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 14,
    fontFamily: fonts2026.sansBold,
    letterSpacing: 0.6,
  },
  gridRow: {
    flexDirection: 'row',
    gap: GRID_GAP,
    paddingHorizontal: 10,
    marginBottom: GRID_GAP,
  },
  tile: {
    flex: 1,
    aspectRatio: 1,
    borderRadius: 10,
    overflow: 'hidden',
  },
  tileSpacer: {
    flex: 1,
  },
  tileFill: {
    flex: 1,
    backgroundColor: TILE_FILL,
    borderRadius: 10,
  },
  tileBorder: {
    ...StyleSheet.absoluteFillObject,
    borderWidth: 3,
    borderColor: colors.primary,
    borderRadius: 10,
  },
  tileCheck: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dropdownBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.25)',
  },
  dropdownPanel: {
    position: 'absolute',
    left: 14,
    width: 224,
    backgroundColor: colors.card,
    borderRadius: 14,
    paddingVertical: 6,
    paddingHorizontal: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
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
    color: colors.text,
    fontSize: 15,
    fontFamily: fonts2026.sansMedium,
  },
  dropdownTextActive: {
    color: colors.primary,
  },
  modeBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.background,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  modeItem: {
    flex: 1,
    height: MODE_BAR,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeText: {
    color: colors.secondary,
    fontSize: 13,
    fontFamily: fonts2026.sansBold,
    letterSpacing: 0.6,
  },
  modeTextActive: {
    color: colors.text,
  },
  modeUnderline: {
    position: 'absolute',
    bottom: 0,
    width: '62%',
    height: 2,
    backgroundColor: colors.text,
  },
  navWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    alignItems: 'center',
  },
  navPill: {
    flexDirection: 'row',
    width: '100%',
    maxWidth: 420,
    height: 58,
    borderRadius: 29,
    paddingHorizontal: 6,
    backgroundColor: 'rgba(12, 12, 12, 0.94)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    shadowColor: '#000000',
    shadowOpacity: 0.45,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 12,
  },
  navTab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
  },
  navLabel: {
    color: colors.secondary,
    fontSize: 10,
    fontFamily: fonts2026.sansMedium,
  },
});
