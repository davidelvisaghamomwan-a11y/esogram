/**
 * The gift tiles: three columns, an emoji, a name and the price.
 *
 * One grid serves the Reels sheet and the feed/profile sheet, so a gift looks
 * the same everywhere. A chosen tile takes the blue border and the blue check,
 * which is what makes the Send Gift button active.
 */
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/lib/theme';
import type { GiftItem } from '@/data/mockGifts';

export function GiftTiles({
  items,
  selectedId,
  onPick,
  tileWidth,
}: {
  items: GiftItem[];
  selectedId: string | null;
  onPick: (item: GiftItem) => void;
  /** Width of one tile, so the three columns fit the sheet. */
  tileWidth: number;
}) {
  const theme = useTheme();
  return (
    <View style={styles.grid}>
      {items.map((item) => {
        const on = selectedId === item.id;
        return (
          <Pressable
            key={item.id}
            onPress={() => onPick(item)}
            style={[
              styles.tile,
              {
                width: tileWidth,
                backgroundColor: theme.surface,
                borderColor: on ? theme.accent : 'transparent',
              },
            ]}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${item.name}, ${item.priceCoins} coins`}>
            {on ? (
              <View style={[styles.check, { backgroundColor: theme.accent }]}>
                <Ionicons name="checkmark" size={13} color={theme.onAccent} />
              </View>
            ) : null}
            <Text style={styles.emoji}>{item.emoji}</Text>
            <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
              {item.name}
            </Text>
            <Text style={[styles.price, { color: theme.textMuted }]}>{item.priceCoins}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingHorizontal: 20 },
  tile: {
    minHeight: 100,
    borderRadius: 14,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    gap: 4,
  },
  check: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emoji: { fontSize: 34 },
  name: { fontSize: 16, fontWeight: '700' },
  price: { fontSize: 13 },
});
