/**
 * Accounts Center — /settings/account-center
 *   instaclone://settings/account-center
 *
 * One place for the Meta accounts and the shared settings. Facebook can be
 * connected and disconnected locally; the other cards link to the shared
 * personal-details and security screens.
 */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { META_ACCOUNTS, type MetaAccount } from '@/lib/mockAll';
import { useSettingsPalette } from '@/lib/settingsTheme';
import {
  SectionHeader,
  SettingsGroup,
  SettingsNote,
  SettingsRow,
  SettingsScreen,
} from '@/components/settings/ui';
import { Notice, useNotice } from '@/components/profile/ui';
import { go } from '@/utils/navigation';

export default function AccountCenterScreen() {
  const palette = useSettingsPalette();
  const { notice, show } = useNotice();
  const [accounts, setAccounts] = useState<MetaAccount[]>(META_ACCOUNTS);

  const facebook = accounts.find((account) => account.provider === 'facebook');

  const toggleFacebook = () => {
    setAccounts((rows) =>
      rows.map((row) =>
        row.provider === 'facebook' ? { ...row, connected: !row.connected } : row
      )
    );
    show(facebook?.connected ? 'Facebook disconnected' : 'Facebook connected');
  };

  return (
    <SettingsScreen title="Accounts Center">
      <View style={[styles.hero, { backgroundColor: palette.row, borderColor: palette.border }]}>
        <View style={styles.metaLogo}>
          <Text style={styles.metaText}>∞</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.heroTitle, { color: palette.text }]}>Meta Accounts Center</Text>
          <Text style={[styles.heroText, { color: palette.secondary }]}>
            Manage connected experiences and shared details across apps.
          </Text>
        </View>
      </View>

      <SectionHeader title="Accounts" />
      <SettingsGroup footer="A connected account can share posts and stories across apps.">
        {accounts.map((account) => (
          <SettingsRow
            key={account.provider}
            title={`${account.name} — ${account.handle}`}
            subtitle={account.provider === 'facebook' ? (account.connected ? 'Connected' : 'Not connected') : 'Connected'}
            icon={account.provider === 'facebook' ? 'logo-facebook' : account.provider === 'threads' ? 'at-outline' : 'logo-instagram'}
            value={account.connected ? 'Connected' : 'Connect'}
            onPress={account.provider === 'facebook' ? toggleFacebook : () => go(account.provider === 'threads' ? '/settings/account-center/connected' : '/settings/account/personal-details')}
          />
        ))}
      </SettingsGroup>

      <SectionHeader title="Shared details" />
      <SettingsGroup>
        <SettingsRow title="Personal details" subtitle="Name, email, phone, birthday" icon="person-outline" onPress={() => go('/settings/account/personal-details')} />
        <SettingsRow title="Password and security" subtitle="Password, 2FA, login activity" icon="lock-closed-outline" onPress={() => go('/settings/security')} />
        <SettingsRow title="Ad preferences" subtitle="Why you see an ad, hidden topics" icon="options-outline" onPress={() => go('/settings/account-center/ads')} />
        <SettingsRow title="Connected experiences" subtitle="Share posts and stories across apps" icon="git-network-outline" onPress={() => go('/settings/account-center/connected')} />
      </SettingsGroup>

      <SectionHeader title="Login" />
      <SettingsGroup>
        <SettingsRow title="Login with Meta accounts" subtitle="Use Facebook to log into Instagram" icon="key-outline" onPress={() => go('/settings/account-center/connected')} />
        <SettingsRow title="Switch account" subtitle={`${accounts.filter((row) => row.connected).length} connected accounts`} icon="swap-horizontal-outline" onPress={() => show('Account switcher opened')} />
      </SettingsGroup>

      <SettingsNote
        icon="shield-checkmark-outline"
        text="Instagram and Facebook are separate apps with separate passwords. Connecting one does not change the other unless you choose a shared setting."
      />
      <Notice message={notice} />
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  hero: { flexDirection: 'row', alignItems: 'center', gap: 12, margin: 16, padding: 14, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth },
  metaLogo: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#0866FF', alignItems: 'center', justifyContent: 'center' },
  metaText: { color: '#FFFFFF', fontSize: 26, fontWeight: '700' },
  heroTitle: { fontSize: 16, fontWeight: '700' },
  heroText: { fontSize: 12, marginTop: 3, lineHeight: 17 },
});
