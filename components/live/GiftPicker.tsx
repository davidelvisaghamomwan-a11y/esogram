/**
 * The four gifts, as a grid.
 *
 * Used twice: inside the Gifts sheet on the watch screen, and on the
 * deep-linkable `/live/:liveId/gifts` screen. One component, so the prices and
 * the emoji can never differ between the two.
 */
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { GIFTS, LIVE, type Gift } from '@/lib/mockLive';

export function GiftPicker({
  onSelect,
  disabled = false,
  balance,
}: {
  onSelect: (gift: Gift) => void;
  disabled?: boolean;
  /** Fake coin balance, shown above the grid. */
  balance?: number;
}) {
  return (
    <View>
      {typeof balance === 'number' ? (
        <View style={styles.balanceRow}>
          <Text style={styles.balanceLabel}>Balance</Text>
          <Text style={styles.balanceValue}>{balance} coins</Text>
        </View>
      ) : null}
      <View style={styles.grid}>
        {GIFTS.map((gift) => (
          <Pressable
            key={gift.id}
            onPress={() => onSelect(gift)}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityLabel={`Send ${gift.name}, ${gift.price} coins`}
            style={({ pressed }) => [
              styles.tile,
              { opacity: disabled ? 0.4 : pressed ? 0.7 : 1 },
            ]}>
            <Text style={styles.emoji}>{gift.emoji}</Text>
            <Text style={styles.name}>{gift.name}</Text>
            <Text style={styles.price}>{gift.price} coins</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  balanceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: 12,
  },
  balanceLabel: { color: LIVE.muted, fontSize: 13 },
  balanceValue: { color: LIVE.text, fontSize: 13, fontWeight: '700' },
  grid: { flexDirection: 'row', gap: 10 },
  tile: {
    flex: 1,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: LIVE.border,
    backgroundColor: 'rgba(255,255,255,0.06)',
    paddingVertical: 14,
    alignItems: 'center',
    gap: 4,
    minHeight: 96,
    justifyContent: 'center',
  },
  emoji: { fontSize: 30 },
  name: { color: LIVE.text, fontSize: 13, fontWeight: '600' },
  price: { color: LIVE.muted, fontSize: 12 },
});
