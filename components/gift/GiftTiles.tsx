/**
 * The 4x2 TikTok-style gift tiles: crisp icon, name, gold coin price, and an
 * inline Send pill on the selected tile.
 *
 * Shared by the Reels sheet, the Live sheet, and the feed/profile sheet so a
 * gift looks identical everywhere.
 */
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useTheme } from '@/lib/theme';
import type { GiftItem } from '@/data/mockGifts';

export function CoinBadge({ size = 14 }: { size?: number }) {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.coin,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: theme.giftAccent,
        },
      ]}>
      <Ionicons name="star" size={Math.max(8, Math.round(size * 0.56))} color={theme.giftSurface} />
    </View>
  );
}

export function GiftTiles({
  items,
  selectedId,
  onPick,
  onSendSelected,
  tileWidth,
  disabled = false,
  sending = false,
}: {
  items: GiftItem[];
  selectedId: string | null;
  onPick: (item: GiftItem) => void;
  onSendSelected?: (item: GiftItem) => void;
  /** Width of one tile, so four columns fit the sheet evenly. */
  tileWidth: number;
  disabled?: boolean;
  sending?: boolean;
}) {
  const theme = useTheme();
  const selectedBg = theme.isDark ? theme.elevated : theme.surfaceAlt;

  return (
    <View style={styles.grid}>
      {items.map((item) => {
        const on = selectedId === item.id;
        return (
          <View
            key={item.id}
            style={[
              styles.tileShell,
              {
                width: tileWidth,
                backgroundColor: on ? selectedBg : 'transparent',
                borderColor: on ? theme.giftSend : 'transparent',
              },
            ]}>
            <Pressable
              onPress={() => onPick(item)}
              disabled={disabled || sending}
              style={styles.tileBody}
              accessibilityRole="button"
              accessibilityState={{ selected: on, disabled: disabled || sending }}
              accessibilityLabel={`${item.name}, ${item.priceCoins} coins`}>
              <Text style={styles.emoji}>{item.emoji}</Text>
              <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
                {item.name}
              </Text>
              <View style={styles.priceRow}>
                <CoinBadge size={13} />
                <Text style={[styles.price, { color: theme.textMuted }]}>
                  {item.priceCoins}
                </Text>
              </View>
            </Pressable>

            {on && onSendSelected ? (
              <Pressable
                onPress={() => onSendSelected(item)}
                disabled={disabled || sending}
                style={[
                  styles.inlineSend,
                  { backgroundColor: disabled ? theme.surfaceAlt : theme.giftSend },
                ]}
                accessibilityRole="button"
                accessibilityState={{ disabled: disabled || sending }}
                accessibilityLabel={`Send ${item.name}, ${item.priceCoins} coins`}>
                <Text
                  style={[
                    styles.inlineSendText,
                    { color: disabled ? theme.textMuted : theme.onAccent },
                  ]}>
                  {sending ? '...' : 'Send'}
                </Text>
              </Pressable>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  coin: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 16,
  },
  tileShell: {
    minHeight: 112,
    borderRadius: 12,
    borderWidth: 1.5,
    overflow: 'hidden',
    justifyContent: 'space-between',
  },
  tileBody: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 8,
    paddingBottom: 6,
    paddingHorizontal: 4,
    gap: 3,
  },
  emoji: { fontSize: 30 },
  name: { fontSize: 12, fontWeight: '600', textAlign: 'center' },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  price: { fontSize: 11, fontWeight: '600' },
  inlineSend: {
    width: '100%',
    minHeight: 28,
    paddingVertical: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineSendText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
