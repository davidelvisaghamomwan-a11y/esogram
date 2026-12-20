import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useTheme, type ThemeColors } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { fetchCreatorInsights, fetchCreatorPayoutStatus, startCreatorPayoutOnboarding, type CreatorInsights, type CreatorPayoutStatus } from '@/lib/api';

function Metric({ label, value, theme }: { label: string; value?: number; theme: ThemeColors }) {
  return <View style={[styles.metric, { backgroundColor: theme.surface, borderColor: theme.border }]}>
    <Text style={[styles.metricValue, { color: theme.text }]}>{Number(value ?? 0).toLocaleString()}</Text>
    <Text style={[styles.metricLabel, { color: theme.textMuted }]}>{label}</Text>
  </View>;
}
export default function CreatorStudioScreen() {
  const router = useRouter(), theme = useTheme(), { gutter } = useLayout();
  const [data, setData] = useState<CreatorInsights | null>(null);
  const [loading, setLoading] = useState(true), [error, setError] = useState('');
  const [payout, setPayout] = useState<CreatorPayoutStatus | null>(null);
  const [country, setCountry] = useState('');
  const [payoutLoading, setPayoutLoading] = useState(false);
  const [payoutMessage, setPayoutMessage] = useState('');
  const [payoutError, setPayoutError] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setData(await fetchCreatorInsights()); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not load creator insights.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const refreshPayout = useCallback(async () => {
    try {
      const status = await fetchCreatorPayoutStatus();
      setPayout(status);
      if (status.country) setCountry(status.country);
      setPayoutError('');
    } catch (e) {
      setPayoutError(e instanceof Error ? e.message : 'Could not refresh payout status.');
    }
  }, []);
  useEffect(() => { refreshPayout(); }, [refreshPayout]);

  const beginPayoutSetup = async () => {
    if (!/^[A-Za-z]{2}$/.test(country.trim())) {
      setPayoutError('Enter your legal country as a two-letter ISO code, for example IT.');
      return;
    }
    setPayoutLoading(true);
    setPayoutError('');
    setPayoutMessage('');
    try {
      const result = await startCreatorPayoutOnboarding(country);
      await Linking.openURL(result.onboarding_url);
      setPayoutMessage('Stripe onboarding opened. Complete the steps, return to Esogram, then refresh your status.');
    } catch (e) {
      setPayoutError(e instanceof Error ? e.message : 'Could not open Stripe onboarding.');
    } finally {
      setPayoutLoading(false);
    }
  };

  const m = data?.metrics;
  return <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
    <View style={[styles.header, { paddingHorizontal: gutter, borderBottomColor: theme.border }]}>
      <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Go back" style={styles.back}>
        <Text style={[styles.backText, { color: theme.text }]}>‹</Text>
      </Pressable>
      <View style={styles.headerCopy}>
        <Text style={[styles.title, { color: theme.text }]}>Creator Studio</Text>
        <Text style={[styles.subtitle, { color: theme.textMuted }]}>Your performance at a glance</Text>
      </View>
    </View>
    <ScrollView contentContainerStyle={[styles.content, { paddingHorizontal: gutter }]} showsVerticalScrollIndicator={false}>
      <View style={styles.periodRow}>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>Overview</Text>
        <Text style={[styles.period, { color: theme.textMuted }]}>Last 30 days</Text>
      </View>
      {loading ? <ActivityIndicator color={theme.accent} style={styles.loader} /> : error ? (
        <View style={[styles.notice, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Text style={[styles.noticeText, { color: theme.text }]}>{error}</Text>
          <Pressable onPress={load} style={[styles.retry, { backgroundColor: theme.accent }]}>
            <Text style={{ color: theme.onAccent, fontWeight: '700' }}>Try again</Text>
          </Pressable>
        </View>
      ) : <>
        <View style={styles.grid}>
          <Metric label="Followers total" value={m?.followers} theme={theme} />
          <Metric label="Posts total" value={m?.posts} theme={theme} />
          <Metric label="Likes received" value={m?.likes} theme={theme} />
          <Metric label="Comments received" value={m?.comments} theme={theme} />
          <Metric label="Live sessions" value={m?.live_sessions} theme={theme} />
          <Metric label="Live viewers" value={m?.live_viewers} theme={theme} />
          <Metric label="Gifts received" value={m?.gifts} theme={theme} />
          <Metric label="Gift coins" value={m?.gift_coins} theme={theme} />
        </View>
        <View style={styles.sectionHeader}><Text style={[styles.sectionTitle, { color: theme.text }]}>Recent Live sessions</Text></View>
        {data?.recent_lives?.length ? data.recent_lives.map((live) => (
          <View key={live.id} style={[styles.liveRow, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={styles.liveCopy}>
              <Text style={[styles.liveTitle, { color: theme.text }]} numberOfLines={1}>{live.title}</Text>
              <Text style={[styles.liveMeta, { color: theme.textMuted }]}>{new Date(live.created_at).toLocaleDateString()} · {Number(live.viewers_count).toLocaleString()} viewers</Text>
            </View>
            <View style={styles.liveCoins}>
              <Text style={[styles.coinValue, { color: theme.accent }]}>{Number(live.gifts_coins).toLocaleString()}</Text>
              <Text style={[styles.liveMeta, { color: theme.textMuted }]}>coins</Text>
            </View>
          </View>
        )) : <View style={[styles.empty, { borderColor: theme.border }]}>
          <Text style={[styles.emptyText, { color: theme.textMuted }]}>Your completed Live sessions will appear here.</Text>
        </View>}
        <View style={[styles.info, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Text style={[styles.infoTitle, { color: theme.text }]}>Creator payouts</Text>
          {payout?.onboarding_complete ? (
            <Text style={[styles.infoText, { color: theme.textMuted }]}>Your Stripe payout account is verified. Reel gift earnings become available after a 7-day safety hold.</Text>
          ) : payout?.connected ? (
            <>
              <Text style={[styles.infoText, { color: theme.textMuted }]}>Your Stripe account is created, but verification is not complete yet.</Text>
              {payout.requirements_due?.length ? <Text style={[styles.infoText, { color: theme.textMuted }]}>Still required: {payout.requirements_due.join(', ')}</Text> : null}
              <Pressable onPress={beginPayoutSetup} disabled={payoutLoading} style={[styles.retry, { backgroundColor: theme.accent }]}>
                <Text style={{ color: theme.onAccent, fontWeight: '700' }}>{payoutLoading ? 'Opening Stripe…' : 'Continue Stripe verification'}</Text>
              </Pressable>
            </>
          ) : (
            <>
              {payout?.requires_reconnect ? <Text style={[styles.infoText, { color: theme.textMuted }]}>Your previous Stripe account belongs to a different Stripe mode or is no longer available. Create a new connected account to continue.</Text> : null}
              <Text style={[styles.infoText, { color: theme.textMuted }]}>Set up a Stripe Express account to receive eligible Reel gift earnings. Enter the country where you are legally resident or registered.</Text>
              <TextInput value={country} onChangeText={(value) => setCountry(value.toUpperCase().slice(0, 2))}
                autoCapitalize="characters" autoCorrect={false} maxLength={2} placeholder="Country code (e.g. IT)"
                placeholderTextColor={theme.textMuted} accessibilityLabel="Legal country two-letter code"
                style={[styles.countryInput, { color: theme.text, borderColor: theme.border, backgroundColor: theme.background }]} />
              <Pressable onPress={beginPayoutSetup} disabled={payoutLoading} style={[styles.retry, { backgroundColor: theme.accent }]}>
                <Text style={{ color: theme.onAccent, fontWeight: '700' }}>{payoutLoading ? 'Preparing…' : 'Set up creator payouts'}</Text>
              </Pressable>
            </>
          )}
          {payoutMessage ? <Text style={[styles.infoText, { color: theme.textMuted }]}>{payoutMessage}</Text> : null}
          {payoutError ? <Text style={[styles.infoText, { color: '#D84A4A' }]}>{payoutError}</Text> : null}
          <Pressable onPress={refreshPayout} style={styles.refreshPayout}>
            <Text style={{ color: theme.accent, fontWeight: '700' }}>Refresh payout status</Text>
          </Pressable>
        </View>
        <View style={[styles.info, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Text style={[styles.infoTitle, { color: theme.text }]}>Creator earnings</Text>
          <Text style={[styles.infoText, { color: theme.textMuted }]}>
            Reel gifts credit 70% of the purchased-coin portion to your creator ledger. Bonus and reward points are not cashable. Earnings are held for 7 days, then can be transferred to your verified Stripe account once the $10 minimum is reached.
          </Text>
          <Pressable onPress={() => router.push('/gift/earnings')} style={[styles.retry, { backgroundColor: theme.accent }]}>
            <Text style={{ color: theme.onAccent, fontWeight: '700' }}>View earnings and withdrawals</Text>
          </Pressable>
        </View>
      </>}
    </ScrollView>
  </SafeAreaView>;
}
const styles = StyleSheet.create({
  screen: { flex: 1 }, header: { minHeight: 64, flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, gap: 8 },
  back: { width: 44, height: 48, justifyContent: 'center' }, backText: { fontSize: 34, lineHeight: 38 }, headerCopy: { flex: 1 },
  title: { fontSize: 20, fontWeight: '800' }, subtitle: { fontSize: 12, marginTop: 2 }, content: { paddingTop: 20, paddingBottom: 36 },
  periodRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  sectionTitle: { fontSize: 17, fontWeight: '800' }, period: { fontSize: 12, fontWeight: '600' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  metric: { width: '48%', minHeight: 92, borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: 14, justifyContent: 'center', flexGrow: 1, flexBasis: '40%' },
  metricValue: { fontSize: 23, fontWeight: '800' }, metricLabel: { fontSize: 12, marginTop: 5 }, loader: { marginTop: 52 },
  notice: { borderWidth: 1, borderRadius: 12, padding: 16, gap: 12 }, noticeText: { fontSize: 14 },
  retry: { alignSelf: 'flex-start', borderRadius: 8, paddingHorizontal: 16, paddingVertical: 11 },
  sectionHeader: { marginTop: 28, marginBottom: 12 },
  liveRow: { minHeight: 68, borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  liveCopy: { flex: 1, minWidth: 0 }, liveTitle: { fontSize: 14, fontWeight: '700' }, liveMeta: { fontSize: 11, marginTop: 4 },
  liveCoins: { alignItems: 'flex-end', marginLeft: 12 }, coinValue: { fontSize: 16, fontWeight: '800' },
  empty: { borderWidth: StyleSheet.hairlineWidth, borderStyle: 'dashed', borderRadius: 10, padding: 18 },
  emptyText: { fontSize: 13, textAlign: 'center' }, info: { marginTop: 22, borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: 16, gap: 6 },
  infoTitle: { fontSize: 15, fontWeight: '800' }, infoText: { fontSize: 12, lineHeight: 18 },
  countryInput: { minHeight: 46, borderWidth: 1, borderRadius: 9, paddingHorizontal: 12, fontSize: 14 }, refreshPayout: { alignSelf: 'flex-start', paddingTop: 4, paddingBottom: 2 },
});
