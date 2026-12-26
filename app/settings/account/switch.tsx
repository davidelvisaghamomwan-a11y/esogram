/**
 * Switch account — /settings/account/switch
 *
 * Deep link: esogram://settings/account/switch
 *
 * Five accounts can stay signed in. A tap switches with no logout:
 *   1. `accountStore.switchAccount` reads the other account's keychain token;
 *   2. it moves `profileStore.me`, so the feed, profile, saved items and the
 *      message list change at once;
 *   3. the screen replaces itself with `/profile/:newUsername`.
 *
 * Manage accounts removes one account and its token. The last account cannot be
 * removed here: Log out or Delete handle that.
 */
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { useSettingsPalette } from '@/lib/settingsTheme';
import { MAX_ACCOUNTS } from '@/lib/mockAccount';
import { useAccountStore } from '@/store/accountStore';
import { ApiError, fetchSessionUser } from '@/lib/api';
import {
  SectionHeader,
  SettingsButton,
  SettingsGroup,
  SettingsInlineButton,
  SettingsNote,
  SettingsRow,
  SettingsScreen,
} from '@/components/settings/ui';
import { Notice, useNotice } from '@/components/profile/ui';
import { go, goReplace } from '@/utils/navigation';
import { confirm } from '@/utils/confirm';

export default function SwitchAccountScreen() {
  const palette = useSettingsPalette();
  const accounts = useAccountStore((state) => state.accounts);
  const activeId = useAccountStore((state) => state.activeId);
  const switchAccount = useAccountStore((state) => state.switchAccount);
  const removeAccount = useAccountStore((state) => state.removeAccount);
  const { notice, show } = useNotice();
  const [managing, setManaging] = useState(false);

  const choose = async (id: string, username: string) => {
    if (id === activeId) {
      goReplace(`/profile/${username}`);
      return;
    }
    const ok = await switchAccount(id);
    if (!ok) {
      show(`@${username} has no saved login. Log in to this account again to restore it.`);
      return;
    }
    // The Worker decides whether this phone is trusted for the new account.
    // A two-factor account that is not trusted must prove its code first.
    try {
      await fetchSessionUser();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'two_factor_required') {
        show(`Enter the authenticator code to finish switching to @${username}`);
        goReplace('/login');
        return;
      }
    }
    show(`Switched to @${username}`);
    goReplace(`/profile/${username}`);
  };

  const remove = async (id: string, username: string) => {
    const ok = await confirm({
      title: `Remove @${username}?`,
      message: 'This account is removed from this device. Use Log in to add it again.',
      confirmLabel: 'Remove',
      destructive: true,
    });
    if (!ok) return;
    await removeAccount(id);
    show(`@${username} removed from this device`);
  };

  return (
    <SettingsScreen title="Switch account" subtitle={`${accounts.length} of ${MAX_ACCOUNTS} accounts`}>
      <SectionHeader title="Accounts on this device" />
      <SettingsGroup footer="Each account keeps its own login token in the device keychain.">
        {accounts.map((account) => {
          const active = account.id === activeId;
          return (
            <SettingsRow
              key={account.id}
              title={`@${account.username}`}
              subtitle={account.name}
              showChevron={false}
              onPress={() => void choose(account.id, account.username)}
              right={
                managing ? (
                  accounts.length > 1 ? (
                    <SettingsInlineButton
                      label="Remove"
                      destructive
                      onPress={() => void remove(account.id, account.username)}
                      accessibilityLabel={`Remove ${account.username}`}
                    />
                  ) : null
                ) : active ? (
                  <View style={styles.badge}>
                    <Ionicons name="checkmark-circle" size={18} color={palette.accent} />
                    <Text style={[styles.badgeText, { color: palette.accent }]}>Logged in</Text>
                  </View>
                ) : (
                  <Ionicons name="swap-horizontal" size={18} color={palette.secondary} />
                )
              }
            />
          );
        })}
        {accounts.length === 0 ? (
          <SettingsRow title="No account signed in" subtitle="Add one to continue." showChevron={false} />
        ) : null}
      </SettingsGroup>

      {/* Avatar row: the switcher shows a photo next to each handle. */}
      <SectionHeader title="Photos" />
      <View style={[styles.avatars, { backgroundColor: palette.row, borderColor: palette.border }]}>
        {accounts.map((account) => (
          <View key={account.id} style={styles.avatarItem}>
            <Image source={{ uri: account.avatar }} style={styles.avatar} />
            <Text
              style={[styles.avatarHandle, { color: account.id === activeId ? palette.accent : palette.secondary }]}
              numberOfLines={1}>
              @{account.username}
            </Text>
          </View>
        ))}
      </View>

      <View style={styles.actions}>
        <SettingsButton label="Add account" onPress={() => go('/settings/account/add')} />
        <SettingsButton
          label={managing ? 'Done' : 'Manage accounts'}
          variant="secondary"
          onPress={() => setManaging((value) => !value)}
        />
        <SettingsButton
          label="Account settings"
          variant="secondary"
          onPress={() => go('/settings')}
        />
      </View>

      <SettingsNote
        text="Switching does not log out the account you leave. It stays signed in until you remove it or log out."
        icon="information-circle-outline"
      />
      <Notice message={notice} />
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  badgeText: { fontSize: 12, fontWeight: '700' },
  avatars: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 16,
    padding: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  avatarItem: { alignItems: 'center', width: 64, gap: 4 },
  avatar: { width: 60, height: 60, borderRadius: 30, backgroundColor: '#EFEFEF' },
  avatarHandle: { fontSize: 11, maxWidth: 64 },
  actions: { paddingHorizontal: 16, paddingTop: 18, gap: 8 },
});
