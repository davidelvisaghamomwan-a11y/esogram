/**
 * The gift grid and the coin shop, shared by the shop, the DM picker, the live
 * picker and the post picker. One look, four places.
 */
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme } from '@/lib/theme';
import {
  COIN_PACKS,
  GIFT_CATEGORIES,
  GIFT_ITEMS,
  type GiftCategory,
  type GiftItem,
} from '@/data/mockGifts';

export function GiftGrid({
  onPick,
  selectedId,
  columns = 3,
}: {
  onPick: (item: GiftItem) => void;
  selectedId?: string;
  columns?: number;
}) {
  const theme = useTheme();
  const [category, setCategory] = useState<GiftCategory | 'all'>('all');
  const [query, setQuery] = useState('');
  const text = query.trim().toLowerCase();
  const items = GIFT_ITEMS.filter((item) => {
    if (category !== 'all' && item.category !== category) return false;
    return !text || item.name.toLowerCase().includes(text);
  });

  return (
    <View>
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Search gifts"
        placeholderTextColor={theme.textMuted}
        style={[styles.search, { backgroundColor: theme.dmInput, color: theme.text }]}
        accessibilityLabel="Search gifts"
      />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {GIFT_CATEGORIES.map((item) => {
          const on = category === item.key;
          return (
            <Pressable
              key={item.key}
              onPress={() => setCategory(item.key)}
              style={[styles.chip, { backgroundColor: on ? '#FF5C8A' : theme.surface, borderColor: on ? '#FF5C8A' : theme.border }]}
              accessibilityRole="button"
              accessibilityLabel={`${item.label} gifts`}>
              <Text style={{ color: on ? '#FFFFFF' : theme.text, fontSize: 12, fontWeight: '600' }}>
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={[styles.grid, { paddingHorizontal: 16 }]}>
        {items.map((item) => {
          const on = selectedId === item.id;
          return (
            <Pressable
              key={item.id}
              onPress={() => onPick(item)}
              style={[
                styles.tile,
                {
                  width: `${100 / columns - 2}%`,
                  borderColor: on ? '#0095F6' : item.isPremium ? '#FFC107' : theme.border,
                  backgroundColor: item.isPremium ? '#FFF8E1' : '#FFF0F5',
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel={`${item.name}, ${item.priceCoins} coins`}>
              {item.isPremium ? (
                <View style={styles.premium}>
                  <Text style={styles.premiumText}>PREMIUM</Text>
                </View>
              ) : null}
              <Text style={styles.emoji}>{item.emoji}</Text>
              <Text style={[styles.name, { color: '#000000' }]} numberOfLines={1}>
                {item.name}
              </Text>
              <Text style={styles.price}>{item.priceCoins} 🪙</Text>
            </Pressable>
          );
        })}
      </View>
      {!items.length ? (
        <Text style={[styles.empty, { color: theme.textMuted }]}>No gifts for “{query.trim()}”</Text>
      ) : null}
    </View>
  );
}

/** The three coin packs; a tap pays (mock) and adds the coins. */
export function CoinPacks({ onBuy }: { onBuy: (coins: number, usd: number) => void }) {
  const theme = useTheme();
  return (
    <View style={{ gap: 10 }}>
      {COIN_PACKS.map((pack) => (
        <Pressable
          key={pack.id}
          onPress={() => onBuy(pack.coins, pack.priceUSD)}
          style={[styles.pack, { borderColor: pack.popular ? '#FF5C8A' : theme.border, backgroundColor: theme.background }]}
          accessibilityRole="button"
          accessibilityLabel={`${pack.coins} coins for $${pack.priceUSD}`}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.packCoins, { color: theme.text }]}>{pack.coins.toLocaleString('en-US')} 🪙</Text>
            <Text style={{ color: theme.textMuted, fontSize: 12 }}>${pack.priceUSD.toFixed(2)}</Text>
          </View>
          {pack.popular ? (
            <View style={styles.popular}>
              <Text style={styles.popularText}>Most popular</Text>
            </View>
          ) : null}
          <Text style={[styles.buy, { color: '#FF5C8A' }]}>Buy</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  search: { marginHorizontal: 16, marginTop: 12, height: 38, borderRadius: 10, paddingHorizontal: 12, fontSize: 14 },
  chips: { gap: 8, paddingHorizontal: 16, paddingVertical: 10 },
  chip: { height: 32, borderRadius: 16, borderWidth: 1, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { aspectRatio: 0.92, borderRadius: 12, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', padding: 6, gap: 2 },
  premium: { position: 'absolute', top: 4, right: 4, backgroundColor: '#FFC107', borderRadius: 4, paddingHorizontal: 4, paddingVertical: 1 },
  premiumText: { fontSize: 7, fontWeight: '800', color: '#000000' },
  emoji: { fontSize: 34 },
  name: { fontSize: 12, fontWeight: '700' },
  price: { fontSize: 11, fontWeight: '700', color: '#FF5C8A' },
  empty: { padding: 20, fontSize: 13 },
  pack: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1.5, borderRadius: 12, padding: 12 },
  packCoins: { fontSize: 15, fontWeight: '700' },
  popular: { backgroundColor: '#FFF0F5', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  popularText: { fontSize: 10, fontWeight: '700', color: '#FF5C8A' },
  buy: { fontSize: 14, fontWeight: '700' },
});
