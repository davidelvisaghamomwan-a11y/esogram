/**
 * Settings search — /settings/search
 *
 * Deep link: instaclone://settings/search
 *
 * Searches every menu row plus a short list of the settings that live inside a
 * screen (read receipts, 2FA, cache). A result opens that screen; nothing is a
 * dead end.
 */
import { useMemo, useState } from 'react';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSettingsPalette } from '@/lib/settingsTheme';
import {
  allSettingsLinks,
  resolveSettingsPath,
  type SettingsLink,
} from '@/lib/settingsData';
import { useProfileStore } from '@/store/profileStore';
import {
  SectionHeader,
  SettingsEmpty,
  SettingsGroup,
  SettingsRow,
  SettingsScreen,
  SettingsSearchField,
} from '@/components/settings/ui';
import { Notice, useNotice } from '@/components/profile/ui';
import { go } from '@/utils/navigation';

/** Deep settings that a menu title alone would not find. */
const SEARCH_EXTRAS: SettingsLink[] = [
  {
    key: 'read-receipts',
    title: 'Read receipts',
    icon: 'checkmark-done-outline',
    path: '/settings/messages',
    keywords: 'seen messages dm',
  },
  {
    key: 'activity-status',
    title: 'Show activity status',
    icon: 'radio-outline',
    path: '/settings/messages',
    keywords: 'online last active',
  },
  {
    key: 'two-factor',
    title: 'Two-factor authentication',
    icon: 'key-outline',
    path: '/settings/security',
    keywords: '2fa authenticator sms whatsapp',
  },
  {
    key: 'biometric',
    title: 'Biometric login',
    icon: 'finger-print-outline',
    path: '/settings/security',
    keywords: 'face id fingerprint',
  },
  {
    key: 'cache',
    title: 'Clear cache',
    icon: 'trash-bin-outline',
    path: '/settings/data-usage',
    keywords: 'storage space',
  },
  {
    key: 'data-saver',
    title: 'Data saver',
    icon: 'cellular-outline',
    path: '/settings/data-usage',
    keywords: 'mobile data',
  },
  {
    key: 'liked-posts',
    title: 'Liked posts',
    icon: 'heart-outline',
    path: '/settings/activity',
    keywords: 'likes you liked',
  },
  {
    key: 'deactivate',
    title: 'Deactivate account',
    icon: 'pause-circle-outline',
    path: '/settings/account/deactivate',
    keywords: 'disable temporarily hide',
  },
  {
    key: 'personal-details',
    title: 'Personal details',
    icon: 'card-outline',
    path: '/settings/account/personal-details',
    keywords: 'email phone birthday gender age verify',
  },
  {
    key: 'change-password',
    title: 'Change password',
    icon: 'key-outline',
    path: '/settings/account/password',
    keywords: 'forgot strong weak current new',
  },
  {
    key: '2fa',
    title: 'Two-factor authentication',
    icon: 'shield-checkmark-outline',
    path: '/settings/security/2fa',
    keywords: '2fa authenticator sms whatsapp backup codes trusted devices password security',
  },
  {
    key: 'login-activity',
    title: 'Login activity',
    icon: 'phone-portrait-outline',
    path: '/settings/security/login-activity',
    keywords: 'devices sessions ip location log out',
  },
  {
    key: 'switch-account',
    title: 'Switch account',
    icon: 'people-outline',
    path: '/settings/account/switch',
    keywords: 'multi account change profile',
  },
  {
    key: 'add-account',
    title: 'Add account',
    icon: 'add-circle-outline',
    path: '/settings/account/add',
    keywords: 'login signup another account',
  },
  {
    key: 'backup-codes',
    title: 'Backup codes',
    icon: 'document-text-outline',
    path: '/settings/security/2fa',
    keywords: 'recovery one time codes',
  },
  {
    key: 'words-to-hide',
    title: 'Words to hide',
    icon: 'text-outline',
    path: '/settings/privacy',
    keywords: 'offensive comments filter custom words',
  },
];

export default function SettingsSearchScreen() {
  const palette = useSettingsPalette();
  const me = useProfileStore((state) => state.me);
  const [query, setQuery] = useState('');
  const { notice, show } = useNotice();

  const results = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return [];
    const pool = [...allSettingsLinks(), ...SEARCH_EXTRAS];
    const seen = new Set<string>();
    return pool.filter((row) => {
      const haystack = `${row.title} ${row.subtitle ?? ''} ${row.keywords ?? ''}`.toLowerCase();
      if (!haystack.includes(needle) || seen.has(row.title.toLowerCase())) return false;
      seen.add(row.title.toLowerCase());
      return true;
    });
  }, [query]);

  const open = (row: SettingsLink) => {
    if (row.url) {
      void Linking.openURL(row.url).catch(() => show('Could not open that page.'));
      return;
    }
    if (row.path) go(resolveSettingsPath(row.path, me));
  };

  return (
    <SettingsScreen title="Search" scroll={false}>
      <SettingsSearchField
        value={query}
        onChangeText={setQuery}
        placeholder="Search settings"
        autoFocus
      />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: 40 }}>
        {query.trim() && results.length === 0 ? (
          <SettingsEmpty
            text={`No setting matches “${query.trim()}”. Try “privacy”, “password” or “dark”.`}
            icon="search-outline"
          />
        ) : null}

        {results.length ? (
          <>
            <SectionHeader title={`${results.length} result${results.length === 1 ? '' : 's'}`} />
            <SettingsGroup>
              {results.map((row) => (
                <SettingsRow
                  key={row.key}
                  title={row.title}
                  subtitle={row.subtitle}
                  icon={row.icon}
                  destructive={row.destructive}
                  onPress={() => open(row)}
                />
              ))}
            </SettingsGroup>
          </>
        ) : null}

        {!query.trim() ? (
          <View style={styles.hint}>
            <Text style={[styles.hintTitle, { color: palette.text }]}>Search 50+ settings</Text>
            <Text style={[styles.hintBody, { color: palette.secondary }]}>
              Type a word like “story”, “blocked”, “download” or “theme”. Results open the
              screen that holds the switch.
            </Text>
          </View>
        ) : null}
      </ScrollView>
      <Notice message={notice} />
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  hint: { paddingHorizontal: 16, paddingTop: 28, gap: 6 },
  hintTitle: { fontSize: 16, fontWeight: '700' },
  hintBody: { fontSize: 14, lineHeight: 20 },
});
