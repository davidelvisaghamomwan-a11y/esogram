/**
 * Add account — /settings/account/add
 *
 * Deep link: instaclone://settings/account/add
 *
 * Two real paths, as Instagram has:
 *   Log in to an existing account -> /login
 *   Create a new account          -> /signup
 *
 * After either one, `accountStore.addAccount` puts the account in the list and
 * makes it active, so the feed and profile change at once.
 *
 * This build has no live second sign-up, so the demo accounts below use the
 * same action with a seeded profile. The five-account limit is enforced by the
 * store, not by the screen.
 */
import { StyleSheet, Text, View } from 'react-native';
import { useSettingsPalette } from '@/lib/settingsTheme';
import { MAX_ACCOUNTS, SEED_ACCOUNTS } from '@/lib/mockAccount';
import { useAccountStore } from '@/store/accountStore';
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

export default function AddAccountScreen() {
  const palette = useSettingsPalette();
  const accounts = useAccountStore((state) => state.accounts);
  const addAccount = useAccountStore((state) => state.addAccount);
  const { notice, show } = useNotice();

  const full = accounts.length >= MAX_ACCOUNTS;
  const candidates = SEED_ACCOUNTS.filter(
    (seed) => !accounts.some((account) => account.username === seed.username)
  );

  const add = async (username: string) => {
    const seed = SEED_ACCOUNTS.find((item) => item.username === username);
    if (!seed) return;
    const ok = await addAccount({
      username: seed.username,
      name: seed.name,
      avatar: seed.avatar,
      email: seed.email,
      phone: seed.phone,
      birthday: seed.birthday,
    });
    if (!ok) {
      show(full ? `You can add ${MAX_ACCOUNTS} accounts.` : 'That account is already on this device.');
      return;
    }
    show(`@${seed.username} added`);
    goReplace(`/profile/${seed.username}`);
  };

  return (
    <SettingsScreen title="Add account" subtitle={`${accounts.length} of ${MAX_ACCOUNTS}`}>
      {full ? (
        <View style={[styles.warning, { backgroundColor: palette.row, borderColor: palette.border }]}>
          <Text style={[styles.warningText, { color: palette.text }]}>
            This device has {MAX_ACCOUNTS} accounts, the limit. Remove one in Switch account first.
          </Text>
        </View>
      ) : null}

      <SectionHeader title="Add an account" />
      <SettingsGroup footer="A new account keeps its own token, profile and messages. Switching never logs the other account out.">
        <SettingsRow
          title="Log in to an existing account"
          subtitle="Use the email or username and the password."
          icon="log-in-outline"
          onPress={() => go('/login')}
        />
        <SettingsRow
          title="Create a new account"
          subtitle="Sign up with an email and a username."
          icon="person-add-outline"
          onPress={() => go('/signup')}
        />
      </SettingsGroup>

      <SectionHeader title="Add a demo account" />
      <SettingsGroup footer="No password is needed for these. They use the profiles already in this build.">
        {candidates.length === 0 ? (
          <SettingsRow title="Every demo account is already added" showChevron={false} />
        ) : (
          candidates.map((seed) => (
            <SettingsRow
              key={seed.username}
              title={`@${seed.username}`}
              subtitle={seed.name}
              icon="person-circle-outline"
              showChevron={false}
              right={
                <SettingsInlineButton
                  label={full ? 'Full' : 'Add'}
                  onPress={() => void add(seed.username)}
                  accessibilityLabel={`Add ${seed.username}`}
                />
              }
            />
          ))
        )}
      </SettingsGroup>

      <View style={styles.actions}>
        <SettingsButton label="Switch account" variant="secondary" onPress={() => go('/settings/account/switch')} />
        <SettingsButton label="Back to settings" variant="secondary" onPress={() => go('/settings/account')} />
      </View>

      <SettingsNote
        text={`Up to ${MAX_ACCOUNTS} accounts stay signed in on one device. Each token is kept in expo-secure-store.`}
        icon="key-outline"
      />
      <Notice message={notice} />
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  warning: {
    marginHorizontal: 16,
    marginTop: 14,
    padding: 14,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  warningText: { fontSize: 13, lineHeight: 19 },
  actions: { paddingHorizontal: 16, paddingTop: 18, gap: 8 },
});
