/**
 * Blocked conversation — /direct/blocked/:username
 *
 * Deep link: esogram://direct/blocked/:username
 *
 * Two different states, never mixed:
 *   - You blocked them: the banner says so and shows Unblock. The history stays
 *     readable, but the input is disabled and says why.
 *   - They blocked you: "You can't send messages to this user", with no Unblock
 *     button. Only the other person can undo that block.
 *
 * Opening a normal thread with a blocked account redirects here, so a bookmarked
 * /direct/t/:id link cannot get around the block.
 */
import { Ionicons } from '@expo/vector-icons';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { FlatList, Image, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useBlockedStore } from '@/store/blockedStore';
import { useDmStore } from '@/store/dmStore';
import { useProfileStore } from '@/store/profileStore';
import { UserNotFound } from '@/components/profile/UserNotFound';
import { Notice, useNotice } from '@/components/profile/ui';
import { go, goBack } from '@/utils/navigation';
import { confirm } from '@/utils/confirm';

export default function BlockedChatScreen() {
  const params = useLocalSearchParams<{ username?: string }>();
  const username = typeof params.username === 'string' ? params.username : '';
  const theme = useTheme();
  const users = useProfileStore((state) => state.users);
  const me = useProfileStore((state) => state.me);
  const threads = useDmStore((state) => state.threads);
  const messages = useDmStore((state) => state.messages);
  const blocked = useBlockedStore((state) => state.isBlocked);
  const hasBlockedMe = useBlockedStore((state) => state.hasBlocked);
  const unblockUser = useBlockedStore((state) => state.unblockUser);
  const { notice, show } = useNotice();

  if (!username) return <UserNotFound />;

  const theyBlockedMe = hasBlockedMe(username);
  const iBlockedThem = blocked(username);
  const user = users[username];

  // A normal link with no block state shows the normal conversation.
  const thread = threads.find(
    (item) => item.kind === 'direct' && item.members.includes(username) && item.members.includes(me)
  );
  if (!iBlockedThem && !theyBlockedMe) {
    return thread ? (
      <Redirect href={`/direct/t/${thread.id}`} />
    ) : (
      <Redirect href="/direct/inbox" />
    );
  }

  const askUnblock = async () => {
    const ok = await confirm({
      title: `Unblock @${username}?`,
      message: "They'll be able to see your posts and follow you again.",
      confirmLabel: 'Unblock',
    });
    if (!ok) return;
    unblockUser(username);
    show(`Unblocked @${username}`);
    // The conversation is usable again. If it exists, open it; otherwise inbox.
    if (thread) go(`/direct/t/${thread.id}`);
    else go('/direct/inbox');
  };

  const history = thread ? messages[thread.id] ?? [] : [];

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable
          onPress={() => goBack('/direct/inbox')}
          style={styles.headerButton}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Image
          source={{ uri: user?.avatar ?? `https://i.pravatar.cc/80?u=${encodeURIComponent(username)}` }}
          style={styles.headerAvatar}
        />
        <View style={styles.headerText}>
          <Text style={[styles.headerName, { color: theme.text }]} numberOfLines={1}>
            {user?.displayName ?? username}
          </Text>
          <Text style={[styles.headerHandle, { color: theme.textMuted }]} numberOfLines={1}>
            {username}
          </Text>
        </View>
        <View style={styles.headerButton} />
      </View>

      {/* Banner: the difference between the two states is this text and button. */}
      <View style={[styles.banner, { backgroundColor: theme.surface, borderBottomColor: theme.border }]}>
        <Ionicons
          name={iBlockedThem ? 'ban-outline' : 'lock-closed-outline'}
          size={18}
          color={theme.textMuted}
        />
        <Text style={[styles.bannerText, { color: theme.text }]}>
          {iBlockedThem
            ? `You blocked @${username}`
            : `You can't send messages to this user`}
        </Text>
        {iBlockedThem ? (
          <Pressable
            onPress={() => void askUnblock()}
            style={[styles.unblockBtn, { backgroundColor: '#0095F6' }]}
            accessibilityRole="button"
            accessibilityLabel={`Unblock ${username}`}>
            <Text style={styles.unblockText}>Unblock</Text>
          </Pressable>
        ) : null}
      </View>

      <FlatList
        data={history}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <Text style={[styles.emptyText, { color: theme.textMuted }]}>
            {iBlockedThem
              ? 'This conversation is empty.'
              : `Messages from this account are hidden while they have blocked you.`}
          </Text>
        }
        renderItem={({ item }) => {
          const mine = item.senderId === me;
          return (
            <View
              style={[
                styles.bubble,
                mine
                  ? [styles.mine, { backgroundColor: theme.dmOwnBubble }]
                  : [styles.theirs, { backgroundColor: theme.dmOtherBubble }],
              ]}>
              <Text style={{ color: mine ? theme.dmOwnText : theme.dmOtherText, fontSize: 15 }}>
                {item.text || (item.kind === 'photo' ? 'Photo' : item.kind === 'voice' ? 'Voice message' : 'Message')}
              </Text>
            </View>
          );
        }}
      />

      {/* Input stays visible but disabled: the person can see why. */}
      <View
        style={[
          styles.inputBar,
          { borderTopColor: theme.border, backgroundColor: theme.background, paddingBottom: 10 },
        ]}>
        <View style={[styles.input, { borderColor: theme.border, backgroundColor: theme.surface }]}>
          <Text style={[styles.inputText, { color: theme.textMuted }]} numberOfLines={1}>
            {iBlockedThem
              ? 'You blocked this user. Unblock to send messages.'
              : "You can't send messages to this user."}
          </Text>
        </View>
        <View style={[styles.send, { backgroundColor: theme.border }]}>
          <Ionicons name="arrow-up" size={18} color={theme.textMuted} />
        </View>
      </View>

      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingRight: 4,
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerAvatar: { width: 32, height: 32, borderRadius: 16, backgroundColor: '#EFEFEF' },
  headerText: { flex: 1 },
  headerName: { fontSize: 14, fontWeight: '700' },
  headerHandle: { fontSize: 12 },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  bannerText: { flex: 1, fontSize: 13, lineHeight: 18 },
  unblockBtn: { height: 30, paddingHorizontal: 10, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  unblockText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  listContent: { padding: 12, gap: 8, flexGrow: 1 },
  bubble: { maxWidth: '75%', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16 },
  mine: { alignSelf: 'flex-end' },
  theirs: { alignSelf: 'flex-start' },
  emptyText: { fontSize: 13, textAlign: 'center', marginTop: 40 },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  input: { flex: 1, minHeight: 40, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, justifyContent: 'center', paddingHorizontal: 14 },
  inputText: { fontSize: 14 },
  send: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
});
