/**
 * Mute & Close Friend Settings — /profile/:username/mute
 *
 * Deep link: esogram://profile/:username/mute
 * Web:       https://esogram.app/profile/:username/mute
 *
 * Two silent settings on one screen, as Instagram shows them:
 *   - MUTE: three switches (posts, stories, notes) that apply at once. The
 *     account stays followed and is never told.
 *   - CLOSE FRIEND: add or remove the account from the private list that sees
 *     Close Friends stories. No notification goes out either way.
 *
 * Every colour comes from `useTheme()`.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import {
  EMPTY_MUTE_FLAGS,
  muteFlagsOf,
  type MuteFlags,
} from '@/data/mockBlockedMuted';
import { useBlockMuteStore } from '@/store/blockMuteStore';
import { useCloseFriendsStore } from '@/store/closeFriendsStore';
import { useProfileStore } from '@/store/profileStore';
import { useSettingsStore } from '@/store/settingsStore';
import { UserNotFound } from '@/components/profile/UserNotFound';
import { ListRow, Notice, ScreenHeader, Sheet, useNotice } from '@/components/profile/ui';
import { goBack } from '@/utils/navigation';

/** The three switches the screen shows. */
const MUTE_ROWS: {
  flag: keyof MuteFlags;
  title: string;
  icon: keyof typeof Ionicons.glyphMap;
  hint: string;
}[] = [
  {
    flag: 'mutePosts',
    title: 'Posts',
    icon: 'volume-high-outline',
    hint: 'Their photos and videos leave your feed',
  },
  {
    flag: 'muteStory',
    title: 'Stories',
    icon: 'play-circle-outline',
    hint: 'Their ring moves to the end of your story row',
  },
  {
    flag: 'muteNotes',
    title: 'Notes',
    icon: 'chatbubble-outline',
    hint: 'Their notes leave your DM inbox',
  },
];

export default function MuteDetailScreen() {
  const params = useLocalSearchParams<{ username?: string }>();
  const username = typeof params.username === 'string' ? params.username : '';
  const theme = useTheme();
  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const following = useProfileStore((state) => state.following);
  const blocked = useProfileStore((state) => state.blocked);
  const mutedFor = useBlockMuteStore((state) => state.mutedFor);
  const muteUser = useBlockMuteStore((state) => state.muteUser);
  const unmuteUser = useBlockMuteStore((state) => state.unmuteUser);
  const closeFriends = useSettingsStore((state) => state.closeFriends);
  const { notice, show } = useNotice();
  const [flags, setFlags] = useState<MuteFlags>(EMPTY_MUTE_FLAGS);
  const [helpOpen, setHelpOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const account = users[username];
  const existing = mutedFor(username);

  useEffect(() => {
    setFlags(existing ? muteFlagsOf(existing) : EMPTY_MUTE_FLAGS);
  }, [existing, username]);

  if (!username || !account || blocked.includes(username)) return <UserNotFound />;

  const isCloseFriend = closeFriends.includes(username);
  const followsThem = (following[me] ?? []).includes(username);

  /** Each switch saves at once, so no Save button is needed. */
  const setFlag = (flag: keyof MuteFlags, value: boolean) => {
    const next = { ...flags, [flag]: value };
    setFlags(next);
    if (Object.values(next).some(Boolean)) muteUser(username, next);
    else unmuteUser(username);
  };

  const toggleCloseFriend = async () => {
    if (busy) return;
    setBusy(true);
    const friends = useCloseFriendsStore.getState();
    if (isCloseFriend) {
      const removed = await friends.removeCloseFriend(username);
      show(removed ? `Removed @${username} from Close Friends` : 'Could not update. Try again.');
      setBusy(false);
      return;
    }
    if (!followsThem) {
      show('Follow this account first.');
      setBusy(false);
      return;
    }
    const result = await friends.addCloseFriend(username);
    if (result === 'added') show(`Added @${username} to Close Friends`);
    else if (result === 'not_following') show('Follow this account first.');
    else if (result === 'blocked') show('This account is blocked.');
    else if (result !== 'already') show('Could not update. Try again.');
    setBusy(false);
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <ScreenHeader
        title="Mute & Close Friend"
        onBack={() => goBack(`/profile/${username}`)}
        right={
          <Pressable
            onPress={() => setHelpOpen(true)}
            style={styles.headerButton}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="About mute and Close Friends">
            <Ionicons name="help-circle-outline" size={24} color={theme.text} />
          </Pressable>
        }
      />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={[styles.lead, { color: theme.textMuted }]}>
          Manage how you see and interact with this account
        </Text>

        <View style={styles.person}>
          <Image
            source={{ uri: account.avatar }}
            style={[styles.avatar, { backgroundColor: theme.skeleton }]}
          />
          <View style={styles.personText}>
            <Text style={[styles.username, { color: theme.text }]} numberOfLines={1}>
              {username}
            </Text>
            <Text style={[styles.personMeta, { color: theme.textMuted }]} numberOfLines={1}>
              {account.displayName ? `${account.displayName} • ` : ''}
              {followsThem
                ? 'You follow them'
                : (following[username] ?? []).includes(me)
                  ? 'Follows you'
                  : 'Not following'}
            </Text>
          </View>
        </View>

        <Text style={[styles.section, { color: theme.text }]}>MUTE</Text>
        <Text style={[styles.sectionText, { color: theme.textMuted }]}>
          Hide their content without unfollowing
        </Text>

        <View style={[styles.card, { borderColor: theme.border }]}>
          {MUTE_ROWS.map((row) => (
            <View
              key={row.flag}
              style={[styles.toggleRow, { borderBottomColor: theme.border }]}>
              <View style={[styles.iconCircle, { backgroundColor: theme.surface }]}>
                <Ionicons name={row.icon} size={20} color={theme.text} />
              </View>
              <View style={styles.toggleText}>
                <Text style={[styles.toggleTitle, { color: theme.text }]}>{row.title}</Text>
                <Text style={[styles.toggleHint, { color: theme.textMuted }]} numberOfLines={2}>
                  {row.hint}
                </Text>
              </View>
              <Switch
                value={Boolean(flags[row.flag])}
                onValueChange={(value) => setFlag(row.flag, value)}
                trackColor={{ true: theme.accent, false: theme.border }}
                thumbColor={theme.background}
                accessibilityLabel={`Mute ${row.title.toLowerCase()}`}
              />
            </View>
          ))}
        </View>

        <View style={styles.headingRow}>
          <Text style={[styles.section, { color: theme.text }]}>CLOSE FRIEND</Text>
          <Ionicons name="star" size={18} color={theme.closeFriend} />
        </View>
        <Text style={[styles.sectionText, { color: theme.textMuted }]}>
          Add to your Close Friends list to share stories only with them
        </Text>

        <View style={[styles.card, { borderColor: theme.border }]}>
          {isCloseFriend ? (
            <View style={[styles.addedRow, { borderBottomColor: theme.border }]}>
              <Image
                source={{ uri: account.avatar }}
                style={[styles.smallAvatar, { backgroundColor: theme.skeleton }]}
              />
              <View style={styles.addedText}>
                <View style={styles.headingRow}>
                  <Ionicons name="star" size={14} color={theme.closeFriend} />
                  <Text style={[styles.addedLabel, { color: theme.closeFriend }]} numberOfLines={1}>
                    Added to Close Friends
                  </Text>
                  <Ionicons name="checkmark-circle" size={15} color={theme.closeFriend} />
                </View>
              </View>
            </View>
          ) : null}
          <Pressable
            onPress={() => void toggleCloseFriend()}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel={
              isCloseFriend ? 'Remove from Close Friends' : 'Add to Close Friends'
            }
            style={({ pressed }) => [
              styles.closeButton,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
                opacity: pressed || busy ? 0.7 : 1,
                margin: 12,
              },
            ]}>
            <Text style={[styles.closeButtonText, { color: theme.text }]}>
              {isCloseFriend ? 'Remove from Close Friends' : 'Add to Close Friends'}
            </Text>
          </Pressable>
        </View>

        <Text style={[styles.note, { color: theme.textMuted }]}>
          They won&apos;t be notified when you add or remove them.
        </Text>
        <Text style={[styles.note, { color: theme.textMuted }]}>
          Mute is silent too. You still follow each other, and you can still send them a DM.
        </Text>
      </ScrollView>

      <Sheet
        visible={helpOpen}
        onClose={() => setHelpOpen(false)}
        title="Mute & Close Friend">
        <Text style={[styles.helpText, { color: theme.textMuted }]}>
          Mute hides their posts, stories or notes from you. A muted story moves to the end of
          your story row. They are not told, and you stay followed.
        </Text>
        <Text style={[styles.helpText, { color: theme.textMuted }]}>
          Close Friends is a private list of your own. Only people on it can see the stories you
          post to Close Friends, and they show with a green ring and star.
        </Text>
        <ListRow title="Got it" chevron={false} onPress={() => setHelpOpen(false)} />
      </Sheet>

      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  headerButton: { width: 44, height: 44, alignItems: 'flex-end', justifyContent: 'center' },
  content: { paddingHorizontal: 16, paddingBottom: 40 },
  lead: { fontSize: 13, lineHeight: 19, textAlign: 'center', marginBottom: 18 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 22 },
  avatar: { width: 56, height: 56, borderRadius: 28 },
  personText: { flex: 1, minWidth: 0 },
  username: { fontSize: 16, fontWeight: '700' },
  personMeta: { fontSize: 13, marginTop: 2 },
  section: { fontSize: 17, fontWeight: '800', letterSpacing: 0.3 },
  sectionText: { fontSize: 13, lineHeight: 19, marginTop: 4, marginBottom: 10 },
  headingRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    overflow: 'hidden',
    marginBottom: 22,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toggleText: { flex: 1, minWidth: 0 },
  toggleTitle: { fontSize: 15, fontWeight: '600' },
  toggleHint: { fontSize: 12, lineHeight: 16, marginTop: 1 },
  addedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  smallAvatar: { width: 36, height: 36, borderRadius: 18 },
  addedText: { flex: 1, minWidth: 0 },
  addedLabel: { fontSize: 13, fontWeight: '700' },
  closeButton: {
    minHeight: 40,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  closeButtonText: { fontSize: 14, fontWeight: '600' },
  note: { fontSize: 12, lineHeight: 18, marginTop: -8, marginBottom: 14 },
  helpText: { fontSize: 14, lineHeight: 20, paddingHorizontal: 16, paddingVertical: 10 },
});
