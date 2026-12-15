/**
 * Follow and Invite Friends — /follow/invite
 *
 * screens.md, "Follow & Invite Friends".
 *
 * Suggested people come from `useSuggestedStore` (GET /api/suggested) and
 * follow through the shared follow store. Contacts come from the app's own
 * contact list in `data/mockSuggested.ts`, the same list Manage Contacts uses.
 * No device address book is read.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader } from '@/components/ui/AppHeader';
import { Button } from '@/components/ui/Button';
import { ListRow } from '@/components/ui/ListRow';
import { SuggestedRow } from '@/components/suggested/SuggestedRow';
import { SUGGESTED_CONTACTS, type SuggestedContact } from '@/data/mockSuggested';
import { BORDER, RADIUS, SPACE } from '@/lib/design';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';
import { useFollowStore } from '@/store/followStore';
import { usePrivateStore } from '@/store/privateStore';
import { useProfileStore } from '@/store/profileStore';
import { useSuggestedStore } from '@/store/suggestedStore';
import { go, goBack } from '@/utils/navigation';

/** Adds a contact that has a handle to the profile store, so a tap opens it. */
function ensureContactProfiles() {
  const state = useProfileStore.getState();
  const users = { ...state.users };
  let changed = false;
  for (const contact of SUGGESTED_CONTACTS) {
    if (!contact.username || users[contact.username]) continue;
    users[contact.username] = {
      id: `u-${contact.id}`,
      username: contact.username,
      displayName: contact.name,
      avatar: '',
      bio: '',
      website: null,
      pronouns: '',
      gender: '',
      isPrivate: false,
      isVerified: false,
      links: [],
    };
    changed = true;
  }
  if (changed) useProfileStore.setState({ users });
}

export default function FollowInviteFriendsScreen() {
  const theme = useTheme();
  const me = useProfileStore((state) => state.me);
  const followingMap = useProfileStore((state) => state.following);
  const requested = usePrivateStore((state) => state.requested);
  const suggested = useSuggestedStore((state) => state.suggested);
  const refreshing = useSuggestedStore((state) => state.refreshing);
  const dismissUser = useSuggestedStore((state) => state.dismissUser);

  const [connected, setConnected] = useState(false);
  const [invited, setInvited] = useState<string[]>([]);

  useEffect(() => {
    ensureContactProfiles();
    let alive = true;
    void (async () => {
      const store = useSuggestedStore.getState();
      await store.hydrate();
      if (alive) await useSuggestedStore.getState().refreshSuggested(true);
    })();
    return () => {
      alive = false;
    };
  }, []);

  const followingMe = followingMap[me] ?? [];
  const contactsOnEsogram = SUGGESTED_CONTACTS.filter((contact) => Boolean(contact.username));
  const toInvite = SUGGESTED_CONTACTS.filter((contact) => !contact.username);

  const followContact = (username: string) => {
    if (followingMe.includes(username)) {
      useFollowStore.getState().unfollowUser(username);
      return;
    }
    if (requested.includes(username)) {
      void usePrivateStore.getState().cancelRequest(username);
      return;
    }
    useFollowStore.getState().followUser(username);
  };

  const contactLabel = (username: string) =>
    followingMe.includes(username) ? 'Following' : requested.includes(username) ? 'Requested' : 'Follow';

  const invite = (contact: SuggestedContact) => {
    setInvited((current) => (current.includes(contact.id) ? current : [...current, contact.id]));
    go(`/invite?name=${encodeURIComponent(contact.name)}`);
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['bottom']}>
      <AppHeader title="Follow and Invite Friends" />
      <ScrollView contentContainerStyle={styles.content}>
        {!connected ? (
          <View style={styles.prompt}>
            <View style={[styles.iconCircle, { backgroundColor: theme.accentSoft }]}>
              <Ionicons name="people-outline" size={34} color={theme.accent} />
            </View>
            <Text style={[type.h3, { color: theme.text, textAlign: 'center' }]}>
              Find friends from your contacts
            </Text>
            <Text style={[type.body, { color: theme.textMuted, textAlign: 'center' }]}>
              Connect your contacts to find people you know on Esogram and invite the rest. Your
              contacts are not stored.
            </Text>
            <Button label="Connect Contacts" fullWidth onPress={() => setConnected(true)} />
            <Button label="Not now" variant="ghost" fullWidth onPress={() => goBack('/home')} />
          </View>
        ) : (
          <>
            <Text style={[type.overline, { color: theme.textMuted }]}>Suggested for you</Text>
            <View style={[styles.group, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              {refreshing && suggested.length === 0 ? (
                <View style={styles.loading}>
                  <ActivityIndicator color={theme.accent} />
                </View>
              ) : suggested.length === 0 ? (
                <View style={styles.emptyGroup}>
                  <Text style={[type.caption, { color: theme.textMuted }]}>
                    No suggestions right now.
                  </Text>
                  <Button
                    label="Refresh"
                    size="sm"
                    variant="secondary"
                    onPress={() => void useSuggestedStore.getState().refreshSuggested()}
                  />
                </View>
              ) : (
                suggested.map((user) => (
                  <SuggestedRow
                    key={user.username}
                    user={user}
                    onOpen={() => go(`/profile/${encodeURIComponent(user.username)}`)}
                    onLongPress={() => go(`/profile/${encodeURIComponent(user.username)}`)}
                    onDismiss={() => dismissUser(user.username)}
                  />
                ))
              )}
            </View>

            <Text style={[type.overline, { color: theme.textMuted }]}>Contacts on Esogram</Text>
            <View style={[styles.group, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              {contactsOnEsogram.map((contact) => {
                const username = contact.username ?? '';
                // The contact list marks some people as already invited.
                const already = Boolean(contact.invited) || invited.includes(contact.id);
                return (
                  <ListRow
                    key={contact.id}
                    title={username}
                    subtitle={contact.name}
                    detail={contact.phone}
                    icon="person-circle-outline"
                    right={
                      already ? (
                        <Button
                          label="Invited"
                          size="sm"
                          variant="secondary"
                          onPress={() => invite(contact)}
                        />
                      ) : (
                        <Button
                          label={contactLabel(username)}
                          size="sm"
                          variant={contactLabel(username) === 'Follow' ? 'primary' : 'secondary'}
                          onPress={() => followContact(username)}
                        />
                      )
                    }
                    onPress={() => go(`/profile/${encodeURIComponent(username)}`)}
                  />
                );
              })}
            </View>

            <Text style={[type.overline, { color: theme.textMuted }]}>Invite to Esogram</Text>
            <View style={[styles.group, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              {toInvite.map((contact) => {
                const already = Boolean(contact.invited) || invited.includes(contact.id);
                return (
                  <ListRow
                    key={contact.id}
                    title={contact.name}
                    subtitle={contact.phone}
                    icon="person-add-outline"
                    right={
                      <Button
                        label={already ? 'Invited' : 'Invite'}
                        size="sm"
                        variant={already ? 'secondary' : 'primary'}
                        disabled={already}
                        onPress={() => invite(contact)}
                      />
                    }
                    onPress={() => invite(contact)}
                  />
                );
              })}
            </View>

            <Text style={[type.caption, { color: theme.textMuted, textAlign: 'center' }]}>
              {"Contacts come from the app's contact list. No address book is read."}
            </Text>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: SPACE.lg, gap: SPACE.md, paddingBottom: SPACE.xxl },
  prompt: { alignItems: 'center', gap: SPACE.md, paddingVertical: SPACE.xl },
  iconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  group: { borderRadius: RADIUS.lg, borderWidth: BORDER.hairline, overflow: 'hidden' },
  loading: { padding: SPACE.xl, alignItems: 'center' },
  emptyGroup: { padding: SPACE.lg, alignItems: 'center', gap: SPACE.sm },
});
