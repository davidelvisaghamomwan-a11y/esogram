/**
 * Settings — /settings
 *
 * Deep links: esogram://settings, https://esogram.app/settings
 *
 * The main menu is data-driven from `lib/settingsData.ts`, so every row here is
 * also a deep link:
 *   /settings/account        Account Center
 *   /settings/privacy        Account privacy
 *   /settings/security       Password, 2FA, devices
 *   /settings/blocked        Blocked users
 *   /settings/notifications  Notification settings
 *   /settings/activity       Likes, comments, recently deleted
 *   /settings/data           Download your data
 *   /settings/data-usage     Storage and data saver
 *   /settings/language       Language
 *   /settings/theme          Light / Dark / System
 *   /settings/help, /settings/about, /settings/account-status
 *   /profile/:username/saved, /profile/:username/archive
 *   /login                   Add account
 *   /settings/delete-account Deactivate or delete
 *
 * Log Out clears the Firebase session and every secure token, then replaces the
 * screen with /login so Back cannot return to a signed-out Settings page.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { Image, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/lib/theme';
import { type as typeStyles } from '@/lib/typography';
import { SESSION_STORAGE_KEY } from '@/lib/session';
import { signOut } from '@/lib/api';
import { clearSecureTokens } from '@/lib/secureTokens';
import {
  ACCOUNT_LINKS,
  SETTINGS_GROUPS,
  resolveSettingsPath,
  type SettingsLink,
} from '@/lib/settingsData';
import { useSettingsPalette } from '@/lib/settingsTheme';
import { useProfileStore } from '@/store/profileStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useNotificationStore } from '@/store/notificationStore';
import {
  SectionHeader,
  SettingsGroup,
  SettingsRow,
  SettingsScreen,
  SettingsSearchLink,
} from '@/components/settings/ui';
import { Notice, useNotice } from '@/components/profile/ui';
import { go, goReplace } from '@/utils/navigation';
import { confirm } from '@/utils/confirm';

export default function SettingsMainScreen() {
  const palette = useSettingsPalette();
  const theme = useTheme();
  const me = useProfileStore((state) => state.me);
  const account = useProfileStore((state) => state.users[state.me]);
  const privateAccount = useSettingsStore((state) => state.privateAccount);
  const language = useSettingsStore((state) => state.language);
  const { notice, show } = useNotice();

  const open = (row: SettingsLink) => {
    if (row.url) {
      void Linking.openURL(row.url).catch(() => show('Could not open that page.'));
      return;
    }
    if (row.path) {
      go(resolveSettingsPath(row.path, me));
      return;
    }
    if (row.key === 'logout') confirmLogOut();
  };

  const confirmLogOut = async () => {
    const ok = await confirm({
      title: 'Log out?',
      message: 'You will need to log in again on this device.',
      confirmLabel: 'Log Out',
      destructive: true,
    });
    if (!ok) return;
    // Firebase keeps its own session in AsyncStorage; signOut clears it.
    await AsyncStorage.removeItem(SESSION_STORAGE_KEY).catch(() => {});
    // The 2FA key and saved-login token must not survive a logout.
    await clearSecureTokens();
    await signOut().catch(() => {});
    // The badge belongs to the signed-in account.
    useNotificationStore.setState({ toast: null });
    goReplace('/login');
  };

  return (
    <SettingsScreen title="Settings and activity" scroll={false}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: 44 }}>
        <SettingsSearchLink onPress={() => go('/settings/search')} label="Search settings" />

        <View style={{ marginTop: 14 }}>
          <SettingsGroup>
            <SettingsRow
              title="Esogram Premium"
              subtitle="Subscription, renewals and payment settings"
              icon="card-outline"
              onPress={() => go('/settings/subscription')}
            />
          </SettingsGroup>
        </View>

        {/* Account Center shortcut: the photo, name and handle are the fastest
            way into personal details. */}
        <View style={{ marginTop: 14 }}>
          <SettingsGroup>
            <Pressable
              onPress={() => go('/settings/account')}
              accessibilityRole="button"
              accessibilityLabel="Account Center"
              style={({ pressed }) => [
                styles.accountRow,
                { backgroundColor: pressed ? palette.pressed : palette.row },
              ]}>
              <Image source={{ uri: account?.avatar }} style={styles.avatar} />
              <View style={styles.accountBody}>
                <Text style={[styles.accountName, { color: palette.text }]} numberOfLines={1}>
                  {account?.displayName ?? me}
                </Text>
                <Text style={[styles.accountHandle, { color: palette.secondary }]} numberOfLines={1}>
                  @{me} · {privateAccount ? 'Private' : 'Public'}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={palette.secondary} />
            </Pressable>
          </SettingsGroup>
        </View>

        {SETTINGS_GROUPS.map((group) => (
          <View key={group.title}>
            <SectionHeader title={group.title} />
            <SettingsGroup
              footer={
                group.title === 'Your app and media'
                  ? `Theme: ${theme.mode}. Language: ${language.toUpperCase()}.`
                  : undefined
              }>
              {group.rows.map((row) => (
                <SettingsRow
                  key={row.key}
                  title={row.title}
                  subtitle={row.subtitle}
                  icon={row.icon}
                  onPress={() => open(row)}
                  // Account privacy shows its live state: a lock is clearer
                  // than making the user open the screen to check.
                  value={
                    row.key === 'privacy'
                      ? privateAccount
                        ? 'Private'
                        : 'Public'
                      : undefined
                  }
                />
              ))}
            </SettingsGroup>
          </View>
        ))}

        <SectionHeader title="Account" />
        <SettingsGroup footer="Log out of this device, switch account or delete the account.">
          <SettingsRow
            title="Ad center"
            subtitle="Coins, rewarded ads, ad settings and earnings"
            icon="megaphone-outline"
            onPress={() => go('/ads')}
          />
          <SettingsRow
            title="Filters"
            subtitle="Photo filters, presets and your own looks"
            icon="color-filter-outline"
            onPress={() => go('/filters')}
          />
          <SettingsRow
            title="GIFs"
            subtitle="Trending, stickers and your GIPHY favorites"
            icon="images-outline"
            onPress={() => go('/giphy')}
          />
          <SettingsRow
            title="Accounts Center"
            subtitle="Accounts, personal details and connected experiences"
            icon="people-circle-outline"
            onPress={() => go('/settings/account-center')}
          />
          {ACCOUNT_LINKS.map((row) => (
            <SettingsRow
              key={row.key}
              title={row.title}
              subtitle={row.subtitle}
              icon={row.icon}
              destructive={row.destructive}
              onPress={() => open(row)}
              showChevron={row.key !== 'logout'}
            />
          ))}
        </SettingsGroup>

        <Text style={[styles.footer, { color: palette.secondary }]}>
          Esogram · Version {Constants.expoConfig?.version ?? '1.0.0'}{'\n'}Made by the Esogram team
        </Text>
        <Notice message={notice} />
      </ScrollView>
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  accountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    minHeight: 74,
  },
  avatar: { width: 54, height: 54, borderRadius: 27, backgroundColor: '#EFEFEF' },
  accountBody: { flex: 1, minWidth: 0 },
  accountName: { ...typeStyles.h3, fontSize: 16 },
  accountHandle: { ...typeStyles.caption, fontSize: 13, marginTop: 3 },
  footer: { ...typeStyles.caption, textAlign: 'center', marginTop: 28, lineHeight: 18 },
});
