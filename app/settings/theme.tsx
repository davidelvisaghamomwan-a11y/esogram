/**
 * Theme — /settings/theme
 *
 * Deep link: instaclone://settings/theme
 *
 * Writes the global `ThemeProvider` (lib/theme.tsx), which every screen reads,
 * and mirrors the choice in the settings store for the menu subtitle.
 * `System` follows the phone and changes while the app is open.
 */
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme, type ThemeMode } from '@/lib/theme';
import { useSettingsStore, type ThemeChoice } from '@/store/settingsStore';
import {
  SectionHeader,
  SettingsChoiceRow,
  SettingsGroup,
  SettingsNote,
  SettingsScreen,
} from '@/components/settings/ui';
import { Notice, useNotice } from '@/components/profile/ui';

const OPTIONS: { mode: ThemeMode; title: string; body: string }[] = [
  { mode: 'light', title: 'Light', body: 'White background, black text.' },
  { mode: 'dark', title: 'Dark', body: 'Black background, light text.' },
  { mode: 'system', title: 'System', body: 'Follow the phone setting.' },
];

function PreviewCard({ mode }: { mode: ThemeMode }) {
  const theme = useTheme();
  // The mini card shows the palette of its own option, not the active one.
  const colors = theme.palette[mode];
  return (
    <View
      style={[
        styles.preview,
        { backgroundColor: colors.background, borderColor: colors.border },
      ]}>
      <View style={[styles.previewDot, { backgroundColor: colors.accent }]} />
      <View style={{ flex: 1, gap: 5 }}>
        <View style={[styles.previewLine, { backgroundColor: colors.text, width: '46%' }]} />
        <View style={[styles.previewLine, { backgroundColor: colors.textMuted, width: '72%', height: 5 }]} />
      </View>
      <Ionicons name="heart" size={18} color={colors.danger} />
    </View>
  );
}

export default function ThemeScreen() {
  const theme = useTheme();
  const stored = useSettingsStore((state) => state.theme);
  const updateSetting = useSettingsStore((state) => state.updateSetting);
  const { notice } = useNotice();

  const choose = (mode: ThemeMode) => {
    theme.setMode(mode);
    updateSetting('theme', mode as ThemeChoice);
  };

  return (
    <SettingsScreen title="Theme">
      <SectionHeader title="Appearance" />
      <SettingsGroup footer="The choice is saved on this device and applies to every screen at once.">
        {OPTIONS.map((option) => (
          <SettingsChoiceRow
            key={option.mode}
            title={option.title}
            subtitle={option.body}
            selected={theme.mode === option.mode}
            onPress={() => choose(option.mode)}
            right={theme.mode === option.mode ? <PreviewCard mode={option.mode} /> : null}
          />
        ))}
      </SettingsGroup>

      <SectionHeader title="Preview" />
      <View
        style={[
          styles.previewLarge,
          { backgroundColor: theme.background, borderColor: theme.border },
        ]}>
        <View style={[styles.previewHeader, { backgroundColor: theme.surface }]}>
          <Text style={[styles.previewTitle, { color: theme.text }]}>Preview</Text>
          <Ionicons name="moon" size={16} color={theme.textMuted} />
        </View>
        <View style={styles.previewRow}>
          <View style={[styles.previewAvatar, { backgroundColor: theme.skeleton }]} />
          <View style={{ flex: 1, gap: 6 }}>
            <View style={[styles.previewLine, { backgroundColor: theme.text, width: '58%' }]} />
            <View style={[styles.previewLine, { backgroundColor: theme.textMuted, width: '84%', height: 5 }]} />
          </View>
        </View>
        <Text style={[styles.previewBody, { color: theme.textMuted }]}>
          This card uses the same tokens as the list behind it.
        </Text>
      </View>
      <SettingsNote
        text={`Saved choice: ${stored}. The phone is currently ${theme.isDark ? 'dark' : 'light'}.`}
        icon="contrast-outline"
      />
      <Notice message={notice} />
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  preview: {
    width: 86,
    height: 46,
    borderRadius: 7,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
  },
  previewDot: { width: 15, height: 15, borderRadius: 8 },
  previewLine: { height: 7, borderRadius: 3 },
  previewLarge: {
    marginHorizontal: 16,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    paddingBottom: 16,
  },
  previewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 14,
  },
  previewTitle: { fontSize: 15, fontWeight: '700' },
  previewRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14 },
  previewAvatar: { width: 34, height: 34, borderRadius: 17 },
  previewBody: { fontSize: 12, lineHeight: 17, paddingHorizontal: 14, paddingTop: 12 },
});
