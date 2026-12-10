/**
 * Mute detail — /profile/:username/mute
 *
 * Deep link: instaclone://profile/:username/mute
 * Web:       https://instaclone.app/profile/:username/mute
 *
 * Five independent switches. Save writes PATCH /mute/:username and returns to
 * the profile. Mute is silent: no notification, no follow change, and the other
 * person can still see your posts and message you.
 */
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import {
  EMPTY_MUTE_FLAGS,
  MUTE_DETAIL_ROWS,
  muteFlagsOf,
  type MuteFlags,
} from '@/data/mockBlockedMuted';
import { useBlockMuteStore } from '@/store/blockMuteStore';
import { useProfileStore } from '@/store/profileStore';
import { UserNotFound } from '@/components/profile/UserNotFound';
import { Notice, ScreenHeader, useNotice } from '@/components/profile/ui';
import { MuteToggleRow } from '@/components/settings/BlockMuteRows';
import { goBack } from '@/utils/navigation';

export default function MuteDetailScreen() {
  const params = useLocalSearchParams<{ username?: string }>();
  const username = typeof params.username === 'string' ? params.username : '';
  const theme = useTheme();
  const users = useProfileStore((state) => state.users);
  const blocked = useProfileStore((state) => state.blocked);
  const mutedFor = useBlockMuteStore((state) => state.mutedFor);
  const muteUser = useBlockMuteStore((state) => state.muteUser);
  const unmuteUser = useBlockMuteStore((state) => state.unmuteUser);
  const { notice, show } = useNotice();
  const [flags, setFlags] = useState<MuteFlags>(EMPTY_MUTE_FLAGS);

  const account = users[username];
  const existing = mutedFor(username);

  useEffect(() => {
    setFlags(existing ? muteFlagsOf(existing) : EMPTY_MUTE_FLAGS);
  }, [existing, username]);

  if (!username || !account || blocked.includes(username)) return <UserNotFound />;

  const setFlag = (key: keyof MuteFlags, value: boolean) => {
    setFlags((current) => ({ ...current, [key]: value }));
  };

  const save = () => {
    const any = Object.values(flags).some(Boolean);
    if (any) muteUser(username, flags);
    else unmuteUser(username);
    show(any ? 'Muted' : 'Unmuted');
    goBack(`/profile/${username}`);
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <ScreenHeader title={`Mute @${username}`} />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={[styles.lead, { color: theme.textMuted }]}>
          Choose what you want to hide. They will not know you muted them.
        </Text>

        <View style={[styles.card, { borderColor: theme.border }]}>
          {MUTE_DETAIL_ROWS.map((row) => (
            <MuteToggleRow
              key={row.key}
              title={row.title}
              description={row.description}
              value={flags[row.flag]}
              onChange={(value) => setFlag(row.flag, value)}
            />
          ))}
        </View>

        <Text style={[styles.note, { color: theme.textMuted }]}>
          Mute is silent. You still follow each other, they can still see your posts, and you can
          still send them a DM.
        </Text>

        <Pressable
          onPress={save}
          style={[styles.save, { backgroundColor: '#0095F6' }]}
          accessibilityRole="button"
          accessibilityLabel="Save mute settings">
          <Text style={styles.saveText}>Save</Text>
        </Pressable>

        <Pressable
          onPress={() => goBack(`/profile/${username}`)}
          style={[styles.cancel, { borderColor: theme.border }]}
          accessibilityRole="button"
          accessibilityLabel="Cancel">
          <Text style={[styles.cancelText, { color: theme.text }]}>Cancel</Text>
        </Pressable>
      </ScrollView>
      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 16, paddingBottom: 40 },
  lead: { fontSize: 13, lineHeight: 19, marginBottom: 12 },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, overflow: 'hidden' },
  note: { fontSize: 12, lineHeight: 18, marginTop: 12 },
  save: {
    height: 44,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 20,
  },
  saveText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  cancel: {
    height: 44,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
  },
  cancelText: { fontSize: 14, fontWeight: '700' },
});
