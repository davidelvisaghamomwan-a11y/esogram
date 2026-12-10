/**
 * Account type — /settings/account-type
 *
 * Deep link: instaclone://settings/account-type
 *
 * Personal, Creator or Business. The choice unlocks the professional rows
 * (Insights, contact buttons) and is saved with PATCH /api/settings/account-type.
 */
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSettingsPalette } from '@/lib/settingsTheme';
import { useSettingsStore, type AccountKind } from '@/store/settingsStore';
import { saveAccountType } from '@/lib/settingsApi';
import {
  SectionHeader,
  SettingsGroup,
  SettingsNote,
  SettingsRow,
  SettingsScreen,
} from '@/components/settings/ui';
import { Notice, useNotice } from '@/components/profile/ui';
import { go } from '@/utils/navigation';

const TYPES: {
  value: AccountKind;
  title: string;
  body: string;
  icon: 'person-outline' | 'star-outline' | 'briefcase-outline';
}[] = [
  {
    value: 'personal',
    title: 'Personal',
    body: 'For friends and family. The default for a new account.',
    icon: 'person-outline',
  },
  {
    value: 'creator',
    title: 'Creator',
    body: 'Insights, a contact button and tools for growing an audience.',
    icon: 'star-outline',
  },
  {
    value: 'business',
    title: 'Business',
    body: 'Insights, a category label and a contact button for a shop or brand.',
    icon: 'briefcase-outline',
  },
];

export default function AccountTypeScreen() {
  const palette = useSettingsPalette();
  const accountType = useSettingsStore((state) => state.accountType);
  const updateSetting = useSettingsStore((state) => state.updateSetting);
  const { notice, show } = useNotice();

  const choose = (value: AccountKind) => {
    if (value === accountType) return;
    updateSetting('accountType', value);
    void saveAccountType(value).catch(() => {});
    show(`Account switched to ${value}`);
  };

  return (
    <SettingsScreen title="Account type">
      <SectionHeader title="Your account" />
      <SettingsGroup footer="You can switch back to Personal at any time. Posts and followers are kept.">
        {TYPES.map((item) => {
          const selected = accountType === item.value;
          return (
            <Pressable
              key={item.value}
              onPress={() => choose(item.value)}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={item.title}
              style={({ pressed }) => [
                styles.row,
                {
                  backgroundColor: pressed ? palette.pressed : palette.row,
                  borderBottomColor: palette.border,
                },
              ]}>
              <Ionicons name={item.icon} size={24} color={palette.text} />
              <View style={styles.body}>
                <Text style={[styles.title, { color: palette.text }]}>{item.title}</Text>
                <Text style={[styles.bodyText, { color: palette.secondary }]}>{item.body}</Text>
              </View>
              <Ionicons
                name={selected ? 'checkmark-circle' : 'ellipse-outline'}
                size={22}
                color={selected ? palette.accent : palette.border}
              />
            </Pressable>
          );
        })}
      </SettingsGroup>

      <SectionHeader title="Professional tools" />
      <SettingsGroup>
        <SettingsRow
          title="Insights"
          subtitle={accountType === 'personal' ? 'Switch to Creator or Business to use it.' : 'Reach and engagement for your account.'}
          icon="bar-chart-outline"
          onPress={() => go('/settings/insights')}
        />
        <SettingsRow
          title="Account status"
          subtitle="Check the standing of this account."
          icon="checkmark-circle-outline"
          onPress={() => go('/settings/account-status')}
        />
      </SettingsGroup>
      <SettingsNote text="Professional accounts show a category under the name. This demo does not add a contact button to the profile." icon="information-circle-outline" />
      <View style={styles.spacer} />
      <Notice message={notice} />
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  body: { flex: 1, gap: 3 },
  title: { fontSize: 16, fontWeight: '600' },
  bodyText: { fontSize: 13, lineHeight: 18 },
  spacer: { height: 18 },
});
