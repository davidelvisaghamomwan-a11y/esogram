/**
 * Gifts in a Live — the sheet the gold gift icon opens.
 *
 *   Gifts                                  🪙 1,250
 *   [Rose 1] [Heart 5] [Fire 50]
 *   [Coffee 20] [Panda 99] [Star 100]
 *   [ Send Gift ]
 *
 * The stream keeps playing behind the sheet: opening it never pauses the host.
 * A chosen tile takes the blue border and the big purple button turns on. A
 * send is instant in Live, with no confirm popup, so many gifts can follow one
 * another without closing the sheet.
 */
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { GIFTS, type Gift } from '@/lib/mockLive';
import { useGiftStore } from '@/store/giftStore';

export function LiveGiftSheet({
  visible,
  onClose,
  onSend,
  disabled = false,
}: {
  visible: boolean;
  onClose: () => void;
  /** Sends the gift at once; the screen checks the balance and animates it. */
  onSend: (gift: Gift) => void;
  /** The host cannot send a gift to their own stream. */
  disabled?: boolean;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const balance = useGiftStore((state) => state.balance);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const selected = GIFTS.find((gift) => gift.id === selectedId) ?? null;
  const sheetWidth = Math.min(width, 480);
  const tileWidth = Math.floor((sheetWidth - 40 - 20) / 3);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        {/* The stream above stays live; a tap there closes the sheet. */}
        <Pressable style={styles.above} onPress={onClose} accessibilityLabel="Close gifts" />

        <View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.background,
              paddingBottom: Math.max(insets.bottom, 12) + 8,
              width: sheetWidth,
            },
          ]}>
          <View style={[styles.handle, { backgroundColor: theme.border }]} />

          <View style={styles.titleRow}>
            <Text style={[styles.title, { color: theme.text }]}>Gifts</Text>
            <View style={[styles.balanceChip, { backgroundColor: theme.surface }]}>
              <Text style={styles.coin}>🪙</Text>
              <Text style={[styles.balance, { color: theme.text }]}>
                {balance.toLocaleString('en-US')}
              </Text>
            </View>
          </View>

          <View style={styles.grid}>
            {GIFTS.map((gift) => {
              const on = selectedId === gift.id;
              return (
                <Pressable
                  key={gift.id}
                  onPress={() => setSelectedId(gift.id)}
                  disabled={disabled}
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
                  accessibilityLabel={`${gift.name}, ${gift.price} coins`}>
                  <Text style={styles.emoji}>{gift.emoji}</Text>
                  <Text style={[styles.price, { color: theme.text }]}>{gift.price}</Text>
                </Pressable>
              );
            })}
          </View>

          <Pressable
            onPress={() => {
              if (selected) onSend(selected);
            }}
            disabled={!selected || disabled}
            style={[
              styles.sendButton,
              { backgroundColor: selected && !disabled ? theme.ai : theme.surface },
            ]}
            accessibilityRole="button"
            accessibilityState={{ disabled: !selected || disabled }}
            accessibilityLabel={
              selected ? `Send Gift, ${selected.name}, ${selected.price} coins` : 'Select a gift'
            }>
            <Text
              style={[
                styles.sendText,
                { color: selected && !disabled ? theme.onAccent : theme.textMuted },
              ]}>
              {selected ? 'Send Gift' : 'Select a gift'}
            </Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  above: { flex: 1 },
  sheet: {
    alignSelf: 'center',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingTop: 8,
  },
  handle: { width: 40, height: 4, borderRadius: 2, alignSelf: 'center' },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 10,
  },
  title: { fontSize: 20, fontWeight: '800' },
  balanceChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 34,
    borderRadius: 17,
    paddingHorizontal: 12,
  },
  coin: { fontSize: 16 },
  balance: { fontSize: 15, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingHorizontal: 20 },
  tile: {
    minHeight: 92,
    borderRadius: 14,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  emoji: { fontSize: 38 },
  price: { fontSize: 14 },
  sendButton: {
    height: 52,
    borderRadius: 26,
    marginHorizontal: 20,
    marginTop: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendText: { fontSize: 18, fontWeight: '700' },
});
