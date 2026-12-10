/**
 * Account Center — /settings/account
 *
 * Deep link: instaclone://settings/account
 *
 * Personal details open one at a time in a sheet. Save writes the store (so
 * every screen sees the new name at once), AsyncStorage and
 * PATCH /api/settings/account.
 */
import { useState } from 'react';
import { Image, Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSettingsPalette } from '@/lib/settingsTheme';
import type { PersonalDetails } from '@/store/settingsStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useProfileStore } from '@/store/profileStore';
import {
  SectionHeader,
  SettingsButton,
  SettingsGroup,
  SettingsNote,
  SettingsRow,
  SettingsScreen,
} from '@/components/settings/ui';
import { Notice, Sheet, useNotice } from '@/components/profile/ui';
import { go } from '@/utils/navigation';

type Field = keyof PersonalDetails;

const FIELDS: {
  key: Field;
  label: string;
  icon: 'person-outline' | 'mail-outline' | 'call-outline' | 'calendar-outline';
  placeholder: string;
  keyboard: 'default' | 'email-address' | 'phone-pad' | 'numbers-and-punctuation';
}[] = [
  { key: 'name', label: 'Name', icon: 'person-outline', placeholder: 'Your name', keyboard: 'default' },
  { key: 'email', label: 'Email', icon: 'mail-outline', placeholder: 'you@example.com', keyboard: 'email-address' },
  { key: 'phone', label: 'Phone number', icon: 'call-outline', placeholder: '+351 900 000 000', keyboard: 'phone-pad' },
  { key: 'birthday', label: 'Date of birth', icon: 'calendar-outline', placeholder: '1994-05-12', keyboard: 'numbers-and-punctuation' },
];

export default function AccountCenterScreen() {
  const palette = useSettingsPalette();
  const me = useProfileStore((state) => state.me);
  const account = useProfileStore((state) => state.users[state.me]);
  const personal = useSettingsStore((state) => state.personal);
  const updatePersonal = useSettingsStore((state) => state.updatePersonal);
  const twoFactor = useSettingsStore((state) => state.twoFactor);
  const lastPasswordChange = useSettingsStore((state) => state.lastPasswordChange);
  const { notice, show } = useNotice();
  const [editing, setEditing] = useState<Field | null>(null);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');

  const field = FIELDS.find((item) => item.key === editing);

  const startEdit = (key: Field) => {
    setEditing(key);
    setDraft(personal[key]);
    setError('');
  };

  const save = () => {
    if (!field) return;
    const value = draft.trim();
    if (!value) {
      setError('This field cannot be empty.');
      return;
    }
    if (field.key === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      setError('Enter a valid email address.');
      return;
    }
    if (field.key === 'phone' && value.replace(/\D/g, '').length < 7) {
      setError('Enter a valid phone number.');
      return;
    }
    if (field.key === 'birthday' && !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      setError('Use the form YYYY-MM-DD.');
      return;
    }
    updatePersonal({ [field.key]: value });
    setEditing(null);
    show(`${field.label} updated`);
  };

  return (
    <SettingsScreen title="Account Center">
      <SettingsGroup>
        <Pressable
          onPress={() => go(`/profile/${me}`)}
          accessibilityRole="button"
          accessibilityLabel={`Open profile ${me}`}
          style={({ pressed }) => [
            styles.profileRow,
            { backgroundColor: pressed ? palette.pressed : palette.row },
          ]}>
          <Image source={{ uri: account?.avatar }} style={styles.avatar} />
          <View style={styles.profileBody}>
            <Text style={[styles.name, { color: palette.text }]} numberOfLines={1}>
              {personal.name}
            </Text>
            <Text style={[styles.handle, { color: palette.secondary }]}>@{me}</Text>
            <Text style={[styles.hint, { color: palette.accent }]}>View profile</Text>
          </View>
          <Text style={{ color: palette.secondary, fontSize: 20 }}>›</Text>
        </Pressable>
      </SettingsGroup>

      <SectionHeader title="Personal details" />
      <SettingsGroup footer="Changes here also save to the server with PATCH /api/settings/account.">
        {FIELDS.map((item) => (
          <SettingsRow
            key={item.key}
            title={item.label}
            icon={item.icon}
            value={personal[item.key]}
            onPress={() => startEdit(item.key)}
            accessibilityLabel={`Edit ${item.label}`}
          />
        ))}
      </SettingsGroup>
      <SettingsNote text="Your email and phone stay private. They are only used for login and security alerts." icon="lock-closed-outline" />

      <SectionHeader title="Security and accounts" />
      <SettingsGroup>
        <SettingsRow
          title="Password and security"
          subtitle={
            twoFactor
              ? 'Two-factor authentication is on.'
              : 'Last password change on this account.'
          }
          icon="key-outline"
          value={new Date(lastPasswordChange).toLocaleDateString()}
          onPress={() => go('/settings/security')}
        />
        <SettingsRow
          title="Meta Accounts Center"
          subtitle="Connected accounts and payments"
          icon="link-outline"
          onPress={() =>
            void Linking.openURL('https://instaclone.app/accounts-center').catch(() =>
              show('Could not open that page.')
            )
          }
        />
        <SettingsRow
          title="Deactivation or deletion"
          subtitle="Deactivate for now, or delete permanently"
          icon="trash-outline"
          destructive
          onPress={() => go('/settings/delete-account')}
        />
      </SettingsGroup>

      <View style={styles.footer}>
        <SettingsButton label="Back to settings" variant="secondary" onPress={() => go('/settings')} />
      </View>

      <Sheet
        visible={editing !== null}
        onClose={() => setEditing(null)}
        title={field ? `Edit ${field.label.toLowerCase()}` : undefined}>
        <Text style={[styles.sheetLabel, { color: palette.secondary }]}>{field?.label}</Text>
        <TextInput
          value={draft}
          onChangeText={(value) => {
            setDraft(value);
            setError('');
          }}
          placeholder={field?.placeholder}
          placeholderTextColor={palette.secondary}
          keyboardType={field?.keyboard}
          autoCapitalize={field?.key === 'email' ? 'none' : 'words'}
          autoCorrect={false}
          accessibilityLabel={field?.label}
          style={[
            styles.input,
            {
              color: palette.text,
              backgroundColor: palette.input,
              borderColor: error ? palette.danger : palette.border,
            },
          ]}
        />
        {error ? <Text style={[styles.error, { color: palette.danger }]}>{error}</Text> : null}
        <View style={styles.sheetActions}>
          <SettingsButton label="Save" onPress={save} />
        </View>
      </Sheet>

      <Notice message={notice} />
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  avatar: { width: 64, height: 64, borderRadius: 32, backgroundColor: '#EFEFEF' },
  profileBody: { flex: 1, minWidth: 0 },
  name: { fontSize: 17, fontWeight: '700' },
  handle: { fontSize: 14, marginTop: 2 },
  hint: { fontSize: 13, fontWeight: '600', marginTop: 4 },
  footer: { paddingHorizontal: 16, paddingTop: 26 },
  sheetLabel: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6 },
  input: {
    minHeight: 48,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    paddingHorizontal: 12,
    fontSize: 16,
    marginTop: 8,
  },
  error: { fontSize: 12, marginTop: 6 },
  sheetActions: { paddingTop: 14 },
});
