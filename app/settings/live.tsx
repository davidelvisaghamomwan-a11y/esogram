import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLiveUpgradeStore } from '@/store/liveUpgradeStore';
import { useTheme } from '@/lib/theme';
import { useLayout, TOUCH_TARGET } from '@/lib/layout';

export default function LiveSettingsScreen() {
  const theme = useTheme();
  const layout = useLayout();
  const preferences = useLiveUpgradeStore((state) => state.preferences);
  const update = useLiveUpgradeStore((state) => state.updatePreferences);
  const rows = [
    { key: 'allowGifts', title: 'Allow gifts', description: 'Let viewers send gifts during your broadcasts.' },
    { key: 'allowHearts', title: 'Allow hearts', description: 'Let viewers send hearts during your broadcasts.' },
    { key: 'showGiftBanner', title: 'Show gift banners', description: 'Display gift celebration banners while live.' },
    { key: 'heartSound', title: 'Heart sound', description: 'Enable a sound cue when hearts arrive.' },
    { key: 'saveReplayByDefault', title: 'Save replay by default', description: 'Keep the Cloudflare recording after a broadcast ends.' },
  ] as const;
  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.background }]}>
      <View style={[styles.header, { paddingHorizontal: layout.gutter, borderColor: theme.border }]}>
        <Pressable onPress={() => router.back()} style={styles.back}><Text style={{ color: theme.text, fontSize: 24 }}>‹</Text></Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Live settings</Text><View style={styles.back} />
      </View>
      <ScrollView contentContainerStyle={{ padding: layout.gutter, gap: 12 }}>
        {rows.map((row) => (
          <View key={row.key} style={[styles.row, { borderColor: theme.border }]}>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={{ color: theme.text, fontSize: 14, fontWeight: '800' }}>{row.title}</Text>
              <Text style={{ color: theme.textMuted, fontSize: 12, lineHeight: 17 }}>{row.description}</Text>
            </View>
            <Switch value={preferences[row.key]} onValueChange={(value) => update({ [row.key]: value })} trackColor={{ true: theme.accent, false: theme.skeleton }} />
          </View>
        ))}
        <Text style={{ color: theme.textMuted, fontSize: 12, lineHeight: 18 }}>These preferences are saved on this device. Server-side gift availability and moderation permissions are still enforced by the Worker.</Text>
      </ScrollView>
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
