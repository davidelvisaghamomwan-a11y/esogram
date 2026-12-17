/**
 * StickerVisual — draws one Reel sticker with the exact Sticker colors.
 * Used on the Stickers page preview, ReelEditor preview and the editor bars.
 */
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { Image, StyleSheet, Text, View } from 'react-native';
import { SMILEY_COLOR, stickerMeta, stickerSummary, type ReelStickerItem } from '@/lib/reelStickers';
import { fonts2026 } from '../../theme/fonts2026';

type Props = {
  item: ReelStickerItem;
  /** Optional compact mode for the editor timeline bars. */
  compact?: boolean;
};

export default function StickerVisual({ item, compact = false }: Props) {
  if (item.type === 'smiley') {
    return (
      <View style={[styles.smiley, compact ? styles.compact : null]}>
        <Ionicons name="happy" size={compact ? 16 : 30} color="#000000" />
      </View>
    );
  }
  if (item.type === 'gif' && item.data.giphyUrl) {
    return (
      <View style={[styles.card, { backgroundColor: '#000000' }, compact ? styles.compact : null]}>
        <Image source={{ uri: item.data.giphyUrl }} style={styles.gifImage} resizeMode="cover" />
      </View>
    );
  }
  const meta = stickerMeta(item.type);
  const label = stickerSummary(item);
  const darkText = item.type === 'quiz';
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: meta.color },
        compact ? styles.compact : null,
      ]}>
      <MaterialCommunityIcons
        name={meta.icon}
        size={compact ? 14 : 16}
        color={darkText ? '#000000' : '#FFFFFF'}
      />
      <Text
        numberOfLines={1}
        style={[
          styles.cardText,
          compact ? styles.compactText : null,
          { color: darkText ? '#000000' : '#FFFFFF' },
        ]}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 12,
    maxWidth: 220,
  },
  cardText: {
    fontSize: 14,
    fontFamily: fonts2026.sansSemiBold,
  },
  smiley: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: SMILEY_COLOR,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compact: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 7,
    maxWidth: 120,
    gap: 3,
  },
  compactText: {
    fontSize: 10,
  },
  gifImage: {
    width: 74,
    height: 54,
    borderRadius: 8,
  },
});
