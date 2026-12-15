/**
 * Esogram Accounts Center.
 *
 * Shows the real accounts signed in on this device. Authentication stays with
 * Firebase; app profile and settings data are account-scoped on the Worker.
 */
import { StyleSheet, Text, View } from 'react-native';
import { useSettingsPalette } from '@/lib/settingsTheme';
import { useTheme } from '@/lib/theme';
import { type as typeStyles } from '@/lib/typography';
import { Avatar } from '@/components/Avatar';
import { EsogramLogo } from '@/components/EsogramLogo';
import {
  SectionHeader,
  SettingsGroup,
  SettingsNote,
  SettingsRow,
  SettingsScreen,
} from '@/components/settings/ui';
import { Notice, useNotice } from '@/components/profile/ui';
import { useAccountStore } from '@/store/accountStore';
import { go, goReplace } from '@/utils/navigation';

export default function AccountCenterScreen() {
  const palette = useSettingsPalette();
  const { isDark } = useTheme();
  const { notice, show } = useNotice();
  const accounts = useAccountStore((state) => state.accounts);
  const activeId = useAccountStore((state) => state.activeId);
  const switchAccount = useAccountStore((state) => state.switchAccount);
  const active = accounts.find((account) => account.id === activeId);

  const chooseAccount = async (id: string, username: string) => {
    if (id === activeId) {
      goReplace(`/profile/${username}`);
      return;
    }
    const account = accounts.find((item) => item.id === id);
    if (!account) return;
    const ok = await switchAccount(id);
    if (!ok) {
      show('Could not safely sign out. Try again.');
      return;
    }
    show(`Sign in again to continue as @${username}`);
    goReplace(`/login?email=${encodeURIComponent(account.email)}&username=${encodeURIComponent(account.username)}&switchAccount=1`);
  };

  return (
    <SettingsScreen title="Accounts Center">
      <View style={[styles.hero, { backgroundColor: palette.row, borderColor: palette.border }]}>
        {active ? (
          <Avatar source={active.avatar} name={active.username} size={48} />
        ) : (
          <EsogramLogo showWordmark={false} markWidth={40} tone={isDark ? 'light' : 'dark'} />
        )}
        <View style={{ flex: 1 }}>
          <Text style={[styles.heroTitle, typeStyles.h3, { color: palette.text }]}>
            {active ? `@ ${active.username}` : 'No account signed in'}
          </Text>
          <Text style={[styles.heroText, typeStyles.caption, { color: palette.secondary }]}>
            {active ? active.name : 'Log in or create an account to continue.'}
          </Text>
        </View>
      </View>

      <SectionHeader title="Esogram accounts on this device" />
      <SettingsGroup footer="Accounts saved on this device are login shortcuts. For security, switching signs out the current Firebase session and asks you to authenticate the selected account.">
        {accounts.map((account) => (
          <SettingsRow
            key={account.id}
            title={`@${account.username}`}
            subtitle={account.name}
            icon="person-circle-outline"
            value={account.id === activeId ? 'Current' : 'Switch'}
            onPress={() => void chooseAccount(account.id, account.username)}
          />
        ))}
        {accounts.length === 0 ? (
          <SettingsRow
            title="No account signed in"
            subtitle="Add an existing account or create a new one."
            icon="person-add-outline"
            onPress={() => go('/settings/account/add')}
          />
        ) : null}
      </SettingsGroup>

      <SectionHeader title="Account and security" />
      <SettingsGroup>
        <SettingsRow title="Personal details" subtitle="Name, email, phone and birthday" icon="person-outline" onPress={() => go('/settings/account/personal-details')} />
        <SettingsRow title="Password and security" subtitle="Password, two-factor authentication and sessions" icon="lock-closed-outline" onPress={() => go('/settings/security')} />
        <SettingsRow title="Connected sign-in methods" subtitle="See the providers linked to your Firebase account" icon="key-outline" onPress={() => go('/settings/account-center/connected')} />
      </SettingsGroup>

      <SectionHeader title="Manage accounts" />
      <SettingsGroup>
        <SettingsRow title="Switch account" subtitle="Choose another signed-in Esogram account" icon="swap-horizontal-outline" onPress={() => go('/settings/account/switch')} />
        <SettingsRow title="Add account" subtitle="Log in to another account or create one" icon="person-add-outline" onPress={() => go('/settings/account/add')} />
      </SettingsGroup>

      <SettingsNote
        icon="shield-checkmark-outline"
        text="For security, Esogram verifies the selected account again before changing the active Firebase identity. Profile, settings, posts and messages remain tied to that verified identity."
      />
      <Notice message={notice} />
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  hero: { flexDirection: 'row', alignItems: 'center', gap: 12, margin: 16, padding: 14, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth },
  heroTitle: { fontSize: 16 },
  heroText: { marginTop: 3, lineHeight: 17 },
});
