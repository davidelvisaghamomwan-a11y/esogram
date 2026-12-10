/**
 * /settings/suggested — Suggested accounts.
 *
 * Deep links:
 *   instaclone://settings/suggested
 *   https://instaclone.app/settings/suggested
 *
 * The two section switches only hide Suggested in the Feed and on a Profile.
 * /explore/people still works with both off. Contacts and Location change which
 * reasons can appear; Clear History re-allows every dismissed account.
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  SectionHeader,
  SettingsGroup,
  SettingsNote,
  SettingsRow,
  SettingsScreen,
  SettingsToggleRow,
} from '@/components/settings/ui';
import { Notice, useNotice } from '@/components/profile/ui';
import { ContactsPickerSheet } from '@/components/suggested/ContactsPickerSheet';
import { useSuggestedStore } from '@/store/suggestedStore';
import { clearSuggestedSearches } from '@/lib/suggestedApi';
import { confirm } from '@/utils/confirm';
import { go } from '@/utils/navigation';

export default function SuggestedSettingsScreen() {
  const preferences = useSuggestedStore((state) => state.preferences);
  const dismissedAt = useSuggestedStore((state) => state.dismissedAt);
  const setPreference = useSuggestedStore((state) => state.setPreference);
  const clearHistory = useSuggestedStore((state) => state.clearHistory);
  const { notice, show } = useNotice();
  const [contactsOpen, setContactsOpen] = useState(false);

  const dismissedCount = Object.keys(dismissedAt).length;

  const confirmClear = async () => {
    const ok = await confirm({
      title: 'Clear suggested history?',
      message: 'Every account you dismissed can be suggested again. Your follows do not change.',
      confirmLabel: 'Clear',
      destructive: true,
    });
    if (!ok) return;
    clearHistory();
    void clearSuggestedSearches();
    show('Suggested history cleared');
  };

  return (
    <SettingsScreen title="Suggested accounts">
      <SectionHeader title="Where suggestions appear" />
      <SettingsGroup footer="Explore People and direct links still work when both switches are off.">
        <SettingsToggleRow
          title="Show Suggested in Feed"
          subtitle="A row of people after the third post"
          icon="albums-outline"
          value={preferences.showInFeed}
          onChange={(value) => setPreference('showInFeed', value)}
        />
        <SettingsToggleRow
          title="Show Suggested in Profile"
          subtitle="People like this account, under the bio"
          icon="person-outline"
          value={preferences.showInProfile}
          onChange={(value) => setPreference('showInProfile', value)}
        />
      </SettingsGroup>

      <SectionHeader title="How we find people" />
      <SettingsGroup footer="Mutual follows and similar interests are always used. Contacts and location are optional.">
        <SettingsToggleRow
          title="Use Contacts for Suggestions"
          subtitle="Find people from your phone contacts"
          icon="people-outline"
          value={preferences.useContacts}
          onChange={(value) => setPreference('useContacts', value)}
        />
        <SettingsToggleRow
          title="Use Location for Suggestions"
          subtitle="Show popular and nearby accounts"
          icon="location-outline"
          value={preferences.useLocation}
          onChange={(value) => setPreference('useLocation', value)}
        />
        <SettingsRow
          title="Manage Contacts"
          subtitle="Review or invite people from your phone book"
          icon="book-outline"
          onPress={() => setContactsOpen(true)}
        />
      </SettingsGroup>

      <SectionHeader title="Your suggestion history" />
      <SettingsGroup>
        <SettingsRow
          title="Clear Suggested History"
          subtitle={
            dismissedCount
              ? `${dismissedCount} dismissed account${dismissedCount === 1 ? '' : 's'} can return`
              : 'No dismissed accounts'
          }
          icon="trash-outline"
          destructive
          onPress={() => void confirmClear()}
        />
        <SettingsRow
          title="Discover People"
          subtitle="Browse every current suggestion"
          icon="compass-outline"
          onPress={() => go('/explore/people')}
        />
        <SettingsRow
          title="Suggested for you"
          subtitle="Open the Feed suggestion page"
          icon="sparkles-outline"
          onPress={() => go('/feed/suggested')}
        />
      </SettingsGroup>

      <SettingsNote
        text="A dismissed account stays hidden for 30 days. Undo on the snackbar brings it back at once. A blocked account is never suggested again."
        icon="time-outline"
      />
      <View style={styles.spacer} />

      <ContactsPickerSheet visible={contactsOpen} onClose={() => setContactsOpen(false)} />
      <Notice message={notice} />
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  spacer: { height: 28 },
});
