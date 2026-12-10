/**
 * Advanced settings — /create/advanced-settings
 * (instaclone://create/advanced-settings)
 *
 * Each switch writes to createStore, so the caption screen and the published
 * post both see the choice. Learn More opens the help page.
 */
import { Ionicons } from '@expo/vector-icons';
import { Linking, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useCreateStore, type CreateSettings } from '@/store/createStore';
import { CreateHeader } from '@/components/create/ui';
import { goBack } from '@/utils/navigation';

const ROWS: { key: keyof CreateSettings; title: string; body: string }[] = [
  { key: 'hideLikes', title: 'Hide like counts', body: 'People cannot see how many likes this post has.' },
  { key: 'disableComments', title: 'Turn off commenting', body: 'No one can comment on this post.' },
  { key: 'hideFromFeed', title: 'Hide from feed', body: 'The post goes to your archive as soon as it is shared.' },
  { key: 'allowRemix', title: 'Allow remixing', body: 'Other people can remix your reel or video.' },
];

export default function AdvancedSettingsScreen() {
  const theme = useTheme();
  const settings = useCreateStore((state) => state.settings);
  const setSetting = useCreateStore((state) => state.setSetting);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <CreateHeader title="Advanced settings" onBack={() => goBack('/create/caption')} />
      <ScrollView contentContainerStyle={{ paddingVertical: 8 }}>
        {ROWS.map((row) => (
          <View key={row.key} style={[styles.row, { borderBottomColor: theme.border }]}>
            <View style={styles.body}>
              <Text style={[styles.title, { color: theme.text }]}>{row.title}</Text>
              <Text style={[styles.sub, { color: theme.textMuted }]}>{row.body}</Text>
            </View>
            <Switch
              value={settings[row.key]}
              onValueChange={(value) => setSetting(row.key, value)}
              trackColor={{ true: theme.accent }}
              accessibilityLabel={row.title}
            />
          </View>
        ))}

        <Pressable
          onPress={() => void Linking.openURL('https://instaclone.app/help/advanced-settings')}
          style={[styles.linkRow, { borderBottomColor: theme.border }]}
          accessibilityRole="link">
          <Text style={[styles.linkText, { color: theme.accent }]}>Learn more</Text>
          <Ionicons name="open-outline" size={18} color={theme.accent} />
        </Pressable>

        <Text style={[styles.note, { color: theme.textMuted }]}>
          These choices apply to this post only.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  body: { flex: 1 },
  title: { fontSize: 15, fontWeight: '600' },
  sub: { fontSize: 12, marginTop: 3, lineHeight: 17 },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  linkText: { fontSize: 15, fontWeight: '600' },
  note: { fontSize: 12, padding: 16 },
});
