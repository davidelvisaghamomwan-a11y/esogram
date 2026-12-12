/**
 * Account Center — /settings/account
 *
 * Deep links: esogram://settings/account
 *             https://esogram.app/settings/account
 *
 * Why this screen looks like this:
 *   - The profile card is first, so you know which account you are editing
 *     before you change anything (the app can hold five accounts);
 *   - Six section titles (Account, Security, Privacy, Notifications, Content,
 *     Login) let the eye jump to a group instead of reading 30 rows;
 *   - Each row shows its live value on the right (English, On, 3 blocked), so
 *     most questions are answered without opening a screen;
 *   - Log out and Delete sit last, in red, away from the normal rows.
 *
 * Sub-links: Edit Profile, Share Profile, Personal details, Password, 2FA,
 * Login activity, Privacy, Blocked, Close friends, Language, Theme, Data
 * download, Switch account, Add account, Deactivate and Delete.
 *
 * The menu is data (`ACCOUNT_CENTER_GROUPS`), so the settings search and the
 * Account Center never drift apart.
 */
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { Image, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { useSettingsPalette } from '@/lib/settingsTheme';
import {
  ACCOUNT_CENTER_GROUPS,
  resolveAccountPath,
  type AccountRow,
} from '@/lib/mockAccount';
import { SETTINGS_LANGUAGES } from '@/lib/settingsData';
import { clearSecureTokens } from '@/lib/secureTokens';
import { signOut } from '@/lib/api';
import { useAccountStore } from '@/store/accountStore';
import { useProfileStore } from '@/store/profileStore';
import { useSettingsStore } from '@/store/settingsStore';
import {
  SectionHeader,
  SettingsButton,
  SettingsGroup,
  SettingsInlineButton,
  SettingsRow,
  SettingsScreen,
  SettingsSearchLink,
} from '@/components/settings/ui';
import { Notice, Sheet, useNotice } from '@/components/profile/ui';
import { go, goReplace } from '@/utils/navigation';
import { shareProfileLink } from '@/utils/accountDeepLink';
import { confirm } from '@/utils/confirm';
import { savePickedAvatar } from '@/lib/profileAvatar';

export default function AccountCenterScreen() {
  const palette = useSettingsPalette();
  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const profile = users[me];
  const accounts = useAccountStore((state) => state.accounts);
  const activeId = useAccountStore((state) => state.activeId);
  const storedAccount = accounts.find((item) => item.id === activeId);
  // A record fills the card only for the handle that is signed in. A leftover
  // record from another account, or an old demo account, must never stand in
  // for the real one.
  const account = storedAccount && storedAccount.username === me ? storedAccount : undefined;
  const logout = useAccountStore((state) => state.logout);

  const language = useSettingsStore((state) => state.language);
  const theme = useSettingsStore((state) => state.theme);
  const twoFactor = useSettingsStore((state) => state.twoFactor);
  const closeFriends = useSettingsStore((state) => state.closeFriends);
  const blocked = useProfileStore((state) => state.blocked);
  const privateAccount = profile?.isPrivate ?? false;

  const { notice, show } = useNotice();
  const [photoOpen, setPhotoOpen] = useState(false);

  /** Live value for the right side of a row. */
  const valueFor = (row: AccountRow): string | undefined => {
    switch (row.valueKey) {
      case 'language':
        return SETTINGS_LANGUAGES.find((item) => item.code === language)?.label.replace(/\s*\(.*\)/, '') ?? 'English';
      case 'theme':
        return theme.charAt(0).toUpperCase() + theme.slice(1);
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

  const open = (row: AccountRow) => {
    if (row.key === 'logout') {
      void confirmLogOut();
      return;
    }
    if (row.key === 'delete-account') {
      go('/settings/account/delete');
      return;
    }
    go(resolveAccountPath(row.path, me));
  };

  const confirmLogOut = async () => {
    const ok = await confirm({
      title: `Log out of @${me}?`,
      message:
        accounts.length > 1
          ? 'The next account on this device signs in. Nothing is deleted.'
          : 'You will need to log in again on this device.',
      confirmLabel: 'Log Out',
      destructive: true,
    });
    if (!ok) return;

    const remaining = accounts.filter((item) => item.id !== activeId);
    await logout();
    await clearSecureTokens();
    await signOut().catch(() => {});
    show(`Logged out of @${me}`);
    if (remaining.length > 0) {
      goReplace(`/profile/${remaining[0].username}`);
      return;
    }
    goReplace('/login');
  };

  const shareProfile = async () => {
    const url = shareProfileLink(me);
    try {
      await Share.share({
        message: `Follow @${me} on Instagram · ${url}`,
        url,
        title: `@${me}`,
      });
    } catch {
      show('Could not open the share sheet.');
    }
  };

  /** Gallery choice. The camera choice opens /create/camera. */
  const pickPhoto = async () => {
    setPhotoOpen(false);
    const owner = useProfileStore.getState();
    const ownerId = owner.users[owner.me]?.id;
    if (!owner.me || !ownerId) return;
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      show('Photo access is needed to change your photo.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85,
    });
    if (result.canceled || !result.assets[0]) return;
    try {
      const status = await savePickedAvatar(result.assets[0], owner.me, ownerId);
      if (status === 'saved') show('Profile photo updated');
      if (status === 'local') show('Photo saved on this device only.');
    } catch {
      show('Could not upload photo. Check the photo format, size and connection.');
    }
  };

  return (
    <SettingsScreen title="Account Center">
      <SettingsSearchLink onPress={() => go('/settings/search')} label="Search settings" />

      <View style={styles.body}>
        {/* Profile card: avatar, name, handle, then the two primary actions. */}
        <View style={[styles.profileCard, { backgroundColor: palette.row, borderColor: palette.border }]}>
          <Pressable
            onPress={() => setPhotoOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="Change profile photo"
            style={styles.avatarWrap}>
            <Image source={{ uri: account?.avatar ?? profile?.avatar }} style={styles.avatar} />
            <View style={[styles.cameraBadge, { backgroundColor: palette.accent, borderColor: palette.row }]}>
              <Text style={styles.cameraBadgeText}>+</Text>
            </View>
          </Pressable>
          <View style={styles.profileBody}>
            <Text style={[styles.name, { color: palette.text }]} numberOfLines={1}>
              {account?.name ?? profile?.displayName ?? me}
            </Text>
            <Text style={[styles.handle, { color: palette.secondary }]} numberOfLines={1}>
              @{me}
              {privateAccount ? ' · Private' : ''}
            </Text>
            <View style={styles.profileActions}>
              <SettingsInlineButton
                label="Edit Profile"
                onPress={() => go(`/profile/${me}/edit`)}
                accessibilityLabel="Edit profile"
              />
              <SettingsInlineButton
                label="Share Profile"
                onPress={() => void shareProfile()}
                accessibilityLabel="Share profile"
              />
            </View>
          </View>
        </View>

        {ACCOUNT_CENTER_GROUPS.map((group) => (
          <View key={group.title}>
            <SectionHeader title={group.title} />
            <SettingsGroup>
              {group.rows.map((row) => (
                <SettingsRow
                  key={row.key}
                  title={row.title}
                  icon={row.icon}
                  value={valueFor(row)}
                  destructive={row.destructive}
                  onPress={() => open(row)}
                  accessibilityLabel={`${row.title}${valueFor(row) ? `: ${valueFor(row)}` : ''}`}
                />
              ))}
            </SettingsGroup>
          </View>
        ))}

        {/* Danger zone, kept apart from the normal rows. */}
        <SectionHeader title="Account" />
        <SettingsGroup footer="Log out keeps the account. Deactivate hides it. Delete removes it for good.">
          <SettingsRow
            title="Deactivate account"
            subtitle="Hide the profile until you log in again."
            icon="pause-circle-outline"
            onPress={() => go('/settings/account/deactivate')}
          />
          <SettingsRow
            title="Log out"
            icon="log-out-outline"
            destructive
            onPress={() => void confirmLogOut()}
            showChevron={false}
          />
        </SettingsGroup>

        <View style={styles.footer}>
          <SettingsButton
            label={`Signed in as @${me}`}
            variant="secondary"
            onPress={() => go('/settings/account/switch')}
          />
        </View>
      </View>

      <Sheet visible={photoOpen} onClose={() => setPhotoOpen(false)} title="Change profile photo">
        <Pressable
          onPress={() => {
            setPhotoOpen(false);
            go('/create/camera');
          }}
          accessibilityRole="button"
          style={[styles.sheetRow, { borderBottomColor: palette.border }]}>
          <Text style={[styles.sheetLabel, { color: palette.accent }]}>Take Photo</Text>
        </Pressable>
        <Pressable
          onPress={() => void pickPhoto()}
          accessibilityRole="button"
          style={[styles.sheetRow, { borderBottomColor: palette.border }]}>
          <Text style={[styles.sheetLabel, { color: palette.accent }]}>Choose from Gallery</Text>
        </Pressable>
        <Pressable
          onPress={() => {
            setPhotoOpen(false);
            show('A profile photo is required. Choose another photo.');
          }}
          accessibilityRole="button"
          style={[styles.sheetRow, { borderBottomColor: palette.border }]}>
          <Text style={[styles.sheetLabel, { color: palette.danger }]}>Remove Photo</Text>
        </Pressable>
      </Sheet>

      <Notice message={notice} />
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1 },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    marginHorizontal: 16,
    marginTop: 14,
    padding: 16,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  avatarWrap: { width: 60, height: 60 },
  avatar: { width: 60, height: 60, borderRadius: 30, backgroundColor: '#EFEFEF' },
  cameraBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraBadgeText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700', lineHeight: 15 },
  profileBody: { flex: 1, minWidth: 0 },
  name: { fontSize: 16, fontWeight: '700' },
  handle: { fontSize: 14, marginTop: 2 },
  profileActions: { flexDirection: 'row', gap: 18, marginTop: 8 },
  footer: { paddingHorizontal: 16, paddingTop: 22 },
  sheetRow: { paddingVertical: 16, borderBottomWidth: StyleSheet.hairlineWidth, minHeight: 48 },
  sheetLabel: { fontSize: 16, fontWeight: '600' },
});
