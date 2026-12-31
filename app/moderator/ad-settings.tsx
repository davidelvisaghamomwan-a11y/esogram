import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { apiRequest } from '@/lib/api';
import { useTheme } from '@/lib/theme';
import { useAdStore } from '@/store/adStore';

type AdConfig = {
  homeFeedEnabled: boolean;
  reelsEnabled: boolean;
  feedEvery: number;
  reelsEvery: number;
  rewardedEnabled: boolean;
  dailyRewardLimit: number;
  coinReward: number;
  aiGenerationReward: number;
};

const DEFAULTS: AdConfig = {
  homeFeedEnabled: true,
  reelsEnabled: true,
  feedEvery: 5,
  reelsEvery: 8,
  rewardedEnabled: false,
  dailyRewardLimit: 5,
  coinReward: 50,
  aiGenerationReward: 1,
};

export default function AdPlacementSettings() {
  const t = useTheme();
  const router = useRouter();
  const [config, setConfig] = useState<AdConfig>(DEFAULTS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await apiRequest<{ config: AdConfig }>('/api/admin/ads/config');
      setConfig({ ...DEFAULTS, ...result.config });
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load ad settings');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const update = <K extends keyof AdConfig>(key: K, value: AdConfig[K]) => {
    setConfig((current) => ({ ...current, [key]: value }));
  };

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const result = await apiRequest<{ config: AdConfig }>('/api/admin/ads/config', {
        method: 'PATCH',
        body: JSON.stringify(config),
      });
      setConfig({ ...DEFAULTS, ...result.config });
      await useAdStore.getState().sync();
      Alert.alert('Saved', 'Global advertising settings have been updated.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save ad settings');
    } finally {
      setSaving(false);
    }
  };

  const numberField = (label: string, key: 'feedEvery' | 'reelsEvery' | 'dailyRewardLimit' | 'coinReward' | 'aiGenerationReward', hint: string) => (
    <View style={[s.field, { borderColor: t.border }]}>
      <View style={{ flex: 1 }}>
        <Text style={[s.label, { color: t.text }]}>{label}</Text>
        <Text style={[s.hint, { color: t.textMuted }]}>{hint}</Text>
      </View>
      <TextInput
        accessibilityLabel={label}
        keyboardType="number-pad"
        value={String(config[key])}
        onChangeText={(value) => update(key, value === '' ? 0 : Number(value))}
        style={[s.number, { color: t.text, borderColor: t.border, backgroundColor: t.background }]}
      />
    </View>
  );

  const toggle = (label: string, description: string, key: 'homeFeedEnabled' | 'reelsEnabled' | 'rewardedEnabled') => (
    <View style={[s.field, { borderColor: t.border }]}>
      <View style={{ flex: 1, paddingRight: 12 }}>
        <Text style={[s.label, { color: t.text }]}>{label}</Text>
        <Text style={[s.hint, { color: t.textMuted }]}>{description}</Text>
      </View>
      <Switch value={config[key]} onValueChange={(value) => update(key, value)} trackColor={{ true: t.accent }} />
    </View>
  );

  return (
    <SafeAreaView style={[s.root, { backgroundColor: t.background }]}>
      <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
        <Pressable onPress={() => router.back()}><Text style={{ color: t.accent, fontWeight: '800' }}>‹ Back to Moderator Center</Text></Pressable>
        <Text style={[s.title, { color: t.text }]}>Ad placement controls</Text>
        <Text style={[s.subtitle, { color: t.textMuted }]}>Configure global sponsored placements and rewarded-ad limits. Changes are saved on the Worker and enforced server-side.</Text>
        {loading ? <ActivityIndicator color={t.accent} style={{ margin: 24 }} /> : (
          <>
            <Text style={[s.section, { color: t.text }]}>Sponsored placements</Text>
            <View style={[s.card, { backgroundColor: t.surface, borderColor: t.border }]}>
              {toggle('Home Feed ads', 'Allow sponsored campaigns to appear in the Home feed.', 'homeFeedEnabled')}
              {numberField('Home Feed frequency', 'feedEvery', 'Insert one sponsored item after this many organic posts (2–20).')}
              {toggle('Reels ads', 'Allow sponsored video campaigns between Reels.', 'reelsEnabled')}
              {numberField('Reels frequency', 'reelsEvery', 'Target interval between sponsored Reels (2–20).')}
            </View>

            <Text style={[s.section, { color: t.text }]}>Rewarded ads</Text>
            <View style={[s.card, { backgroundColor: t.surface, borderColor: t.border }]}>
              <View style={[s.field, { borderColor: t.border }]}>
                <View style={{ flex: 1 }}>
                  <Text style={[s.label, { color: t.text }]}>Rewarded ads</Text>
                  <Text style={[s.hint, { color: t.textMuted }]}>Disabled until the Worker verifies a genuine ad-network reward callback. This cannot be switched on from the dashboard yet.</Text>
                </View>
                <Switch value={false} disabled />
              </View>
              {numberField('Daily reward limit', 'dailyRewardLimit', 'Maximum total reward claims per account per day (0–10).')}
              {numberField('Coin reward', 'coinReward', 'Coins granted after a valid reward claim (1–500).')}
              {numberField('AI generation reward', 'aiGenerationReward', 'AI generations granted after a valid reward claim (1–5).')}
            </View>
            <Text style={[s.notice, { color: t.textMuted }]}>Changes affect new ad delivery and placement frequency. Rewarded ads stay disabled until server-side reward verification is implemented. Existing campaign media and advertiser budgets are not changed. Full-screen interstitial ads remain disabled.</Text>
            {!!error && <Text style={{ color: t.danger, marginTop: 12 }}>{error}</Text>}
            <Pressable disabled={saving} onPress={() => void save()} style={[s.save, { backgroundColor: t.accent, opacity: saving ? 0.6 : 1 }]}>
              {saving ? <ActivityIndicator color={t.onAccent} /> : <Text style={{ color: t.onAccent, fontWeight: '900' }}>Save global settings</Text>}
            </Pressable>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  body: { padding: 16, paddingBottom: 44 },
  title: { fontSize: 26, fontWeight: '900', marginTop: 16 },
  subtitle: { fontSize: 13, lineHeight: 19, marginTop: 6, marginBottom: 20 },
  section: { fontSize: 17, fontWeight: '900', marginTop: 14, marginBottom: 10 },
  card: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 14 },
  field: { minHeight: 72, flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 12 },
  label: { fontSize: 14, fontWeight: '800' },
  hint: { fontSize: 11, lineHeight: 16, marginTop: 4 },
  number: { width: 64, height: 44, borderWidth: 1, borderRadius: 9, textAlign: 'center', fontSize: 16, fontWeight: '800' },
  notice: { fontSize: 11, lineHeight: 16, marginTop: 16 },
  save: { minHeight: 50, borderRadius: 11, alignItems: 'center', justifyContent: 'center', marginTop: 18 },
});
