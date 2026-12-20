/** Album picker shown under the "New Reel" title. */
import { Ionicons } from '@expo/vector-icons';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { colors, radius } from '../theme';

export type GalleryAlbum = {
  id: string;
  title: string;
  count: number;
  cover: string | null;
};

type Props = {
  visible: boolean;
  albums: GalleryAlbum[];
  selectedAlbumId: string;
  topOffset: number;
  onSelect: (id: string) => void;
  onClose: () => void;
};

export function AlbumDropdown({ visible, albums, selectedAlbumId, topOffset, onSelect, onClose }: Props) {
  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close album list" />
      <View style={[styles.panel, { top: topOffset }]}>
        <Text style={styles.heading}>Albums</Text>
        <ScrollView bounces={false}>
          {albums.map((album) => {
            const active = album.id === selectedAlbumId;
            return (
              <Pressable
                key={album.id}
                style={styles.row}
                onPress={() => onSelect(album.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}>
                <View style={styles.rowText}>
                  <Text style={[styles.title, active ? styles.titleActive : null]} numberOfLines={1}>
                    {album.title}
                  </Text>
                  <Text style={styles.count}>{album.count} items</Text>
                </View>
                {active ? <Ionicons name="checkmark" size={18} color={colors.primary} /> : null}
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.scrim,
  },
  panel: {
    position: 'absolute',
    alignSelf: 'center',
    width: 260,
    maxHeight: 320,
    backgroundColor: colors.card,
    borderRadius: radius.md,
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  heading: {
    color: colors.secondary,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  rowText: {
    flex: 1,
  },
  title: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '600',
  },
  titleActive: {
    color: colors.primary,
  },
  count: {
    color: colors.secondary,
    fontSize: 12,
    marginTop: 2,
  },
});
