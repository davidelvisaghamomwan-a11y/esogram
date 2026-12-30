/**
 * Open a chat with a person — esogram://direct/:username
 *
 * The Profile screen's Message button and a shared `esogram://direct/alex`
 * link both land here. The screen finds an existing thread or creates one (as a
 * message request when the person does not follow you) and then replaces itself
 * with the chat, so Back goes to the inbox, not to this resolver.
 */
import { Redirect, useLocalSearchParams, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useDmStore } from '@/store/dmStore';
import { useProfileStore } from '@/store/profileStore';
import { EmptyDm } from '@/components/dm/ui';
import { ScreenHeader } from '@/components/profile/ui';
import { go } from '@/utils/navigation';

export default function DirectUserScreen() {
  const params = useLocalSearchParams<{
    username?: string;
    noteReply?: string;
    noteId?: string;
    callReply?: string;
  }>();
  const username = typeof params.username === 'string' ? params.username : '';
  const theme = useTheme();
  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const blocked = useProfileStore((state) => state.blocked);
  const openChatWith = useDmStore((state) => state.openChatWith);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [resolving, setResolving] = useState<boolean>(
    () => Boolean(username && username !== me && users[username] && !blocked.includes(username))
  );

  // The resolver runs in an effect: creating a thread writes to the store, and
  // a store write during render would update another component mid-render.
  useEffect(() => {
    if (!username || username === me || !users[username] || blocked.includes(username)) {
      setThreadId(null);
      setResolving(false);
      return;
    }
    // Load the Worker threads first, so a chat that already exists is reused
    // and the new chat gets its real Worker thread id.
    let alive = true;
    setResolving(true);
    void useDmStore.getState().syncThreads()
      .then(() => openChatWith(username))
      .then((id) => {
        if (!alive) return;
        setThreadId(id);
        setResolving(false);
      })
      .catch(() => {
        if (!alive) return;
        setThreadId(null);
        setResolving(false);
      });
    return () => {
      alive = false;
    };
  }, [blocked, me, openChatWith, username, users]);

  if (threadId) {
    const query = params.noteReply
      ? `?noteReply=${encodeURIComponent(params.noteReply)}&noteId=${encodeURIComponent(params.noteId ?? '')}&noteUser=${encodeURIComponent(username)}`
      : params.callReply
        ? `?callReply=${encodeURIComponent(params.callReply)}`
        : '';
    return (
      <Redirect
        href={(('/direct/t/' + threadId + query) as Href)}
      />
    );
  }

  if (resolving) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
        <ScreenHeader title="Message" />
        <View style={styles.loading}>
          <ActivityIndicator size="small" color={theme.textMuted} />
        </View>
      </SafeAreaView>
    );
  }

  const blockedUser = blocked.includes(username);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <ScreenHeader title="Message" />
      <Text style={[styles.name, { color: theme.textMuted }]}>{username || 'No username'}</Text>
      <EmptyDm
        icon="person-circle-outline"
        title="Cannot open this chat"
        text={
          blockedUser
            ? 'This account is blocked. Unblock it in Settings to message again.'
            : 'The account does not exist, or it is your own account.'
        }
        actionLabel="Open inbox"
        onAction={() => go('/direct/inbox')}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  name: { fontSize: 13, textAlign: 'center', paddingVertical: 10 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
