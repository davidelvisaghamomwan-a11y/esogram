/**
 * Monetization — /monetization
 *
 * The door from your own profile menu: Earnings, gift history and the coin
 * shop in one list. Only the account owner sees the entry in the menu.
 */
import { Ionicons } from '@expo/vector-icons';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useGiftStore } from '@/store/giftStore';
import { COIN_VALUE_USD } from '@/data/mockGifts';
import { go, goBack } from '@/utils/navigation';

export default function MonetizationScreen() {
  const theme = useTheme();
  const { safeBottom, contentMax } = useLayout();
  const earned = useGiftStore((state) => state.earned);

  const rows: {
    title: string;
    subtitle: string;
    icon: keyof typeof Ionicons.glyphMap;
    href: string;
  }[] = [
    {
      title: 'Earnings',
      subtitle: `$${(earned * COIN_VALUE_USD).toFixed(2)} available · withdraw`,
      icon: 'wallet-outline',
      href: '/gift/earnings',
    },
    {
      title: 'Gift history',
      subtitle: 'Gifts you sent and received',
      icon: 'gift-outline',
      href: '/gift/history',
    },
    {
      title: 'Buy coins',
      subtitle: 'Buy coins to send gifts',
      icon: 'card-outline',
      href: '/gift/shop',
    },
  ];

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable
          onPress={() => goBack('/home')}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Monetization</Text>
        <View style={styles.iconButton} />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.body,
          { paddingBottom: safeBottom + 24, maxWidth: contentMax, alignSelf: 'center' },
        ]}>
        {rows.map((row) => (
          <Pressable
            key={row.href}
            onPress={() => go(row.href)}
            accessibilityRole="button"
            accessibilityLabel={row.title}
            style={[styles.row, { borderBottomColor: theme.border }]}>
            <View style={[styles.iconWrap, { backgroundColor: theme.surface }]}>
              <Ionicons name={row.icon} size={20} color={theme.text} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.rowTitle, { color: theme.text }]}>{row.title}</Text>
              <Text style={[styles.rowSub, { color: theme.textMuted }]} numberOfLines={1}>
                {row.subtitle}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
          </Pressable>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontSize: 22, fontWeight: '700' },
  body: { paddingHorizontal: 16, width: '100%' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 64,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTitle: { fontSize: 15, fontWeight: '700' },
  rowSub: { fontSize: 12, marginTop: 2 },
});
