/**
 * The creator's own tools, drawn over the live video.
 *
 *   TopViewersCard  the three most active people (comments + gifts)
 *   GiftPopupStack  the dark cards that slide in for 3 seconds with a ding
 *   EarningsPill    "$12.34 earned · Earnings", one tap to the earnings page
 *
 * Only the host sees these. A viewer keeps the plain room.
 */
import { useAudioPlayer } from 'expo-audio';
import { useEffect, useRef, useState } from 'react';
import { Animated, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LIVE, type LiveGiftItem } from '@/lib/mockLive';
import { useTheme } from '@/lib/theme';

/* -------------------------------------------------------------------------- */
/* Top Viewers                                                                */
/* -------------------------------------------------------------------------- */

export type TopViewer = { username: string; avatar: string };

export function TopViewersCard({ rows }: { rows: TopViewer[] }) {
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>Top Viewers</Text>
      {rows.map((row, index) => (
        <View key={row.username} style={styles.viewerRow}>
          <View>
            <Image source={{ uri: row.avatar }} style={styles.avatar} />
            <View style={[styles.rankDot, index === 0 ? { backgroundColor: '#2EA043' } : null]}>
              <Text style={styles.rankDotText}>{index + 1}</Text>
            </View>
          </View>
          <Text style={styles.viewerName} numberOfLines={1}>
            {row.username}
          </Text>
          {index === 0 ? <Text style={styles.crown}>👑</Text> : null}
          <View style={styles.rankPill}>
            <Text style={styles.rankPillText}>{index + 1}</Text>
          </View>
        </View>
      ))}
      {rows.length === 0 ? <Text style={styles.cardNote}>Waiting for the chat</Text> : null}
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* Gift popups                                                                */
/* -------------------------------------------------------------------------- */

const POPUP_MS = 3000;

type Shown = { key: string; item: LiveGiftItem };

export function GiftPopupStack({
  gift,
  nameOf,
  onOpen,
  enabled = true,
}: {
  /** The newest gift in the live; each new id adds one card. */
  gift: LiveGiftItem | null;
  nameOf: (username: string) => string;
  onOpen: (username: string) => void;
  enabled?: boolean;
}) {
  const theme = useTheme();
  const [shown, setShown] = useState<Shown[]>([]);
  const player = useAudioPlayer(require('@/assets/sounds/gift-ding.wav'));

  /* A new gift: add the card, play the ding, drop it after 3 seconds. */
  useEffect(() => {
    if (!gift || !enabled) return;
    setShown((list) =>
      [{ key: `${gift.id}-${Date.now()}`, item: gift }, ...list].slice(0, 2)
    );
    try {
      player.seekTo(0);
      player.play();
    } catch {
      // Web blocks sound before the first tap; the card still shows.
    }
  }, [gift, enabled, player]);

  useEffect(() => {
    if (shown.length === 0) return;
    const timer = setTimeout(() => setShown((list) => list.slice(0, -1)), POPUP_MS);
    return () => clearTimeout(timer);
  }, [shown]);

  if (!enabled) return null;

  return (
    <View pointerEvents="box-none" style={styles.popupStack}>
      {shown.map((row) => (
        <GiftPopup
          key={row.key}
          item={row.item}
          name={nameOf(row.item.username)}
          onPress={() => onOpen(row.item.username)}
          accent={theme.aiGradientEnd}
        />
      ))}
    </View>
  );
}

function GiftPopup({
  item,
  name,
  onPress,
  accent,
}: {
  item: LiveGiftItem;
  name: string;
  onPress: () => void;
  accent: string;
}) {
  const slide = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    Animated.spring(slide, { toValue: 0, useNativeDriver: true, friction: 8 }).start();
  }, [slide]);
  return (
    <Animated.View
      style={[
        styles.popup,
        {
          transform: [{ translateX: slide.interpolate({ inputRange: [0, 1], outputRange: [0, 60] }) }],
          opacity: slide.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
        },
      ]}>
      <Pressable
        onPress={onPress}
        style={styles.popupInner}
        accessibilityRole="button"
        accessibilityLabel={`${name} sent ${item.giftName}`}>
        <View style={[styles.popupEmoji, { backgroundColor: accent }]}>
          <Text style={styles.popupEmojiText}>{item.emoji}</Text>
        </View>
        <Text style={styles.popupText} numberOfLines={2}>
          {name} sent a {item.giftName}
        </Text>
        <Text style={styles.popupQty}>x{item.quantity ?? 1}</Text>
      </Pressable>
    </Animated.View>
  );
}

/* -------------------------------------------------------------------------- */
/* Earnings pill                                                              */
/* -------------------------------------------------------------------------- */

export function EarningsPill({ usd, onPress }: { usd: number; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={styles.earnings}
      accessibilityRole="button"
      accessibilityLabel={`Best ${usd.toFixed(2)} dollars earned, open earnings`}>
      <View style={styles.earningsIcon}>
        <Text style={styles.earningsIconText}>$</Text>
      </View>
      <View>
        <Text style={styles.earningsValue}>${usd.toFixed(2)} earned</Text>
        <View style={styles.earningsRow}>
          <Ionicons name="trending-up" size={13} color={LIVE.text} />
          <Text style={styles.earningsLabel}>Earnings</Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: 'rgba(0,0,0,0.62)',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
    width: 196,
  },
  cardTitle: { color: LIVE.text, fontSize: 18, fontWeight: '800' },
  cardNote: { color: LIVE.muted, fontSize: 12 },
  viewerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  avatar: { width: 34, height: 34, borderRadius: 17 },
  rankDot: {
    position: 'absolute',
    left: -2,
    bottom: -2,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  rankDotText: { color: LIVE.text, fontSize: 9, fontWeight: '800' },
  viewerName: { color: LIVE.text, fontSize: 15, fontWeight: '700', flexShrink: 1 },
  crown: { fontSize: 12 },
  rankPill: {
    marginLeft: 'auto',
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankPillText: { color: LIVE.text, fontSize: 11, fontWeight: '700' },

  popupStack: { position: 'absolute', top: 74, right: 10, gap: 8, width: 250, zIndex: 4 },
  popup: { borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.72)' },
  popupInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 10,
    minHeight: 58,
  },
  popupEmoji: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  popupEmojiText: { fontSize: 22 },
  popupText: { color: LIVE.text, fontSize: 15, fontWeight: '700', flex: 1 },
  popupQty: { color: LIVE.muted, fontSize: 13 },

  earnings: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    alignSelf: 'flex-start',
    borderRadius: 24,
    backgroundColor: 'rgba(20,44,28,0.82)',
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  earningsIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#1F8F4E',
    alignItems: 'center',
    justifyContent: 'center',
  },
  earningsIconText: { color: LIVE.text, fontSize: 17, fontWeight: '800' },
  earningsValue: { color: LIVE.text, fontSize: 20, fontWeight: '800' },
  earningsRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  earningsLabel: { color: LIVE.text, fontSize: 12 },
});
