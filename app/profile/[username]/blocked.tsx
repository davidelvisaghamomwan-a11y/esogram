/**
 * Blocked profile preview — /profile/:username/blocked
 *
 * Deep link: instaclone://profile/:username/blocked
 *
 * Why this screen exists: the normal profile of someone you blocked shows
 * "User not found". From Settings → Blocked you can still see the handle, the
 * name and the Unblock action, without showing their bio, stats, posts or
 * highlights. Instagram keeps the same split.
 *
 * If the other person blocked you (`hasBlockedMe`), even this screen hides the
 * facts: it shows the "User not found" page, and no Unblock button.
 */
import { Ionicons } from '@expo/vector-icons';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { blockedAgo } from '@/lib/mockBlocked';
import { useBlockedStore } from '@/store/blockedStore';
import { useProfileStore } from '@/store/profileStore';
import { UserNotFound } from '@/components/profile/UserNotFound';
import { go, goBack } from '@/utils/navigation';
import { confirm } from '@/utils/confirm';
import { PrimaryButton } from '@/components/profile/ui';

export default function BlockedProfilePreviewScreen() {
  const params = useLocalSearchParams<{ username?: string }>();
  const username = typeof params.username === 'string' ? params.username : '';
  const theme = useTheme();
  const users = useProfileStore((state) => state.users);
  const entries = useBlockedStore((state) => state.entries);
  const hasBlockedMe = useBlockedStore((state) => state.hasBlockedMe);
  const unblockUser = useBlockedStore((state) => state.unblockUser);

  // A deleted account, or an account that blocked me: no facts at all.
  if (!username) return <UserNotFound />;
  if (hasBlockedMe.includes(username)) return <UserNotFound />;

  const entry = entries.find((item) => item.username === username);
  const user = users[username];

  // Not blocked any more (maybe another device): show the real profile.
  if (!entry) return <Redirect href={`/profile/${username}`} />;

  const askUnblock = async () => {
    const ok = await confirm({
      title: `Unblock @${username}?`,
      message: "They'll be able to see your posts and follow you again.",
      confirmLabel: 'Unblock',
    });
    if (!ok) return;
    unblockUser(username);
    // After an unblock the normal profile is allowed again. The follow is not
    // restored; the Follow button starts from "Follow" as Instagram does.
    go(`/profile/${username}`);
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable
          onPress={() => goBack('/settings/blocked')}
          style={styles.headerButton}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: theme.text }]} numberOfLines={1}>
          {username}
        </Text>
        <View style={styles.headerButton} />
      </View>

      <View style={styles.body}>
        <Image
          source={{ uri: user?.avatar ?? entry.avatarUrl }}
          style={[styles.avatar, { borderColor: theme.border }]}
        />
        <Text style={[styles.username, { color: theme.text }]}>{username}</Text>
        <Text style={[styles.name, { color: theme.textMuted }]}>
          {user?.displayName ?? entry.name}
        </Text>

        {/* Bio and stats are hidden on purpose. A dash is Instagram's mask. */}
        <View style={styles.stats}>
          {[
            { label: 'Posts', value: '—' },
            { label: 'Followers', value: '—' },
            { label: 'Following', value: '—' },
          ].map((stat) => (
            <View key={stat.label} style={styles.stat}>
              <Text style={[styles.statValue, { color: theme.text }]}>{stat.value}</Text>
              <Text style={[styles.statLabel, { color: theme.textMuted }]}>{stat.label}</Text>
            </View>
          ))}
        </View>

        <View style={styles.locked}>
          <View style={[styles.lockCircle, { borderColor: theme.border, backgroundColor: theme.surface }]}>
            <Ionicons name="lock-closed" size={30} color="#737373" />
          </View>
          <Text style={[styles.lockedTitle, { color: theme.text }]}>You blocked @{username}</Text>
          <Text style={[styles.lockedText, { color: theme.textMuted }]}>
            Unblock to see their profile. Blocked {blockedAgo(entry.blockedAt)}.
          </Text>
        </View>

        <View style={styles.actions}>
          <PrimaryButton label="Unblock" onPress={() => void askUnblock()} />
          <PrimaryButton
            label="Report"
            variant="secondary"
            onPress={() => go(`/report/user/${username}`)}
          />
          <PrimaryButton label="Go back" variant="ghost" onPress={() => goBack('/settings/blocked')} />
        </View>
        <Text style={[styles.hint, { color: theme.textMuted }]}>
          They were never told about the block. Unblocking does not follow them again.
        </Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '700' },
  body: { flex: 1, alignItems: 'center', paddingHorizontal: 24, paddingTop: 28, gap: 6 },
  avatar: { width: 92, height: 92, borderRadius: 46, borderWidth: StyleSheet.hairlineWidth },
  username: { fontSize: 18, fontWeight: '700', marginTop: 6 },
  name: { fontSize: 14 },
  stats: { flexDirection: 'row', marginTop: 18, marginBottom: 6 },
  stat: { width: 96, alignItems: 'center', gap: 2 },
  statValue: { fontSize: 16, fontWeight: '700' },
  statLabel: { fontSize: 13 },
  locked: { alignItems: 'center', gap: 8, marginTop: 14 },
  lockCircle: {
    width: 78,
    height: 78,
    borderRadius: 39,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lockedTitle: { fontSize: 16, fontWeight: '700', marginTop: 4 },
  lockedText: { fontSize: 14, lineHeight: 20, textAlign: 'center', maxWidth: 300 },
  actions: { width: '100%', maxWidth: 340, gap: 10, marginTop: 20 },
  hint: { fontSize: 12, lineHeight: 17, textAlign: 'center', marginTop: 14, maxWidth: 320 },
});
