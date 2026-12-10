/**
 * AlbumSheet — the albums list, as a bottom sheet and as a plain list.
 *
 * `AlbumList` is the rows: cover, name, count and a blue check on the active
 * album. The pickers open it in a slide-up sheet; `/create/albums` renders the
 * same rows on a full screen so the deep link has a real destination.
 *
 * Tapping a row filters the grid, closes the sheet and renames the albums row
 * ("Recents" -> "Screenshots"), like Instagram.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { PickerAlbum } from '@/lib/mediaPickerData';
import { PICKER_BLUE, type PickerTokens } from '@/lib/mediaPickerTheme';

type ListProps = {
  albums: PickerAlbum[];
  selectedAlbumId: string | null;
  tokens: PickerTokens;
  onSelect: (album: PickerAlbum) => void;
};

export function AlbumList({ albums, selectedAlbumId, tokens, onSelect }: ListProps) {
  return (
    <View>
      {albums.map((album) => {
        const active = album.id === selectedAlbumId;
        return (
          <Pressable
            key={album.id}
            onPress={() => onSelect(album)}
            style={[styles.row, { borderColor: tokens.border }]}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            accessibilityLabel={`${album.title}, ${album.count} items`}>
            {album.cover ? (
              <Image source={{ uri: album.cover }} style={styles.cover} resizeMode="cover" />
            ) : (
              <View style={[styles.cover, styles.coverEmpty, { backgroundColor: tokens.surface }]}>
                <Ionicons name="images-outline" size={18} color={tokens.muted} />
              </View>
            )}
            <View style={styles.rowText}>
              <Text style={[styles.name, { color: tokens.text }]} numberOfLines={1}>
                {album.title}
              </Text>
              <Text style={[styles.count, { color: tokens.muted }]}>{album.count}</Text>
            </View>
            {active ? <Ionicons name="checkmark" size={20} color={PICKER_BLUE} /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

type SheetProps = ListProps & {
  visible: boolean;
  onClose: () => void;
};

export function AlbumSheet({ visible, onClose, albums, selectedAlbumId, tokens, onSelect }: SheetProps) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close albums" />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: tokens.dark ? '#1C1C1E' : '#FFFFFF',
              borderColor: tokens.border,
              paddingBottom: insets.bottom + 10,
            },
          ]}>
          <View style={[styles.handle, { backgroundColor: tokens.border }]} />
          <View style={styles.sheetHeader}>
            <Text style={[styles.sheetTitle, { color: tokens.text }]}>Albums</Text>
            <Pressable onPress={onClose} style={styles.close} accessibilityRole="button" accessibilityLabel="Close">
              <Ionicons name="close" size={20} color={tokens.text} />
            </Pressable>
          </View>
          <ScrollView showsVerticalScrollIndicator={false} style={styles.scroll}>
            <AlbumList albums={albums} selectedAlbumId={selectedAlbumId} tokens={tokens} onSelect={onSelect} />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' },
  backdrop: { ...StyleSheet.absoluteFillObject },
  sheet: {
    maxHeight: '70%',
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
    paddingHorizontal: 16,
  },
  handle: { alignSelf: 'center', width: 38, height: 4, borderRadius: 2, marginBottom: 8 },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 4 },
  sheetTitle: { fontSize: 16, fontWeight: '700' },
  close: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  scroll: { marginTop: 4 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 56,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  cover: { width: 40, height: 40, borderRadius: 4, backgroundColor: '#262626' },
  coverEmpty: { alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1 },
  name: { fontSize: 15, fontWeight: '600' },
  count: { fontSize: 12, marginTop: 1 },
});
