import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fetchLiveSettings, updateLiveSettings, type LiveSettings } from '@/lib/api';
import { useLiveUpgradeStore } from '@/store/liveUpgradeStore';
import { useTheme } from '@/lib/theme';
import { useLayout, TOUCH_TARGET } from '@/lib/layout';

const ROWS: Array<{ key: keyof LiveSettings; title: string; description: string }> = [
  { key: 'allow_gifts', title: 'Allow gifts', description: 'Let viewers send gifts during your broadcasts.' },
  { key: 'allow_hearts', title: 'Allow hearts', description: 'Let viewers send hearts during your broadcasts.' },
  { key: 'allow_comments', title: 'Allow comments', description: 'Let viewers comment during your broadcasts.' },
  { key: 'allow_guests', title: 'Allow guest invitations', description: 'Allow the host to invite followers as guests.' },
  { key: 'guest_approval_required', title: 'Require guest approval', description: 'Keep guest invitations pending until the host accepts.' },
  { key: 'show_gift_banner', title: 'Show gift banners', description: 'Display gift celebration banners while live.' },
  { key: 'heart_sound', title: 'Heart sound', description: 'Enable a sound cue when hearts arrive.' },
  { key: 'save_replay_by_default', title: 'Save replay by default', description: 'Keep the Cloudflare recording after a broadcast ends.' },
];

export default function LiveSettingsScreen() {
  const theme = useTheme();
  const layout = useLayout();
  const updateLocal = useLiveUpgradeStore((state) => state.updatePreferences);
  const [settings, setSettings] = useState<LiveSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<keyof LiveSettings | null>(null);
  const [message, setMessage] = useState('');
  useEffect(() => {
    fetchLiveSettings().then(setSettings)
      .catch((error) => setMessage(error instanceof Error ? error.message : 'Could not load Live settings.'))
      .finally(() => setLoading(false));
  }, []);
  const toggle = async (key: keyof LiveSettings, value: boolean) => {
    if (saving) return;
    setSaving(key); setMessage('');
    try {
      const updated = await updateLiveSettings({ [key]: value });
      setSettings(updated);
      if (key === 'allow_gifts') updateLocal({ allowGifts: value });
      if (key === 'allow_hearts') updateLocal({ allowHearts: value });
      if (key === 'show_gift_banner') updateLocal({ showGiftBanner: value });
      if (key === 'heart_sound') updateLocal({ heartSound: value });
      if (key === 'save_replay_by_default') updateLocal({ saveReplayByDefault: value });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not update this setting.');
    } finally { setSaving(null); }
  };
  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.background }]}>
      <View style={[styles.header, { paddingHorizontal: layout.gutter, borderColor: theme.border }]}>
        <Pressable onPress={() => router.back()} style={styles.back}><Text style={{ color: theme.text, fontSize: 24 }}>‹</Text></Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Live settings</Text><View style={styles.back} />
      </View>
      {loading ? <ActivityIndicator style={{ marginTop: 32 }} /> : <ScrollView contentContainerStyle={{ padding: layout.gutter, gap: 12 }}>
        {ROWS.map((row) => (
          <View key={row.key} style={[styles.row, { borderColor: theme.border }]}>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={{ color: theme.text, fontSize: 14, fontWeight: '800' }}>{row.title}</Text>
              <Text style={{ color: theme.textMuted, fontSize: 12, lineHeight: 17 }}>{row.description}</Text>
            </View>
            <Switch value={Boolean(settings?.[row.key])} onValueChange={(value) => toggle(row.key, value)} disabled={saving !== null} trackColor={{ true: theme.accent, false: theme.skeleton }} />
          </View>
        ))}
        {!!message && <Text accessibilityLiveRegion="polite" style={{ color: theme.textMuted, fontSize: 12 }}>{message}</Text>}
        <Text style={{ color: theme.textMuted, fontSize: 12, lineHeight: 18 }}>Settings are saved to your Esogram account. The Worker enforces gift, heart and comment permissions.</Text>
      </ScrollView>}
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: StyleSheet.hairlineWidth },
  back: { width: TOUCH_TARGET, height: TOUCH_TARGET, justifyContent: 'center' },
  title: { fontSize: 17, fontWeight: '800' },
  row: { minHeight: 76, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
});
