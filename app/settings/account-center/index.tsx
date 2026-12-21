/**
 * Connected accounts — /settings/account-center
 *   esogram://settings/account-center
 *
 * Lists the accounts connected to this Esogram account. The shared details and
 * login rows from the old Accounts Center now live in Settings and activity.
 */
import {
  SectionHeader,
  SettingsGroup,
  SettingsNote,
  SettingsRow,
  SettingsScreen,
} from '@/components/settings/ui';
import { Notice, useNotice } from '@/components/profile/ui';
import { META_ACCOUNTS } from '@/lib/mockAll';
import { useProfileStore } from '@/store/profileStore';
import { useSettingsStore } from '@/store/settingsStore';
import { go } from '@/utils/navigation';

export default function ConnectedAccountsScreen() {
  const { notice, show } = useNotice();
  const me = useProfileStore((state) => state.me);
  const facebookConnected = useSettingsStore((state) => state.facebookConnected);
  const updateSetting = useSettingsStore((state) => state.updateSetting);

  const accounts = META_ACCOUNTS.map((account) => {
    if (account.provider === 'esogram') return { ...account, handle: me || account.handle, connected: true };
    if (account.provider === 'facebook') return { ...account, connected: facebookConnected };
    return { ...account, handle: me || account.handle, connected: true };
  });

  const toggleFacebook = () => {
    const next = !facebookConnected;
    updateSetting('facebookConnected', next);
    show(next ? 'Facebook connected' : 'Facebook disconnected');
  };

  return (
    <SettingsScreen title="Connected accounts">
      <SectionHeader title="Accounts" />
      <SettingsGroup footer="A connected account can share posts and stories across apps.">
        {accounts.map((account) => (
          <SettingsRow
            key={account.provider}
            title={`${account.name} — ${account.handle}`}
            subtitle={
              account.provider === 'facebook'
                ? account.connected
                  ? 'Connected'
                  : 'Not connected'
                : 'Connected'
            }
            icon={
              account.provider === 'facebook'
                ? 'logo-facebook'
                : account.provider === 'threads'
                  ? 'at-outline'
                  : 'person-circle-outline'
            }
            value={account.connected ? 'Connected' : 'Connect'}
            onPress={
              account.provider === 'facebook'
                ? toggleFacebook
                : () =>
                    go(
                      account.provider === 'threads'
                        ? '/settings/account-center/connected'
                        : `/profile/${encodeURIComponent(me)}/edit`
                    )
            }
          />
        ))}
      </SettingsGroup>

      <SettingsNote
        icon="shield-checkmark-outline"
        text="Esogram and Facebook are separate apps with separate passwords. Connecting one does not change the other unless you choose a shared setting."
      />
      <Notice message={notice} />
    </SettingsScreen>
  );
}
