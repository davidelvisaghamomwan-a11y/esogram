/**
 * Browser settings — /browser/settings
 *
 * Autofill, site permissions and clear-data controls for the in-app browser.
 * Each switch changes its own state; the page links to the payment settings.
 */
import { useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader } from '@/components/ui/AppHeader';
import { Card } from '@/components/ui/Card';
import { ListRow } from '@/components/ui/ListRow';
import { SPACE } from '@/lib/design';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';
import { go } from '@/utils/navigation';

export default function BrowserSettingsScreen() {
  const theme = useTheme();
  const [autofill, setAutofill] = useState(true);
  const [reader, setReader] = useState(false);
  const [blockPopups, setBlockPopups] = useState(true);

  const row = (title: string, subtitle: string, value: boolean, onChange: (next: boolean) => void, last = false) => (
    <View
      style={[
        styles.row,
        { borderBottomColor: theme.border, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth },
      ]}>
      <View style={styles.rowBody}>
        <Text style={[type.label, { color: theme.text }]}>{title}</Text>
        <Text style={[type.caption, { color: theme.textMuted }]}>{subtitle}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        accessibilityLabel={title}
        trackColor={{ true: theme.accent, false: theme.border }}
        thumbColor="#FFFFFF"
      />
    </View>
  );

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['bottom']}>
      <AppHeader title="Browser settings" />
      <View style={styles.content}>
        <Card style={styles.group} padding={0}>
          {row('Autofill', 'Fill forms with saved payment and contact info.', autofill, setAutofill)}
          {row('Open in reader mode', 'Show the text of a page first.', reader, setReader)}
          {row('Block pop-ups', 'Stop a site from opening a second page.', blockPopups, setBlockPopups, true)}
        </Card>

        <Card style={styles.group} padding={0}>
          <ListRow
            title="Saved payment methods"
            subtitle="Cards, CVVs and billing addresses"
            onPress={() => go('/pay/methods')}
          />
          <ListRow
            title="Site permissions"
            subtitle="Camera, microphone and location"
            onPress={() => go('/browser/camera-access')}
          />
          <ListRow
            title="Clear browsing data"
            subtitle="History, cookies and cached images"
            onPress={() => undefined}
            divider={false}
          />
        </Card>

        <Text style={[type.caption, { color: theme.textMuted }]}>
          Permissions you give on one site do not apply to another site.
        </Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: SPACE.lg, gap: SPACE.md },
  group: { overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.md,
    paddingHorizontal: SPACE.lg,
    paddingVertical: SPACE.md,
    minHeight: SPACE.giant,
  },
  rowBody: { flex: 1, gap: SPACE.xxs },
});
