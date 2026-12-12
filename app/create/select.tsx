/**
 * Select step — /create/select (esogram://create/select)
 *
 * Gallery  : photos from expo-media-library, 4 across, multi-select up to 10
 * Photo    : expo-camera still capture, then Retake / Use photo
 * Video    : expo-camera recording, up to 60s, then Retake / Use video
 * Albums   : the recent dropdown lists real albums from the device
 * Next     -> /create/edit (selection is stored in createStore)
 */
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as MediaLibrary from 'expo-media-library';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, Image, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { CameraCapture } from '@/components/create/CameraCapture';
import { CreateHeader, PermissionScreen } from '@/components/create/ui';
import { PrimaryButton, Sheet } from '@/components/profile/ui';
import { useCreateStore, type CreateMedia } from '@/store/createStore';
import { go, goBack } from '@/utils/navigation';

type Stage = 'gallery' | 'photo' | 'video';
type GalleryAsset = { id: string; uri: string; width: number; height: number };

/** Items per library page, and the most this grid loads in one visit. */
const PAGE_SIZE = 200;
const MAX_LIBRARY = 3000;

export default function CreateSelectScreen() {
  const theme = useTheme();
  const { width, gutter } = useLayout();
  const setMedia = useCreateStore((state) => state.setMedia);
  const setKind = useCreateStore((state) => state.setKind);

  const [stage, setStage] = useState<Stage>('gallery');
  const [assets, setAssets] = useState<GalleryAsset[]>([]);
  const [albums, setAlbums] = useState<{ id: string; title: string }[]>([]);
  const [albumId, setAlbumId] = useState<string | null>(null);
  const [albumSheet, setAlbumSheet] = useState(false);
  const [permission, requestPermission] = MediaLibrary.usePermissions();
  const [multi, setMulti] = useState(false);
  const [selected, setSelected] = useState<GalleryAsset[]>([]);
  const [captured, setCaptured] = useState<CreateMedia | null>(null);
  const [error, setError] = useState('');

  const loadAssets = useCallback(
    async (album?: string | null) => {
      if (Platform.OS === 'web') return;
      try {
        // expo-media-library answers one page at a time. Keep asking until the
        // album ends, so the grid holds every photo and not only the newest.
        const options = {
          first: PAGE_SIZE,
          mediaType: ['photo'] as MediaLibrary.MediaTypeValue[],
          sortBy: ['creationTime'] as MediaLibrary.SortByValue[],
          ...(album ? { album } : {}),
        };
        const first = await MediaLibrary.getAssetsAsync(options);
        let rows = first.assets;
        let cursor = first.endCursor;
        let more = first.hasNextPage;
        while (more && cursor && rows.length < MAX_LIBRARY) {
          const page = await MediaLibrary.getAssetsAsync({ ...options, after: cursor });
          rows = [...rows, ...page.assets];
          more = Boolean(page.hasNextPage && page.endCursor !== cursor);
          cursor = page.endCursor;
        }
        setAssets(rows.map((asset) => ({ id: asset.id, uri: asset.uri, width: asset.width, height: asset.height })));
      } catch {
        setError('Could not read the photo library.');
      }
    },
    []
  );

  // Requests access once per visit and loads the grid when it is granted.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    void (async () => {
      const granted = permission?.granted ? true : (await requestPermission()).granted;
      if (!granted) return;
      await loadAssets(albumId);
      try {
        const list = await MediaLibrary.getAlbumsAsync({ includeSmartAlbums: true });
        setAlbums(list.map((album) => ({ id: album.id, title: album.title })));
      } catch {
        setAlbums([]);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [permission?.granted]);

  // The picker is one step in a longer flow: a return trip keeps the selection.
  useFocusEffect(
    useCallback(() => {
      setCaptured(null);
    }, [])
  );

  const pickFromSystem = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: multi ? 10 : 1,
      quality: 0.85,
    });
    if (result.canceled) return;
    const picked = result.assets.map((asset) => ({
      id: asset.assetId ?? asset.uri,
      uri: asset.uri,
      width: asset.width,
      height: asset.height,
    }));
    setSelected(multi ? picked.slice(0, 10) : picked.slice(0, 1));
  };

  const toggleAsset = (asset: GalleryAsset) => {
    setSelected((list) => {
      const exists = list.some((item) => item.id === asset.id);
      if (exists) return list.filter((item) => item.id !== asset.id);
      if (!multi) return [asset];
      if (list.length >= 10) return list;
      return [...list, asset];
    });
  };

  const next = () => {
    const chosen = selected.length
      ? selected
      : captured
        ? [captured]
        : [];
    if (!chosen.length) {
      setError('Select at least one photo.');
      return;
    }
    setKind('post');
    setMedia(
      chosen.map((item) => ({
        uri: item.uri,
        type: 'image' as const,
        width: item.width,
        height: item.height,
      }))
    );
    go('/create/edit');
  };

  const openSettingsMessage =
    Platform.OS === 'web'
      ? 'The browser picker is used on web.'
      : 'Allow photo access to show your gallery.';

  if (stage === 'photo' || stage === 'video') {
    return (
      <SafeAreaView style={styles.blackScreen} edges={['top']}>
        <CreateHeader
          title={stage === 'photo' ? 'Photo' : 'Video'}
          onClose={() => setStage('gallery')}
          right={
            captured ? (
              <Pressable onPress={next} style={styles.headerAction} accessibilityRole="button">
                <Text style={styles.headerActionText}>Use</Text>
              </Pressable>
            ) : null
          }
        />
        {captured ? (
          <View style={styles.capturePreview}>
            {captured.type === 'image' ? (
              <Image source={{ uri: captured.uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
            ) : (
              <View style={styles.videoFallback}>
                <Ionicons name="videocam" size={48} color="#FFFFFF" />
                <Text style={styles.videoText}>Video recorded</Text>
              </View>
            )}
            <View style={styles.captureActions}>
              <Pressable
                onPress={() => setCaptured(null)}
                style={styles.captureButton}
                accessibilityRole="button"
                accessibilityLabel="Retake">
                <Text style={styles.captureButtonText}>Retake</Text>
              </Pressable>
              <Pressable onPress={next} style={styles.captureButton} accessibilityRole="button">
                <Text style={styles.captureButtonText}>Use {captured.type === 'video' ? 'video' : 'photo'}</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <CameraCapture
            mode={stage === 'photo' ? 'photo' : 'video'}
            maxDuration={60}
            onCapture={(media) => {
              setCaptured(media);
              setError('');
            }}
          />
        )}
      </SafeAreaView>
    );
  }

  // Web has no media-library API: the system picker replaces the grid.
  if (Platform.OS === 'web') {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
        <CreateHeader title="New Post" onClose={() => goBack('/profile')} />
        <View style={styles.webWrap}>
          <Ionicons name="images-outline" size={54} color={theme.textMuted} />
          <Text style={[styles.webText, { color: theme.textMuted }]}>{openSettingsMessage}</Text>
          <PrimaryButton label="Choose photos" onPress={() => void pickFromSystem()} />
          <View style={{ height: 8 }} />
          <PrimaryButton label="Open camera" variant="secondary" onPress={() => setStage('photo')} />
          {selected.length ? (
            <Text style={[styles.webText, { color: theme.text }]}>{selected.length} selected</Text>
          ) : null}
          <View style={{ height: 8 }} />
          <PrimaryButton label="Next" onPress={next} disabled={!selected.length} />
        </View>
      </SafeAreaView>
    );
  }

  if (permission && !permission.granted) {
    return (
      <PermissionScreen
        title="Photo access is off"
        body="Allow photo access to pick a photo for your post."
        onRequest={() => void requestPermission()}
      />
    );
  }

  const tile = Math.floor((width - gutter * 2) / 4);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <CreateHeader
        title="New Post"
        onClose={() => goBack('/profile')}
        right={
          <Pressable
            onPress={next}
            disabled={!selected.length && !captured}
            style={styles.headerAction}
            accessibilityRole="button"
            accessibilityLabel="Next">
            <Text style={[styles.headerActionText, { color: selected.length ? theme.accent : theme.textMuted }]}>
              Next
            </Text>
          </Pressable>
        }
      />

      {/* Mode tabs */}
      <View style={[styles.tabs, { borderColor: theme.border }]}>
        {(['gallery', 'photo', 'video'] as Stage[]).map((item) => (
          <Pressable
            key={item}
            onPress={() => {
              setStage(item);
              setCaptured(null);
            }}
            style={styles.tab}
            accessibilityRole="tab"
            accessibilityState={{ selected: stage === item }}>
            <Text style={[styles.tabText, { color: stage === item ? theme.text : theme.textMuted }]}>
              {item === 'gallery' ? 'Gallery' : item === 'photo' ? 'Photo' : 'Video'}
            </Text>
          </Pressable>
        ))}
      </View>

      {/* Preview of the current selection */}
      <View style={{ width, height: width * 0.72, backgroundColor: '#000000' }}>
        {selected[0] ? (
          <Pressable
            onPress={() => go('/create/edit')}
            accessibilityRole="button"
            accessibilityLabel="Open crop and zoom editor">
            <Image source={{ uri: selected[0].uri }} style={{ width, height: width * 0.72 }} resizeMode="cover" />
          </Pressable>
        ) : (
          <View style={styles.previewEmpty}>
            <Ionicons name="image-outline" size={44} color="#FFFFFF" />
            <Text style={styles.previewText}>Select a photo</Text>
          </View>
        )}
        <View style={styles.previewBadges}>
          <Pressable
            onPress={() => {
              setMulti((value) => !value);
              if (multi) setSelected((list) => list.slice(0, 1));
            }}
            style={[styles.badge, { backgroundColor: multi ? theme.accent : 'rgba(0,0,0,0.5)' }]}
            accessibilityRole="switch"
            accessibilityLabel="Select multiple"
            accessibilityState={{ checked: multi }}>
            <Ionicons name="copy-outline" size={18} color="#FFFFFF" />
          </Pressable>
          <Pressable
            onPress={() => setAlbumSheet(true)}
            style={styles.badge}
            accessibilityRole="button"
            accessibilityLabel="Choose album">
            <Ionicons name="chevron-down" size={18} color="#FFFFFF" />
            <Text style={styles.badgeText}>{albums.find((album) => album.id === albumId)?.title ?? 'Recent'}</Text>
          </Pressable>
        </View>
      </View>

      {/* Grid */}
      <FlatList
        data={assets}
        keyExtractor={(item) => item.id}
        numColumns={4}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingHorizontal: gutter, paddingBottom: 90 }}
        renderItem={({ item }) => {
          const order = selected.findIndex((chosen) => chosen.id === item.id);
          return (
            <Pressable
              onPress={() => toggleAsset(item)}
              style={{ width: tile, height: tile, padding: 1 }}
              accessibilityRole="button"
              accessibilityLabel={order >= 0 ? `Selected photo ${order + 1}` : 'Photo'}>
              <Image source={{ uri: item.uri }} style={styles.tile} />
              {order >= 0 ? (
                <View style={[styles.orderBadge, { backgroundColor: theme.accent }]}>
                  <Text style={styles.orderText}>{order + 1}</Text>
                </View>
              ) : null}
            </Pressable>
          );
        }}
        ListEmptyComponent={
          <View style={styles.listEmpty}>
            <Text style={{ color: theme.textMuted }}>{error || 'No photos found in this album.'}</Text>
            <PrimaryButton label="Open system picker" variant="secondary" onPress={() => void pickFromSystem()} />
          </View>
        }
      />

      {error ? (
        <Text style={[styles.error, { color: theme.danger }]} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}

      <View style={[styles.bottomBar, { backgroundColor: theme.background, borderTopColor: theme.border }]}>
        <Text style={{ color: theme.textMuted, fontSize: 12 }}>
          {multi ? `Select up to 10 · ${selected.length} selected` : '1 photo'}
        </Text>
        <PrimaryButton label="Next" onPress={next} disabled={!selected.length} compact />
      </View>

      <Sheet
        visible={albumSheet}
        onClose={() => setAlbumSheet(false)}
        title="Albums">
        <Pressable
          onPress={() => {
            setAlbumId(null);
            setAlbumSheet(false);
            void loadAssets(null);
          }}
          style={styles.albumRow}
          accessibilityRole="button">
          <Text style={{ color: theme.text, fontSize: 15 }}>Recent</Text>
          {albumId === null ? <Ionicons name="checkmark" size={20} color={theme.accent} /> : null}
        </Pressable>
        {albums.map((album) => (
          <Pressable
            key={album.id}
            onPress={() => {
              setAlbumId(album.id);
              setAlbumSheet(false);
              void loadAssets(album.id);
            }}
            style={styles.albumRow}
            accessibilityRole="button">
            <Text style={{ color: theme.text, fontSize: 15 }}>{album.title}</Text>
            {albumId === album.id ? <Ionicons name="checkmark" size={20} color={theme.accent} /> : null}
          </Pressable>
        ))}
      </Sheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  blackScreen: { flex: 1, backgroundColor: '#000000' },
  headerAction: { paddingHorizontal: 14, paddingVertical: 10 },
  headerActionText: { fontSize: 15, fontWeight: '700' },
  tabs: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 12 },
  tabText: { fontSize: 13, fontWeight: '700' },
  previewEmpty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6 },
  previewText: { color: '#FFFFFF', fontSize: 13 },
  previewBadges: { position: 'absolute', left: 10, right: 10, bottom: 10, flexDirection: 'row', justifyContent: 'space-between' },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(0,0,0,0.5)',
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  badgeText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
  tile: { width: '100%', height: '100%' },
  orderBadge: {
    position: 'absolute',
    top: 5,
    right: 5,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  orderText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  listEmpty: { paddingVertical: 28, alignItems: 'center', gap: 12 },
  error: { position: 'absolute', bottom: 64, left: 16, right: 16, fontSize: 12, textAlign: 'center' },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  albumRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
  },
  capturePreview: { flex: 1, backgroundColor: '#000000' },
  videoFallback: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  videoText: { color: '#FFFFFF', fontSize: 14 },
  captureActions: {
    position: 'absolute',
    bottom: 36,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 12,
  },
  captureButton: {
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 22,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  captureButtonText: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
  webWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 28 },
  webText: { fontSize: 14, textAlign: 'center' },
});
