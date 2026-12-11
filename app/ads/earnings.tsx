/**
 * Ad earnings — /ads/earnings
 *
 * Deep links: instaclone://ads/earnings and https://instaclone.app/ads/earnings
 * Shows this account's own numbers: impressions, clicks, rewards and coins,
 * plus network revenue when the Worker holds AdMob reporting keys.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fetchAdEarnings, type AdEarnings } from '@/lib/adsApi';
import { useLayout } from '@/lib/layout';
import { useTheme } from '@/lib/theme';
import { goBack } from '@/utils/navigation';

export default function AdEarningsScreen() {
  const theme = useTheme();
  const layout = useLayout();
  const [data, setData] = useState<AdEarnings | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    const result = await fetchAdEarnings();
    setData(result);
    setLoading(false);
  };

  useEffect(() => {
    void load();
  }, []);

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { paddingHorizontal: layout.gutter, borderColor: theme.border }]}>
        <Pressable onPress={() => goBack('/ads')} style={styles.back} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: theme.text }]}>Ad earnings</Text>
        <View style={styles.back} />
      </View>

      {loading ? (
        <ActivityIndicator style={{ marginTop: 32 }} color={theme.accent} />
      ) : !data ? (
        <Text style={{ color: theme.textMuted, padding: layout.gutter, fontSize: 13 }}>
          Sign in and try again. The earnings report reads your account.
        </Text>
      ) : (
        <ScrollView contentContainerStyle={{ padding: layout.gutter, gap: 16, paddingBottom: 32 }}>
          <View style={styles.grid}>
            <Metric label="Impressions" value={data.impressions} />
            <Metric label="Clicks" value={data.clicks} />
            <Metric label="Rewards" value={data.rewards} />
            <Metric label="Coins" value={data.coins} />
          </View>

          <View style={[styles.panel, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Text style={[styles.section, { color: theme.text }]}>By placement</Text>
            {data.by_placement.length === 0 ? (
              <Text style={{ color: theme.textMuted, fontSize: 12 }}>No impressions yet.</Text>
            ) : (
              data.by_placement.map((row) => (
                <View key={row.placement} style={styles.line}>
                  <Text style={{ color: theme.text, fontSize: 12 }}>{row.placement}</Text>
                  <Text style={{ color: theme.textMuted, fontSize: 12 }}>
                    {row.impressions} shown · {row.clicks} clicked
                  </Text>
                </View>
              ))
            )}
          </View>

          <View style={[styles.panel, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Text style={[styles.section, { color: theme.text }]}>By ad type</Text>
            {data.by_type.map((row) => (
              <View key={row.type} style={styles.line}>
                <Text style={{ color: theme.text, fontSize: 12 }}>{row.type}</Text>
                <Text style={{ color: theme.textMuted, fontSize: 12 }}>{row.impressions}</Text>
              </View>
            ))}
          </View>

          <View style={[styles.panel, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Text style={[styles.section, { color: theme.text }]}>Network revenue</Text>
            <Text style={{ color: theme.textMuted, fontSize: 12, lineHeight: 18 }}>
              {data.revenue.available
                ? `${data.revenue.currency ?? 'USD'} ${data.revenue.total ?? 0}`
                : data.revenue.note ??
                  'AdMob reporting is not connected. Impressions and rewards below still count.'}
            </Text>
          </View>

          <View style={[styles.panel, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Text style={[styles.section, { color: theme.text }]}>Recent</Text>
            {data.recent.length === 0 ? (
              <Text style={{ color: theme.textMuted, fontSize: 12 }}>No ad events yet.</Text>
            ) : (
              data.recent.slice(0, 20).map((row) => (
                <View key={row.id} style={styles.line}>
                  <Text style={{ color: theme.text, fontSize: 12 }}>
                    {row.type} · {row.placement}
                  </Text>
                  <Text style={{ color: theme.textMuted, fontSize: 11 }}>
                    {new Date(row.created_at).toLocaleString()}
                  </Text>
                </View>
              ))
            )}
          </View>

          <Pressable onPress={() => void load()} style={[styles.refresh, { borderColor: theme.border }]}>
            <Text style={{ color: theme.text, fontSize: 13, fontWeight: '700' }}>Refresh</Text>
          </Pressable>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  const theme = useTheme();
  return (
    <View style={[styles.metric, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <Text style={[styles.metricValue, { color: theme.text }]}>{value}</Text>
      <Text style={[styles.metricLabel, { color: theme.textMuted }]}>{label}</Text>
    </View>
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
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  metric: {
    flexBasis: '47%',
    flexGrow: 1,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    padding: 14,
  },
  metricValue: { fontSize: 24, fontWeight: '800' },
  metricLabel: { fontSize: 11, marginTop: 2 },
  panel: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: 14, gap: 8 },
  section: { fontSize: 13, fontWeight: '800' },
  line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  refresh: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
