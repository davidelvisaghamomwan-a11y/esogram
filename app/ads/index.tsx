/**
 * Ad center — /ads
 *
 * Deep links: esogram://ads and https://esogram.app/ads
 * Shows the coin balance, the AI credits from rewarded ads, and the two
 * controls that matter: watch a rewarded ad, or turn ads off.
 */
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AD_REWARDS } from '@/config/ads';
import { useLayout } from '@/lib/layout';
import { useTheme } from '@/lib/theme';
import { useAdStore } from '@/store/adStore';
import { goBack } from '@/utils/navigation';

const AD_PREVIEW_ENABLED =
  __DEV__ || process.env.EXPO_PUBLIC_ENABLE_AD_PREVIEW === 'true';

export default function AdsHomeScreen() {
  const theme = useTheme();
  const layout = useLayout();
  const router = useRouter();
  const coins = useAdStore((state) => state.coins);
  const aiCredits = useAdStore((state) => state.aiCredits);
  const adsRemoved = useAdStore((state) => state.adsRemoved);

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { paddingHorizontal: layout.gutter, borderColor: theme.border }]}>
        <Pressable onPress={() => goBack('/home')} style={styles.back} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: theme.text }]}>Ad center</Text>
        <View style={styles.back} />
      </View>

      <ScrollView contentContainerStyle={{ padding: layout.gutter, gap: 14, paddingBottom: 32 }}>
        <View style={[styles.balanceCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.balanceRow}>
            <View>
              <Text style={[styles.balanceLabel, { color: theme.textMuted }]}>Coins</Text>
              <Text style={[styles.balanceValue, { color: theme.text }]}>{coins}</Text>
            </View>
            <View>
              <Text style={[styles.balanceLabel, { color: theme.textMuted }]}>AI generations</Text>
              <Text style={[styles.balanceValue, { color: theme.text }]}>{aiCredits}</Text>
            </View>
          </View>
          <Text style={[styles.balanceHint, { color: theme.textMuted }]}>
            {adsRemoved
              ? 'Ads are off for this account.'
              : 'Earn coins and AI generations by watching an optional ad.'}
          </Text>
        </View>

        <Text style={[styles.section, { color: theme.text }]}>Earn a reward</Text>
        {AD_REWARDS.map((reward) => (
          <Pressable
            key={reward.type}
            onPress={() => router.push(`/ads/reward?reward=${reward.type}` as never)}
            style={[styles.rewardCard, { backgroundColor: theme.surface, borderColor: theme.border }]}
            accessibilityRole="button"
            accessibilityLabel={`Watch an ad for ${reward.label}`}>
            <View style={styles.rewardLeft}>
              <View style={styles.rewardIcon}>
                <Ionicons name={reward.type === 'COINS' ? 'cash-outline' : 'sparkles-outline'} size={20} color="#000000" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.rewardTitle, { color: theme.text }]}>{reward.label}</Text>
                <Text style={[styles.rewardDetail, { color: theme.textMuted }]}>{reward.detail}</Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
          </Pressable>
        ))}

        <Text style={[styles.section, { color: theme.text }]}>Controls</Text>
        <Row
          icon="options-outline"
          title="Ad settings"
          detail="Personalized ads, hidden ads and Premium"
          onPress={() => router.push('/ads/settings' as never)}
        />
        <Row
          icon="bar-chart-outline"
          title="Earnings"
          detail="Your impressions, clicks and rewards"
          onPress={() => router.push('/ads/earnings' as never)}
        />
        {AD_PREVIEW_ENABLED ? (
          <Row
            icon="eye-outline"
            title="Preview ad placements"
            detail="Temporary preview of Home, Reels and rewarded adverts"
            onPress={() => router.push('/ads/preview' as never)}
          />
        ) : null}
        <Text style={[styles.note, { color: theme.textMuted }]}>
          Ads follow the Google ad rules. An ad never covers a live video, a story or the camera.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function Row({
  icon,
  title,
  detail,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  detail: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={[styles.row, { borderColor: theme.border }]}
      accessibilityRole="button"
      accessibilityLabel={title}>
      <Ionicons name={icon} size={20} color={theme.text} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.rowTitle, { color: theme.text }]}>{title}</Text>
        <Text style={[styles.rowDetail, { color: theme.textMuted }]}>{detail}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: 16, fontWeight: '700' },
  balanceCard: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 14, padding: 16, gap: 10 },
  balanceRow: { flexDirection: 'row', justifyContent: 'space-between' },
  balanceLabel: { fontSize: 12, fontWeight: '600' },
  balanceValue: { fontSize: 26, fontWeight: '800', marginTop: 2 },
  balanceHint: { fontSize: 12, lineHeight: 17 },
  section: { fontSize: 14, fontWeight: '800', marginTop: 8 },
  rewardCard: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 60,
  },
  rewardLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  rewardIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#FFC107',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rewardTitle: { fontSize: 14, fontWeight: '800' },
  rewardDetail: { fontSize: 12, marginTop: 2 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: 48,
  },
  rowTitle: { fontSize: 14, fontWeight: '700' },
  rowDetail: { fontSize: 12, marginTop: 2 },
  note: { fontSize: 11, lineHeight: 16, marginTop: 8 },
});
