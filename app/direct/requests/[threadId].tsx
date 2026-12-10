/**
 * One message request — instaclone://direct/requests/:threadId
 *
 * The messages stay visible but unread until Accept. Delete removes the
 * request; Block removes it and adds the person to the blocked list, which
 * `store/profileStore.ts` and the privacy settings already read.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useDmStore } from '@/store/dmStore';
import { useProfileStore } from '@/store/profileStore';
import { EmptyDm, PersonAvatar } from '@/components/dm/ui';
import { Notice, ScreenHeader, useNotice } from '@/components/profile/ui';
import { clockTime } from '@/lib/dm/format';
import { go, goBack, goReplace } from '@/utils/navigation';

export default function RequestDetailScreen() {
  const params = useLocalSearchParams<{ threadId?: string }>();
  const threadId = typeof params.threadId === 'string' ? params.threadId : '';
  const theme = useTheme();
  const { gutter, safeBottom } = useLayout();
  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const blockUser = useProfileStore((state) => state.blockUser);
  const threads = useDmStore((state) => state.threads);
  const messages = useDmStore((state) => state.messages[threadId]) ?? [];
  const acceptRequest = useDmStore((state) => state.acceptRequest);
  const declineRequest = useDmStore((state) => state.declineRequest);
  const { notice, show } = useNotice();

  const thread = useMemo(() => threads.find((item) => item.id === threadId), [threads, threadId]);
  const other = thread?.members.find((member) => member !== me) ?? '';
  const account = users[other];

  if (!thread) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
        <ScreenHeader title="Message request" />
        <EmptyDm
          title="Request not found"
          text="It may have been deleted already."
          actionLabel="Back to requests"
          onAction={() => go('/direct/requests')}
        />
      </SafeAreaView>
    );
  }

  if (!thread.request) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
        <ScreenHeader title="Message request" />
        <EmptyDm
          title="This request is accepted"
          text="Open the chat to keep talking."
          actionLabel="Open chat"
          onAction={() => goReplace(`/direct/t/${thread.id}`)}
        />
      </SafeAreaView>
    );
  }

  const accept = () => {
    acceptRequest(thread.id);
    goReplace(`/direct/t/${thread.id}`);
  };

  const decline = () => {
    declineRequest(thread.id);
    goBack('/direct/requests');
  };

  const block = () => {
    blockUser(other);
    declineRequest(thread.id);
    show('Blocked');
    goBack('/direct/requests');
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <ScreenHeader title="Message request" />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: gutter, paddingBottom: safeBottom + 32 }}>
        <View style={styles.head}>
          <PersonAvatar username={other} size={84} />
          <Text style={[styles.name, { color: theme.text }]}>{thread.nickname || other}</Text>
          <Text style={[styles.handle, { color: theme.textMuted }]}>
            {account?.displayName ? `${account.displayName} · ${other}` : other}
          </Text>
          <View style={[styles.badge, { backgroundColor: theme.dmInput }]}>
            <Ionicons name="mail-unread-outline" size={13} color={theme.text} />
            <Text style={[styles.badgeText, { color: theme.text }]}>Message request</Text>
          </View>
        </View>

        <Text style={[styles.info, { color: theme.textMuted }]}>
          {other} does not follow you. They will not know you read this until you accept. The
          conversation can move to your inbox if you reply or accept.
        </Text>

        <View style={[styles.preview, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          {messages.length === 0 ? (
            <Text style={[styles.empty, { color: theme.textMuted }]}>No messages in this request.</Text>
          ) : (
            messages.map((message) => (
              <View key={message.id} style={styles.messageRow}>
                <PersonAvatar username={message.senderId} size={24} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.messageText, { color: theme.text }]}>{message.text ?? 'Sent an attachment'}</Text>
                  <Text style={[styles.time, { color: theme.textMuted }]}>{clockTime(message.createdAt)}</Text>
                </View>
              </View>
            ))
          )}
        </View>

        <Pressable
          onPress={accept}
          style={[styles.primary, { backgroundColor: theme.accent }]}
          accessibilityRole="button">
          <Text style={[styles.primaryText, { color: theme.onAccent }]}>Accept</Text>
        </Pressable>
        <Pressable
          onPress={decline}
          style={[styles.secondary, { borderColor: theme.border }]}
          accessibilityRole="button">
          <Text style={[styles.secondaryText, { color: theme.text }]}>Delete request</Text>
        </Pressable>
        <Pressable
          onPress={block}
          style={styles.linkRow}
          accessibilityRole="button">
          <Ionicons name="ban-outline" size={18} color={theme.danger} />
          <Text style={[styles.linkText, { color: theme.danger }]}>Block {other}</Text>
        </Pressable>
        <Pressable onPress={() => go(`/profile/${other}`)} style={styles.linkRow} accessibilityRole="button">
          <Ionicons name="person-outline" size={18} color={theme.text} />
          <Text style={[styles.linkText, { color: theme.text }]}>View profile</Text>
        </Pressable>
        <Pressable onPress={() => show('Report sent')} style={styles.linkRow} accessibilityRole="button">
          <Ionicons name="flag-outline" size={18} color={theme.textMuted} />
          <Text style={[styles.linkText, { color: theme.textMuted }]}>Report</Text>
        </Pressable>
      </ScrollView>
      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  head: { alignItems: 'center', paddingVertical: 20, gap: 6 },
  name: { fontSize: 19, fontWeight: '700', marginTop: 6 },
  handle: { fontSize: 13 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4, marginTop: 4 },
  badgeText: { fontSize: 11, fontWeight: '600' },
  info: { fontSize: 12, lineHeight: 18, textAlign: 'center', paddingHorizontal: 10, paddingBottom: 14 },
  preview: { borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, padding: 12, gap: 12 },
  messageRow: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  messageText: { fontSize: 14, lineHeight: 19 },
  time: { fontSize: 10, marginTop: 2 },
  empty: { fontSize: 13, textAlign: 'center', paddingVertical: 10 },
  primary: { minHeight: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginTop: 18 },
  primaryText: { fontSize: 14, fontWeight: '700' },
  secondary: { minHeight: 48, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  secondaryText: { fontSize: 14, fontWeight: '600' },
  linkRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 46 },
  linkText: { fontSize: 13, fontWeight: '600' },
});
