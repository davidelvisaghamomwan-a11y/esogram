/**
 * Font licenses — /settings/licenses
 * Deep link: esogram://settings/licenses
 */
import { StyleSheet, Text, View } from 'react-native';
import { SettingsScreen } from '@/components/settings/ui';
import { useSettingsPalette } from '@/lib/settingsTheme';
import { FONT_NOTICES, OFL_LICENSE_TEXT } from '@/lib/fontLicenses';

export default function LicensesScreen() {
  const palette = useSettingsPalette();
  return (
    <SettingsScreen title="Licenses">
      <View style={styles.page}>
        <Text style={[styles.updated, { color: palette.secondary }]}>
          Font notices and license information
        </Text>

        {FONT_NOTICES.map((font) => (
          <View key={font.id} style={[styles.card, { backgroundColor: palette.row, borderColor: palette.border }]}>
            <Text style={[styles.heading, { color: palette.text }]}>{font.name}</Text>
            <Text style={[styles.role, { color: palette.secondary }]}>{font.role}</Text>
            <Text style={[styles.body, { color: palette.text }]}>{font.copyright}</Text>
            <Text style={[styles.body, { color: palette.text }]}>{font.license}</Text>
          </View>
        ))}

        <View style={styles.section}>
          <Text style={[styles.heading, { color: palette.text }]}>SIL Open Font License 1.1</Text>
          <Text style={[styles.license, { color: palette.text }]}>{OFL_LICENSE_TEXT}</Text>
        </View>
      </View>
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 24, gap: 14 },
  updated: { fontSize: 12, marginBottom: 2 },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: 14, gap: 4 },
  section: { gap: 8, marginTop: 4 },
  heading: { fontSize: 15, fontWeight: '700' },
  role: { fontSize: 12, marginBottom: 4 },
  body: { fontSize: 13, lineHeight: 19 },
  license: { fontSize: 12, lineHeight: 18 },
});
