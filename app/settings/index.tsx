/**
 * Settings and activity — /settings
 *
 * Deep links: esogram://settings, https://esogram.app/settings
 *
 * The main menu is data-driven from `lib/settingsData.ts`, so every row here is
 * also a deep link. Everything from the old Account Center now lives here:
 * profile, personal details, password, security, privacy, notifications,
 * content and login rows all sit in one list with no duplicates.
 *
 * Log Out clears the Firebase session and every secure token, then replaces the
 * screen with /login so Back cannot return to a signed-out Settings page.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { Image, Linking, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';
import { SESSION_STORAGE_KEY } from '@/lib/session';
import { signOut } from '@/lib/api';
import { clearSecureTokens } from '@/lib/secureTokens';
import {
  ACCOUNT_LINKS,
  SETTINGS_GROUPS,
  SETTINGS_LANGUAGES,
  resolveSettingsPath,
  type SettingsLink,
} from '@/lib/settingsData';
import { useSettingsPalette } from '@/lib/settingsTheme';
import { useAccountStore } from '@/store/accountStore';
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
import { shareProfileLink } from '@/utils/accountDeepLink';
import { confirm } from '@/utils/confirm';

export default function SettingsMainScreen() {
  const palette = useSettingsPalette();
  const theme = useTheme();
  const me = useProfileStore((state) => state.me);
  const account = useProfileStore((state) => state.users[state.me]);
  const blocked = useProfileStore((state) => state.blocked);
  const accounts = useAccountStore((state) => state.accounts);
  const activeId = useAccountStore((state) => state.activeId);
  const language = useSettingsStore((state) => state.language);
  const themeChoice = useSettingsStore((state) => state.theme);
  const privateAccount = useSettingsStore((state) => state.privateAccount);
  const twoFactor = useSettingsStore((state) => state.twoFactor);
  const closeFriends = useSettingsStore((state) => state.closeFriends);
  const { notice, show } = useNotice();
  const visibleLanguage =
    SETTINGS_LANGUAGES.find((item) => item.code === language)?.label.replace(/\s*\(.*\)/, '') ?? 'English';

  /** Live value for the right side of a row. */
  const valueFor = (row: SettingsLink): string | undefined => {
    switch (row.valueKey) {
      case 'language':
        return visibleLanguage;
      case 'theme':
        return themeChoice.charAt(0).toUpperCase() + themeChoice.slice(1);
      case 'private':
        return privateAccount ? 'Private' : 'Public';
      case 'twoFactor':
        return twoFactor ? 'On' : 'Off';
      case 'blocked':
        return `${blocked.length}`;
      case 'closeFriends':
        return `${closeFriends.length}`;
      case 'activeAccounts':
        return `${accounts.length}`;
      default:
        return undefined;
    }
  };

  const shareProfile = async () => {
    const url = shareProfileLink(me);
    try {
      await Share.share({
        message: `Follow @${me} on Esogram · ${url}`,
        url,
        title: `@${me}`,
      });
    } catch {
      show('Could not open the share sheet.');
    }
  };

  const open = (row: SettingsLink) => {
    if (row.action === 'share-profile') {
      void shareProfile();
      return;
    }
    if (row.url) {
      void Linking.openURL(row.url).catch(() => show('Could not open that page.'));
      return;
    }
    if (row.path) {
      go(resolveSettingsPath(row.path, me));
      return;
    }
    if (row.key === 'logout') void confirmLogOut();
  };

  const confirmLogOut = async () => {
    const remaining = accounts.filter((item) => item.id !== activeId);
    const ok = await confirm({
      title: `Log out of @${me}?`,
      message:
        remaining.length > 0
          ? 'The next account on this device signs in. Nothing is deleted.'
          : 'You will need to log in again on this device.',
      confirmLabel: 'Log Out',
      destructive: true,
    });
    if (!ok) return;
    await useAccountStore.getState().logout();
    // Firebase keeps its own session in AsyncStorage; signOut clears it.
    await AsyncStorage.removeItem(SESSION_STORAGE_KEY).catch(() => {});
    // The 2FA key and saved-login token must not survive a logout.
    await clearSecureTokens();
    await signOut().catch(() => {});
    // The badge belongs to the signed-in account.
    useNotificationStore.setState({ toast: null });
    show(`Logged out of @${me}`);
    if (remaining.length > 0) {
      goReplace(`/profile/${remaining[0].username}`);
      return;
    }
    goReplace('/login');
  };

  const renderRow = (row: SettingsLink) => (
    <SettingsRow
      key={row.key}
      title={row.title}
      subtitle={row.subtitle}
      icon={row.icon}
      value={valueFor(row)}
      destructive={row.destructive}
      onPress={() => open(row)}
      showChevron={row.key !== 'logout'}
      accessibilityLabel={`${row.title}${valueFor(row) ? `: ${valueFor(row)}` : ''}`}
    />
  );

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

        {/* Profile card: the photo, name and handle open personal details. */}
        <View style={{ marginTop: 14 }}>
          <SettingsGroup>
            <Pressable
              onPress={() => go(`/profile/${encodeURIComponent(me)}/edit`)}
              accessibilityRole="button"
              accessibilityLabel="Edit profile and personal details"
              style={({ pressed }) => [
                styles.accountRow,
                { backgroundColor: pressed ? palette.pressed : palette.row },
              ]}>
              <Image source={{ uri: account?.avatar }} style={styles.avatar} />
              <View style={styles.accountBody}>
                <Text style={[styles.accountName, type.bodyStrong, { color: palette.text }]} numberOfLines={1}>
                  {account?.displayName ?? me}
                </Text>
                <Text style={[styles.accountHandle, type.caption, { color: palette.secondary }]} numberOfLines={1}>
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
                  ? `Theme: ${theme.mode}. Language: ${visibleLanguage}.`
                  : undefined
              }>
              {group.rows.map(renderRow)}
            </SettingsGroup>
          </View>
        ))}

        <SectionHeader title="Login and account" />
        <SettingsGroup footer="Log out keeps the account. Deactivate hides it. Delete removes it for good.">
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
          {ACCOUNT_LINKS.map(renderRow)}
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
  accountName: { fontSize: 16, fontWeight: '700' },
  accountHandle: { fontSize: 13, marginTop: 3 },
  footer: { fontSize: 12, textAlign: 'center', marginTop: 28, lineHeight: 18 },
});
