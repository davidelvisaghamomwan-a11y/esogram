/**
 * Top Gifters — who sent the most coins in this live.
 *
 *   Top Gifters
 *   Celebrate those supporting this live
 *   👑 1  [photo] @alex.design     12,340 coins 🪙
 *   🥈 2  [photo] @mia.travel       8,200 coins 🪙
 *   🥉 3  [photo] @jay.photography  5,600 coins 🪙
 *   [ 🎁 Send Gift ]
 *
 * Rank 1 wears the gold crown, 2 the silver medal, 3 the bronze medal; 4 and
 * below show a grey number. A row opens that profile. The pink-to-purple Send
 * Gift button closes this sheet and opens the gift picker, so a viewer can send
 * again and climb the list. The list follows the gifts store, so a new gift
 * reorders it at once.
 */
import { useEffect, useRef } from 'react';
import {
  Animated,
  Image,
  LayoutAnimation,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  UIManager,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';

export type GifterRow = {
  username: string;
  avatar: string;
  coins: number;
};

const MEDALS = ['👑', '🥈', '🥉'];

export function TopGiftersSheet({
  visible,
  onClose,
  rows,
  onOpenProfile,
  onSendGift,
}: {
  visible: boolean;
  onClose: () => void;
  /** Ranked already: the first row is number 1. At most ten rows. */
  rows: GifterRow[];
  onOpenProfile: (username: string) => void;
  /** Closes this sheet and opens the gift picker. */
  onSendGift: () => void;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const sheetWidth = Math.min(width, 480);
  const order = rows.map((row) => row.username).join(',');
  const fade = useRef(new Animated.Value(0)).current;

  // A new gift can reorder the rows: the list eases into its new order.
  useEffect(() => {
    if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
      UIManager.setLayoutAnimationEnabledExperimental(true);
    }
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
  }, [order]);

  useEffect(() => {
    Animated.timing(fade, { toValue: visible ? 1 : 0, duration: 180, useNativeDriver: true }).start();
  }, [visible, fade]);

  const rankColor = (index: number) => {
    if (index === 0) return theme.rankGold;
    if (index === 1) return theme.rankSilver;
    if (index === 2) return theme.rankBronze;
    return theme.textMuted;
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable style={styles.above} onPress={onClose} accessibilityLabel="Close top gifters" />

        <Animated.View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.background,
              paddingBottom: Math.max(insets.bottom, 12) + 8,
              width: sheetWidth,
              opacity: fade,
            },
          ]}>
          <View style={[styles.handle, { backgroundColor: theme.border }]} />

          <Text style={[styles.title, { color: theme.text }]}>Top Gifters</Text>
          <Text style={[styles.subtitle, { color: theme.textMuted }]}>
            Celebrate those supporting this live
          </Text>

          {rows.length === 0 ? (
            <Text style={[styles.empty, { color: theme.textMuted }]}>
              No gifts yet. Be the first to send one.
            </Text>
          ) : (
            <ScrollView style={{ maxHeight: 380 }} showsVerticalScrollIndicator={false}>
              {rows.map((row, index) => {
                const color = rankColor(index);
                return (
                  <Pressable
                    key={row.username}
                    onPress={() => onOpenProfile(row.username)}
                    style={styles.row}
                    accessibilityRole="button"
                    accessibilityLabel={`Rank ${index + 1}, @${row.username}, ${row.coins} coins`}>
                    <View style={styles.rank}>
                      <Text style={styles.medal}>{index < 3 ? MEDALS[index] : ''}</Text>
                      <Text style={[styles.rankNumber, { color }]}>{index + 1}</Text>
                    </View>

                    <View>
                      <Image source={{ uri: row.avatar }} style={styles.avatar} />
                      {index < 3 ? (
                        <View style={[styles.avatarBadge, { backgroundColor: color }]}>
                          <Text style={styles.avatarBadgeText}>{MEDALS[index]}</Text>
                        </View>
                      ) : null}
                    </View>

                    <View style={styles.body}>
                      <Text style={[styles.username, { color: theme.text }]} numberOfLines={1}>
                        @{row.username}
                      </Text>
                      <View style={styles.coinRow}>
                        <Text style={[styles.coins, { color }]} numberOfLines={1}>
                          {row.coins.toLocaleString('en-US')} coins
                        </Text>
                        <Text style={styles.coin}>🪙</Text>
                      </View>
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}

          {/* Pink to purple, as the reference button. */}
          <Pressable
            onPress={onSendGift}
            style={styles.sendButton}
            accessibilityRole="button"
            accessibilityLabel="Send Gift">
            <View style={[styles.sendHalf, { backgroundColor: theme.aiGradientEnd }]} />
            <View
              style={[
                styles.sendHalf,
                styles.sendHalfRight,
                { backgroundColor: theme.ai },
              ]}
            />
            <View style={styles.sendLabel}>
              <Ionicons name="gift" size={18} color={theme.onAccent} />
              <Text style={[styles.sendText, { color: theme.onAccent }]}>Send Gift</Text>
            </View>
          </Pressable>
        </Animated.View>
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
  title: { fontSize: 22, fontWeight: '800', paddingHorizontal: 20, marginTop: 12 },
  subtitle: { fontSize: 14, paddingHorizontal: 20, marginTop: 2, marginBottom: 8 },
  empty: { fontSize: 14, paddingHorizontal: 20, paddingVertical: 24 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingVertical: 10,
    minHeight: 76,
  },
  rank: { width: 44, flexDirection: 'row', alignItems: 'center', gap: 3 },
  medal: { fontSize: 18 },
  rankNumber: { fontSize: 24, fontWeight: '800' },
  avatar: { width: 56, height: 56, borderRadius: 28, backgroundColor: '#EFEFEF' },
  avatarBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarBadgeText: { fontSize: 12 },
  body: { flex: 1, minWidth: 0, gap: 2 },
  username: { fontSize: 18, fontWeight: '700' },
  coinRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  coins: { fontSize: 16, fontWeight: '700' },
  coin: { fontSize: 14 },
  sendButton: {
    height: 52,
    borderRadius: 14,
    marginHorizontal: 20,
    marginTop: 12,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendHalf: { position: 'absolute', left: 0, top: 0, bottom: 0, right: '50%' },
  sendHalfRight: { left: '50%', right: 0 },
  sendLabel: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sendText: { fontSize: 18, fontWeight: '700' },
});
