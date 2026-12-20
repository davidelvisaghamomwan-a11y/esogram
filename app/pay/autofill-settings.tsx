/**
 * Autofill settings — /pay/autofill-settings
 *
 * The spec's "Control your autofill settings" panel as a settings page: the
 * autofill switch, the saved-CVV switch with its device-only note, and the
 * links the spec lists. Nothing leaves the device: values live in this screen.
 */
import { useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader } from '@/components/ui/AppHeader';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { ListRow } from '@/components/ui/ListRow';
import { SPACE } from '@/lib/design';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';
import { go } from '@/utils/navigation';

export default function AutofillSettingsScreen() {
  const theme = useTheme();
  const [autofill, setAutofill] = useState(true);
  const [saveCvv, setSaveCvv] = useState(true);
  const [ads, setAds] = useState(false);

  const switchRow = (
    title: string,
    subtitle: string,
    value: boolean,
    onChange: (next: boolean) => void
  ) => (
    <View style={[styles.row, { borderBottomColor: theme.border }]}>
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
      <AppHeader title="Autofill" subtitle="Browser settings" />
      <View style={styles.content}>
        <Card style={styles.group} padding={0}>
          {switchRow('Autofill forms', 'Fill payment and contact forms for you.', autofill, setAutofill)}
          {switchRow(
            'Save security codes',
            'Your CVV is encrypted and only available for autofill on this device.',
            saveCvv,
            setSaveCvv
          )}
          {switchRow(
            'Use autofill to improve ads',
            'Depending on your Ad preferences, we may use some of your autofill activity to improve ads.',
            ads,
            setAds
          )}
          <ListRow
            title="Saved payment methods"
            subtitle="Cards saved to this account"
            onPress={() => go('/pay/methods')}
            divider={false}
          />
        </Card>

        <Button
          label="Manage saved info"
          variant="secondary"
          onPress={() => go('/settings/account/personal-details')}
          fullWidth
        />

        <Text style={[type.caption, { color: theme.textMuted }]}>
          You can turn off autofill and change additional autofill settings any time in Browser
          settings.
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
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowBody: { flex: 1, gap: SPACE.xxs },
});
