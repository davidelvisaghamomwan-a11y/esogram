/**
 * Albums — /create/albums (esogram://create/albums).
 *
 * The full-screen form of the albums sheet. The pickers open the sheet, but the
 * deep link needs a real screen, so this route lists the same rows.
 *
 * Tapping an album sets it on the picker store and returns to the picker for the
 * current mode; the albums row then shows the album name and the grid filters.
 */
import { Ionicons } from '@expo/vector-icons';
import * as MediaLibrary from 'expo-media-library';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AlbumList } from '@/components/AlbumSheet';
import { PrimaryButton } from '@/components/profile/ui';
import type { PickerAlbum } from '@/lib/mediaPickerData';
import { PICKER_TOKENS } from '@/lib/mediaPickerTheme';
import { MOCK_ALBUMS } from '@/lib/mockMedia';
import { useMediaPickerStore } from '@/store/mediaPickerStore';
import { goBack, goReplace } from '@/utils/navigation';
import { pickerPathForKind } from '@/utils/mediaPickerDeepLink';

export default function CreateAlbumsScreen() {
  const kind = useMediaPickerStore((state) => state.kind);
  const albums = useMediaPickerStore((state) => state.albums);
  const setAlbums = useMediaPickerStore((state) => state.setAlbums);
  const selectedAlbumId = useMediaPickerStore((state) => state.selectedAlbumId);
  const setAlbum = useMediaPickerStore((state) => state.setAlbum);
  const tokens = PICKER_TOKENS[kind];

  const [loading, setLoading] = useState(true);
  const [permission, requestPermission] = MediaLibrary.usePermissions({
    granularPermissions: ['photo', 'video'],
  });

  useEffect(() => {
    let alive = true;
    void (async () => {
      if (Platform.OS === 'web') {
        setAlbums(MOCK_ALBUMS);
        setLoading(false);
        return;
      }
      try {
        const status = permission?.granted ? permission : await requestPermission();
        if (!status?.granted) {
          // A denied permission still shows the Recents row; the picker asks.
          if (alive) setAlbums([{ id: 'recents', title: 'Recents', count: 0 }]);
          return;
        }
        const list = await MediaLibrary.getAlbumsAsync({ includeSmartAlbums: true });
        if (!alive) return;
        setAlbums([
          { id: 'recents', title: 'Recents', count: 0 },
          ...list.map((album) => ({ id: album.id, title: album.title, count: album.assetCount ?? 0 })),
        ]);
      } catch {
        if (alive) setAlbums([{ id: 'recents', title: 'Recents', count: 0 }]);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
    // `permission` is read, but its object changes every render; the granted
    // flag is the part that matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [permission?.granted, requestPermission, setAlbums]);

  const choose = (album: PickerAlbum) => {
    setAlbum(album.id === 'recents' ? null : album.id, album.title);
    goReplace(pickerPathForKind(kind));
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: tokens.background }]} edges={['top']}>
      <View style={styles.header}>
        <Pressable
          onPress={() => goBack(pickerPathForKind(kind))}
          style={styles.headerSide}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={tokens.text} />
        </Pressable>
        <Text style={[styles.title, { color: tokens.text }]}>Albums</Text>
        <View style={styles.headerSide} />
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={tokens.text} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}>
          <AlbumList albums={albums} selectedAlbumId={selectedAlbumId} tokens={tokens} onSelect={choose} />
          {permission && !permission.granted && Platform.OS !== 'web' ? (
            <View style={styles.permission}>
              <Text style={[styles.permissionText, { color: tokens.muted }]}>
                Allow photo access to list the albums on this phone.
              </Text>
              <PrimaryButton label="Allow access" onPress={() => void requestPermission().catch(() => setAlbums([{ id: 'recents', title: 'Recents', count: 0 }]))} compact />
            </View>
          ) : null}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', height: 50, paddingHorizontal: 4 },
  headerSide: { width: 64, height: 50, alignItems: 'flex-start', justifyContent: 'center', paddingHorizontal: 8 },
  title: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '700' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  permission: { gap: 10, paddingTop: 24 },
  permissionText: { fontSize: 13, lineHeight: 19 },
});
