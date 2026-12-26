import { storyDuration } from '@/lib/media/storyCut';
/**
 * MediaGalleryPicker — TikTok-style gallery picker, December 2026.
 *
 *   ┌──────────────────────────────────┐
 *   │ [X]        [Recents ˅]           │  pill opens the folder list
 *   ├──────────────────────────────────┤
 *   │   All       Videos       Photos  │  tabs filter the grid
 *   ├──────────────────────────────────┤
 *   │  ▢  ▢  ▢  (3 columns, 00:05)     │  photo / video grid
 *   ├──────────────────────────────────┤
 *   │ ○ Select multiple        [Next]  │  Next shows in multi-select
 *   └──────────────────────────────────┘
 *
 * Folder list (pill tapped): Recents plus every device folder that has media,
 * each with a cover thumbnail and its item count.
 * All = photos and videos, Videos = videos only, Photos = photos only.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as MediaLibrary from 'expo-media-library';
import { LimitedGalleryAccess } from './LimitedGalleryAccess';
import { getGalleryAssets } from '@/src/lib/galleryLibrary';
import { galleryEntries } from '@/src/lib/galleryDrafts';
import { DraftShortcutTile } from './DraftShortcutTile';
import { useProjects } from '@/src/screens/TikTokStyleEditor/DraftPill';
import { StatusBar } from 'expo-status-bar';
import * as VideoThumbnails from 'expo-video-thumbnails';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  FlatList,
  Linking,
  Platform,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TOUCH } from '../theme';
import type { MediaAsset } from '../types/create';

const WHITE = '#FFFFFF';
const BLACK = '#111111';
const MUTED = '#8E8E93';
const CIRCLE = '#C7C7CC';
const PILL = '#F1F1F2';
const DIVIDER = '#E5E5EA';
const PLACEHOLDER = '#EFEFF0';
const GRID_GAP = 2;
const PAGE_SIZE = 90;

type TabKey = 'all' | 'videos' | 'photos';
type MediaKind = 'photo' | 'video';

type AlbumRow = {
  id: string;
  title: string;
  count: number;
  coverUri: string | null;
  coverType: MediaKind;
};

type Props = {
  /** Shows the "Select multiple" option. When false, a tap picks one item. */
  allowMultiple?: boolean;
  storyMode?: boolean;
  maxSelect?: number;
  onClose: () => void;
  onPick: (assets: MediaAsset[]) => void;
  /** Opens the saved drafts screen. */
  onOpenDrafts?: () => void;
  /** Opens the camera page. Omitted when the picker already sits in the camera. */
  onCamera?: () => void;
  /** Web fallback that opens the browser file chooser. */
  onChooseFiles?: () => void;
  /** Returns a message when the picked set is not valid; the picker stays open. */
  validate?: (assets: MediaAsset[]) => string | null;
};

const TABS: { key: TabKey; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'videos', label: 'Videos' },
  { key: 'photos', label: 'Photos' },
];

function mediaTypesFor(tab: TabKey): MediaLibrary.MediaTypeValue[] {
  if (tab === 'videos') return ['video'];
  if (tab === 'photos') return ['photo'];
  return ['photo', 'video'];
}

function formatBadge(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function toMediaAsset(asset: MediaLibrary.Asset): MediaAsset {
  return {
    id: asset.id,
    uri: asset.uri,
    type: asset.mediaType === 'video' ? 'video' : 'photo',
    width: asset.width || 1080,
    height: asset.height || 1920,
    duration: asset.mediaType === 'video' ? Math.max(0, asset.duration || 0) : 0,
    filename: asset.filename,
    creationTime: asset.creationTime,
    albumId: asset.albumId ?? null,
    thumbnail: null,
    isLog: false,
  };
}

/* Video frames: expo-image shows photos; videos need a frame from expo-video-thumbnails. */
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

function Thumb({ uri, type }: { uri: string; type: MediaKind }) {
  const [frame, setFrame] = useState<string | null>(() =>
    type === 'video' ? thumbCache.get(uri) ?? null : null
  );

  useEffect(() => {
    if (type !== 'video' || frame) return;
    let alive = true;
    void loadVideoThumb(uri).then((next) => {
      if (alive && next) setFrame(next);
    });
    return () => {
      alive = false;
    };
  }, [frame, type, uri]);

  if (type === 'video' && !frame) {
    return (
      <View style={[StyleSheet.absoluteFill, styles.thumbFallback]}>
        <Ionicons name="videocam" size={20} color={MUTED} />
      </View>
    );
  }
  return (
    <Image
      source={{ uri: type === 'video' ? frame ?? uri : uri }}
      style={StyleSheet.absoluteFill}
      contentFit="cover"
      cachePolicy="memory-disk"
      recyclingKey={uri}
    />
  );
}

function GridRowGap() {
  return <View style={styles.rowGap} />;
}

export default function MediaGalleryPicker({
  allowMultiple = true,
  storyMode = false,
  maxSelect = 10,
  onClose,
  onPick,
  onOpenDrafts,
  onChooseFiles,
  validate,
}: Props) {
  const insets = useSafeAreaInsets();
  const { width: winW } = useWindowDimensions();
  const isWeb = Platform.OS === 'web';
  const [permission, requestPermission, getPermission] = MediaLibrary.usePermissions({
    granularPermissions: ['photo', 'video'],
  });

  const [tab, setTab] = useState<TabKey>('all');
  const [albumId, setAlbumId] = useState('recents');
  const [foldersOpen, setFoldersOpen] = useState(false);
  const [albums, setAlbums] = useState<AlbumRow[]>([
    { id: 'recents', title: 'Recents', count: 0, coverUri: null, coverType: 'photo' },
  ]);
  const [assets, setAssets] = useState<MediaAsset[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [endCursor, setEndCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [multiSelect, setMultiSelect] = useState(false);
  const [selected, setSelected] = useState<MediaAsset[]>([]);
  const [reloadKey, setReloadKey] = useState(0);
  const { projects, failed: draftsFailed, retry: retryDrafts } = useProjects();

  const albumRequest = useRef(0);
  const gridRequest = useRef(0);
  const askedRef = useRef(false);

  const granted = Boolean(permission?.granted);
  const activeAlbum = albums.find((album) => album.id === albumId) ?? albums[0];
  const tileSize = Math.floor((winW - GRID_GAP * 2) / 3);
  const multiOn = allowMultiple && multiSelect;
  const draftsEnabled = Boolean(onOpenDrafts);

  useEffect(() => {
    return () => {
      albumRequest.current += 1;
      gridRequest.current += 1;
    };
  }, []);

  // Check access again when the user comes back from the phone settings.
  useEffect(() => {
    if (isWeb) return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void getPermission().then(() => setReloadKey((key) => key + 1)).catch(() => {});
    });
    return () => subscription.remove();
  }, [getPermission, isWeb]);

  // Ask for photo and video access once when the picker opens.
  useEffect(() => {
    if (isWeb || !permission || permission.granted || askedRef.current) return;
    if (!permission.canAskAgain) return;
    askedRef.current = true;
    void requestPermission().catch(() => {});
  }, [isWeb, permission, requestPermission]);

  /* --------------------------------- Folders -------------------------------- */

  const loadAlbums = useCallback(async () => {
    const request = ++albumRequest.current;
    try {
      const [recentPage, folderList] = await Promise.all([
        getGalleryAssets({
          first: 1,
          mediaType: ['photo', 'video'],
        }),
        MediaLibrary.getAlbumsAsync({ includeSmartAlbums: false }),
      ]);
      const first = recentPage.assets[0];
      const recents: AlbumRow = {
        id: 'recents',
        title: 'Recents',
        count: recentPage.totalCount ?? 0,
        coverUri: first?.uri ?? null,
        coverType: first?.mediaType === 'video' ? 'video' : 'photo',
      };
      const seen = new Set<string>(['recents']);
      const folders = await Promise.all(
        folderList.map(async (album): Promise<AlbumRow | null> => {
          const title = (album.title ?? '').trim();
          if (!title || seen.has(album.id) || /^recents?$/i.test(title)) return null;
          seen.add(album.id);
          try {
            // Only folders that have media are listed; this reads their cover and count.
            const page = await getGalleryAssets({
              album: album.id,
              first: 1,
              mediaType: ['photo', 'video'],
            });
            const cover = page.assets[0];
            if (!cover) return null;
            return {
              id: album.id,
              title,
              count: page.totalCount ?? album.assetCount ?? 0,
              coverUri: cover.uri,
              coverType: cover.mediaType === 'video' ? 'video' : 'photo',
            };
          } catch {
            return null;
          }
        })
      );
      if (request !== albumRequest.current) return;
      setAlbums([recents, ...folders.filter((row): row is AlbumRow => row !== null)]);
    } catch {
      // Recents stays available when the folder list cannot be read.
    }
  }, []);

  useEffect(() => {
    if (isWeb || !granted) return;
    void loadAlbums();
  }, [foldersOpen, granted, isWeb, loadAlbums, reloadKey]);

  /* ---------------------------------- Grid ---------------------------------- */

  useEffect(() => {
    if (isWeb) return;
    if (!granted) {
      gridRequest.current += 1;
      setAssets([]);
      setHasMore(false);
      setLoading(false);
      return;
    }
    const request = ++gridRequest.current;
    setLoading(true);
    setLoadingMore(false);
    setError(null);
    setNotice(null);
    setAssets([]);
    setEndCursor(null);
    setHasMore(false);
    void (async () => {
      try {
        const page = await getGalleryAssets({
          first: PAGE_SIZE,
          mediaType: mediaTypesFor(tab),
          ...(albumId !== 'recents' ? { album: albumId } : {}),
        });
        if (request !== gridRequest.current) return;
        setAssets(
          page.assets
            .filter((asset) => asset.mediaType === 'photo' || asset.mediaType === 'video')
            .map(toMediaAsset)
        );
        setEndCursor(page.endCursor ?? null);
        setHasMore(Boolean(page.hasNextPage && page.endCursor));
      } catch {
        if (request === gridRequest.current) setError('Could not read your photos and videos.');
      } finally {
        if (request === gridRequest.current) setLoading(false);
      }
    })();
  }, [albumId, granted, isWeb, reloadKey, tab]);

  const loadMore = useCallback(async () => {
    if (loading || loadingMore || !hasMore || !endCursor) return;
    const request = gridRequest.current;
    const cursor = endCursor;
    setLoadingMore(true);
    try {
      const page = await getGalleryAssets({
        first: PAGE_SIZE,
        after: cursor,
        mediaType: mediaTypesFor(tab),
        ...(albumId !== 'recents' ? { album: albumId } : {}),
      });
      if (request !== gridRequest.current) return;
      setAssets((previous) => {
        const seen = new Set(previous.map((item) => item.id));
        const next = page.assets
          .filter((asset) => asset.mediaType === 'photo' || asset.mediaType === 'video')
          .map(toMediaAsset)
          .filter((item) => !seen.has(item.id));
        return [...previous, ...next];
      });
      const nextCursor = page.endCursor ?? null;
      setEndCursor(nextCursor);
      setHasMore(Boolean(page.hasNextPage && nextCursor && nextCursor !== cursor));
    } catch {
      if (request === gridRequest.current) setHasMore(false);
    } finally {
      setLoadingMore(false);
    }
  }, [albumId, endCursor, hasMore, loading, loadingMore, tab]);

  /* -------------------------------- Selection ------------------------------- */

  const changeTab = (next: TabKey) => {
    if (next === tab) return;
    setTab(next);
    setSelected([]);
    setNotice(null);
  };

  const selectFolder = (id: string) => {
    setFoldersOpen(false);
    setNotice(null);
    if (id !== albumId) {
      setAlbumId(id);
      setSelected([]);
    }
  };

  const toggleMultiSelect = () => {
    setMultiSelect(!multiSelect);
    setSelected([]);
    setNotice(null);
  };

  const toggleSelect = (asset: MediaAsset) => {
    setNotice(null);
    if (selected.some((item) => item.id === asset.id)) {
      setSelected(selected.filter((item) => item.id !== asset.id));
      return;
    }
    if (selected.length >= maxSelect) {
      setNotice(`You can select up to ${maxSelect} photos and videos.`);
      return;
    }
    setSelected([...selected, asset]);
  };

  const finish = (picked: MediaAsset[]) => {
    if (picked.length === 0) return;
    const message = validate?.(picked) ?? null;
    if (message) {
      setNotice(message);
      return;
    }
    onPick(picked);
  };

  const orderOf = (id: string) => selected.findIndex((item) => item.id === id) + 1;

  const grid = galleryEntries(assets, projects, draftsEnabled && tab === 'all');

  /* --------------------------------- Render --------------------------------- */

  if (isWeb) {
    return (
      <View style={[styles.root, styles.center, { paddingTop: insets.top }]}>
        <StatusBar style="dark" />
        <Text style={styles.emptyText}>Choose photos and videos from your device.</Text>
        {onChooseFiles ? (
          <Pressable style={styles.permBtn} onPress={onChooseFiles} accessibilityRole="button" accessibilityLabel="Choose photos and videos">
            <Text style={styles.permBtnText}>Choose files</Text>
          </Pressable>
        ) : null}
        <Pressable style={styles.permBtn} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close gallery">
          <Text style={styles.permBtnText}>Close</Text>
        </Pressable>
      </View>
    );
  }

  if (!permission) {
    return (
      <View style={[styles.root, styles.center]}>
        <StatusBar style="dark" />
        <ActivityIndicator color={BLACK} />
      </View>
    );
  }

  if (!permission.granted && !(onOpenDrafts && (projects.length || draftsFailed))) {
    return (
      <View style={styles.root}>
        <StatusBar style="dark" />
        <View style={[styles.topBar, { paddingTop: insets.top + 4 }]}>
          <Pressable style={styles.iconBtn} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close gallery">
            <Ionicons name="close" size={28} color={BLACK} />
          </Pressable>
        </View>
        <View style={styles.permWrap}>
          <Ionicons name="images-outline" size={52} color={BLACK} />
          <Text style={styles.permTitle}>Allow access to photos and videos</Text>
          <Text style={styles.permText}>Esogram needs your photos and videos so you can pick media.</Text>
          <Pressable
            style={styles.permBtn}
            onPress={() => {
              if (permission.canAskAgain) void requestPermission().catch(() => {});
              else void Linking.openSettings();
            }}
            accessibilityRole="button"
            accessibilityLabel={permission.canAskAgain ? 'Allow access to photos and videos' : 'Open Settings'}>
            <Text style={styles.permBtnText}>{permission.canAskAgain ? 'Allow access' : 'Open Settings'}</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const bottomPad = Math.max(insets.bottom, 10);
  const hint =
    notice ?? (tab === 'photos' && allowMultiple ? `You can select up to ${maxSelect} photos` : null);

  return (
    <View style={styles.root}>
      <StatusBar style="dark" />

      {/* Top bar: close and the folder pill */}
      <View style={[styles.topBar, { paddingTop: insets.top + 4 }]}>
        <Pressable style={styles.iconBtn} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close gallery">
          <Ionicons name="close" size={28} color={BLACK} />
        </Pressable>
        <View style={styles.pillWrap}>
          <Pressable
            style={styles.pill}
            onPress={() => setFoldersOpen((open) => !open)}
            accessibilityRole="button"
            accessibilityLabel={`${activeAlbum?.title ?? 'Recents'}. ${foldersOpen ? 'Close folder list' : 'Change folder'}`}>
            <Text style={styles.pillText} numberOfLines={1}>{activeAlbum?.title ?? 'Recents'}</Text>
            <Ionicons name={foldersOpen ? 'chevron-up' : 'chevron-down'} size={18} color={BLACK} />
          </Pressable>
        </View>
        <View style={styles.iconBtn} />
      </View>

      {!permission.granted ? <Pressable style={styles.permBtn} accessibilityRole="button"
        onPress={() => { if (permission.canAskAgain) void requestPermission().catch(() => {}); else void Linking.openSettings(); }}>
        <Text style={styles.permBtnText}>Allow access to photos and videos</Text>
      </Pressable> : null}

      {permission.accessPrivileges === 'limited' ? (
        <LimitedGalleryAccess
          color={WHITE}
          onChange={() => { void getPermission().then(() => setReloadKey((key) => key + 1)).catch(() => {}); }}
        />
      ) : null}
      {foldersOpen ? (
        <FlatList
          data={albums}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ paddingTop: 8, paddingBottom: bottomPad + 12 }}
          showsVerticalScrollIndicator={false}
          renderItem={({ item }) => {
            const active = item.id === albumId;
            return (
              <Pressable
                style={styles.albumRow}
                onPress={() => selectFolder(item.id)}
                accessibilityRole="button"
                accessibilityLabel={`${item.title}, ${item.count} items`}
                accessibilityState={{ selected: active }}>
                <View style={styles.albumCover}>
                  {item.coverUri ? (
                    <Thumb uri={item.coverUri} type={item.coverType} />
                  ) : (
                    <View style={[StyleSheet.absoluteFill, styles.thumbFallback]}>
                      <Ionicons name="images-outline" size={24} color={MUTED} />
                    </View>
                  )}
                </View>
                <View style={styles.albumText}>
                  <Text style={styles.albumTitle} numberOfLines={1}>{item.title}</Text>
                  <Text style={styles.albumCount}>{item.count}</Text>
                </View>
                {active ? <Ionicons name="checkmark" size={22} color={BLACK} /> : null}
              </Pressable>
            );
          }}
        />
      ) : (
        <>
          {/* Tabs: All, Videos, Photos */}
          <View style={styles.tabs}>
            {TABS.map((item) => {
              const active = tab === item.key;
              return (
                <Pressable
                  key={item.key}
                  style={styles.tab}
                  onPress={() => changeTab(item.key)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={item.label}>
                  <Text style={[styles.tabText, active ? styles.tabTextActive : null]}>{item.label}</Text>
                  <View style={[styles.tabLine, active ? styles.tabLineActive : null]} />
                </Pressable>
              );
            })}
          </View>

          {draftsEnabled && tab === 'all' && draftsFailed ? <Pressable style={styles.hintWrap}
            accessibilityRole="button" onPress={retryDrafts}>
            <Text style={styles.hintText}>Could not load drafts. Tap to retry.</Text>
          </Pressable> : null}

          {hint ? (
            <View style={styles.hintWrap}>
              <Text style={styles.hintText}>{hint}</Text>
            </View>
          ) : null}

          <View style={styles.gridWrap}>
          <FlatList
            key={`${albumId}-${tab}`}
            data={grid}
            keyExtractor={(item) => item.kind === 'drafts' ? 'drafts' : `media:${item.media.id}`}
            numColumns={3}
            columnWrapperStyle={styles.gridRow}
            ItemSeparatorComponent={GridRowGap}
            contentContainerStyle={{ paddingBottom: allowMultiple ? 12 : bottomPad + 8, flexGrow: 1 }}
            showsVerticalScrollIndicator={false}
            onEndReached={() => void loadMore()}
            onEndReachedThreshold={0.6}
            renderItem={({ item }) => {
              if (item.kind === 'drafts') {
                return <DraftShortcutTile latest={item.latest} count={item.count} size={tileSize}
                  onPress={() => onOpenDrafts?.()} />;
              }
              const asset = item.media;
              const order = orderOf(asset.id);
              const badge = storyMode ? (asset.type === 'photo' ? '15s' : formatBadge(storyDuration(asset.type, asset.duration))) : asset.type === 'video' ? formatBadge(asset.duration) : null;
              const mediaLabel = `${asset.type === 'video' ? 'Video' : 'Photo'}${badge ? `, ${badge}` : ''}`;
              return (
                <Pressable
                  style={[styles.tile, { width: tileSize, height: tileSize }]}
                  onPress={() => (multiOn ? toggleSelect(asset) : finish([asset]))}
                  accessibilityRole="button"
                  accessibilityLabel={`${mediaLabel}${order ? `, selected ${order}` : ''}`}
                  accessibilityState={{ selected: order > 0 }}>
                  <Thumb uri={asset.uri} type={asset.type} />
                  {badge ? (
                    <Text style={styles.duration}>{badge}</Text>
                  ) : null}
                  {multiOn ? (
                    <View style={[styles.check, order > 0 ? styles.checkOn : null]}>
                      {order > 0 ? <Text style={styles.checkText}>{order}</Text> : null}
                    </View>
                  ) : null}
                </Pressable>
              );
            }}
            ListEmptyComponent={
              loading ? (
                <View style={styles.empty}>
                  <ActivityIndicator color={BLACK} />
                </View>
              ) : (
                <View style={styles.empty}>
                  <Ionicons
                    name={error ? 'cloud-offline-outline' : 'images-outline'}
                    size={40}
                    color={MUTED}
                  />
                  <Text style={styles.emptyText}>
                    {error ??
                      (tab === 'videos'
                        ? 'No videos found.'
                        : tab === 'photos'
                          ? 'No photos found.'
                          : 'No photos or videos found.')}
                  </Text>
                  {error ? (
                    <Pressable
                      style={styles.retryBtn}
                      onPress={() => setReloadKey((value) => value + 1)}
                      accessibilityRole="button"
                      accessibilityLabel="Try again">
                      <Text style={styles.retryText}>Try again</Text>
                    </Pressable>
                  ) : null}
                </View>
              )
            }
            ListFooterComponent={
              loadingMore ? (
                <View style={styles.more}>
                  <ActivityIndicator color={BLACK} />
                </View>
              ) : null
            }
          />
          {assets[0]?.creationTime != null && new Date(assets[0].creationTime).toDateString() === new Date().toDateString() ? <View pointerEvents="none" style={styles.todayBadge}><Text style={styles.todayText}>Today</Text></View> : null}
          </View>

          {allowMultiple ? (
            <View style={[styles.footer, { paddingBottom: bottomPad }]}>
              <Pressable
                style={styles.multiToggle}
                onPress={toggleMultiSelect}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: multiSelect }}
                accessibilityLabel="Select multiple">
                <Ionicons
                  name={multiSelect ? 'checkmark-circle' : 'ellipse-outline'}
                  size={28}
                  color={multiSelect ? BLACK : CIRCLE}
                />
                <Text style={styles.multiText}>Select multiple</Text>
              </Pressable>
              {multiOn && selected.length > 0 ? (
                <Pressable
                  style={styles.nextBtn}
                  onPress={() => finish(selected)}
                  accessibilityRole="button"
                  accessibilityLabel={`Next, ${selected.length} selected`}>
                  <Text style={styles.nextText}>Next ({selected.length})</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: WHITE,
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 12,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingBottom: 6,
    minHeight: 56,
  },
  iconBtn: {
    width: TOUCH,
    height: TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    height: 42,
    maxWidth: '90%',
    paddingHorizontal: 18,
    borderRadius: 999,
    backgroundColor: PILL,
  },
  pillText: {
    flexShrink: 1,
    color: BLACK,
    fontSize: 19,
    fontWeight: '700',
  },
  gridWrap: { flex: 1 },
  todayBadge: { position: 'absolute', top: 10, right: 20, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 22, backgroundColor: WHITE, elevation: 2 },
  todayText: { color: BLACK, fontSize: 14, fontWeight: '700' },
  tabs: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: 8,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    minHeight: TOUCH,
    paddingTop: 8,
  },
  tabText: {
    color: MUTED,
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 8,
  },
  tabTextActive: {
    color: BLACK,
    fontWeight: '700',
  },
  tabLine: {
    width: '80%',
    height: 3,
    borderRadius: 2,
    backgroundColor: 'transparent',
  },
  tabLineActive: {
    backgroundColor: BLACK,
  },
  hintWrap: {
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  hintText: {
    color: BLACK,
    fontSize: 18,
    fontWeight: '500',
    textAlign: 'center',
  },
  gridRow: {
    gap: GRID_GAP,
  },
  rowGap: {
    height: GRID_GAP,
  },
  tile: {
    overflow: 'hidden',
    backgroundColor: PLACEHOLDER,
  },
  thumbFallback: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: PLACEHOLDER,
  },
  duration: {
    position: 'absolute',
    right: 6,
    bottom: 5,
    color: WHITE,
    fontSize: 12,
    fontWeight: '600',
    textShadowColor: 'rgba(0, 0, 0, 0.7)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  check: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: WHITE,
    backgroundColor: 'rgba(0, 0, 0, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: {
    backgroundColor: WHITE,
  },
  checkText: {
    color: BLACK,
    fontSize: 13,
    fontWeight: '800',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: DIVIDER,
    backgroundColor: WHITE,
  },
  multiToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: TOUCH,
    flexShrink: 1,
  },
  multiText: {
    color: BLACK,
    fontSize: 18,
    fontWeight: '500',
  },
  nextBtn: {
    minHeight: TOUCH,
    paddingHorizontal: 22,
    marginVertical: 4,
    borderRadius: 999,
    backgroundColor: BLACK,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nextText: {
    color: WHITE,
    fontSize: 15,
    fontWeight: '700',
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 32,
    paddingVertical: 60,
  },
  emptyText: {
    color: MUTED,
    fontSize: 15,
    textAlign: 'center',
  },
  retryBtn: {
    minHeight: TOUCH,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryText: {
    color: BLACK,
    fontSize: 15,
    fontWeight: '700',
  },
  more: {
    paddingVertical: 18,
    alignItems: 'center',
  },
  albumRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    minHeight: 86,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  albumCover: {
    width: 66,
    height: 66,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: PLACEHOLDER,
  },
  albumText: {
    flex: 1,
  },
  albumTitle: {
    color: BLACK,
    fontSize: 19,
    fontWeight: '700',
  },
  albumCount: {
    color: MUTED,
    fontSize: 16,
    marginTop: 3,
  },
  permWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingHorizontal: 32,
  },
  permTitle: {
    color: BLACK,
    fontSize: 20,
    fontWeight: '800',
    textAlign: 'center',
  },
  permText: {
    color: MUTED,
    fontSize: 15,
    lineHeight: 21,
    textAlign: 'center',
  },
  permBtn: {
    marginTop: 8,
    minHeight: TOUCH,
    paddingHorizontal: 24,
    borderRadius: 999,
    backgroundColor: BLACK,
    alignItems: 'center',
    justifyContent: 'center',
  },
  permBtnText: {
    color: WHITE,
    fontSize: 15,
    fontWeight: '700',
  },
});
