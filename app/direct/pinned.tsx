/**
 * Pinned chats — esogram://direct/pinned
 * https://esogram.app/direct/pinned
 *
 * The edit screen for the Pinned section: the pinned chats first, then every
 * other chat with a Pin button. Three is the cap; a fourth shows the same alert
 * as the inbox. Done returns to the inbox.
 */
import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { sortThreads, summarizeThread, useDmStore } from '@/store/dmStore';
import { useOrganizeActions, useOrganizedThreads } from '@/store/chatOrganizeStore';
import { MAX_PINNED } from '@/data/mockOrganize';
import { EmptyDm, ThreadAvatar } from '@/components/dm/ui';
import { Notice, useNotice } from '@/components/profile/ui';
import { goBack } from '@/utils/navigation';
import { confirm } from '@/utils/confirm';

export default function PinnedChatsScreen() {
  const theme = useTheme();
  const { safeBottom } = useLayout();
  const threads = useDmStore((state) => state.threads);
  const messages = useDmStore((state) => state.messages);
  const { pinned } = useOrganizedThreads();
  const organize = useOrganizeActions();
  const { notice, show } = useNotice();
  const [busy, setBusy] = useState(false);

  const others = useMemo(
    () =>
      sortThreads(
        threads.filter((thread) => !thread.pinned && !thread.archived && !(thread.request && thread.requestIncoming !== false) && !thread.blocked)
      ),
    [threads]
  );

  const pin = async (threadId: string) => {
    if (busy) return;
    setBusy(true);
    const ok = organize.pinChat(threadId);
    setBusy(false);
    if (ok) {
      show('Pinned');
      return;
    }
    const openEdit = await confirm({
      title: `You can only pin ${MAX_PINNED} chats`,
      message: 'Unpin one first, then pin this chat.',
      confirmLabel: 'Unpin one',
    });
    if (!openEdit) return;
  };

  const row = (threadId: string, isPinned: boolean) => {
    const thread = threads.find((item) => item.id === threadId);
    if (!thread) return null;
    const summary = summarizeThread({ messages }, thread);
    return (
      <View key={threadId} style={styles.row}>
        <ThreadAvatar thread={thread} size={44} online={summary.online} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
            {summary.name}
          </Text>
          <Text style={[styles.preview, { color: theme.textMuted }]} numberOfLines={1}>
            {summary.preview}
          </Text>
        </View>
        <Pressable
          onPress={() => {
            if (isPinned) {
              organize.unpinChat(threadId);
              show('Unpinned');
            } else {
              void pin(threadId);
            }
          }}
          style={[
            styles.button,
            { backgroundColor: isPinned ? theme.surface : theme.accent },
          ]}
          accessibilityRole="button"
          accessibilityLabel={isPinned ? `Unpin ${summary.name}` : `Pin ${summary.name}`}>
          <Ionicons
            name={isPinned ? 'pin-outline' : 'pin'}
            size={14}
            color={isPinned ? theme.text : theme.onAccent}
          />
          <Text
            style={[styles.buttonText, { color: isPinned ? theme.text : theme.onAccent }]}>
            {isPinned ? 'Unpin' : 'Pin'}
          </Text>
        </Pressable>
      </View>
    );
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable onPress={() => goBack('/direct/inbox')} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: theme.text }]}>Pinned</Text>
          <Text style={[styles.subtitle, { color: theme.textMuted }]}>
            {pinned.length}/{MAX_PINNED} pinned
          </Text>
        </View>
        <Pressable
          onPress={() => goBack('/direct/inbox')}
          style={styles.done}
          accessibilityRole="button"
          accessibilityLabel="Done">
          <Text style={[styles.doneText, { color: theme.accent }]}>Done</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: safeBottom + 30 }}>
        <Text style={[styles.section, { color: theme.textMuted }]}>PINNED</Text>
        {pinned.length === 0 ? (
          <EmptyDm
            icon="pin-outline"
            title="Nothing pinned"
            text={`Pin up to ${MAX_PINNED} chats to keep them at the top of your inbox.`}
          />
        ) : (
          pinned.map((thread) => row(thread.id, true))
        )}

        <Text style={[styles.section, { color: theme.textMuted }]}>ALL CHATS</Text>
        {others.length === 0 ? (
          <Text style={[styles.hint, { color: theme.textMuted }]}>No other chats yet.</Text>
        ) : (
          others.map((thread) => row(thread.id, false))
        )}
      </ScrollView>

      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingHorizontal: 2, borderBottomWidth: StyleSheet.hairlineWidth },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 16, fontWeight: '700' },
  subtitle: { fontSize: 11, marginTop: 1 },
  done: { paddingHorizontal: 14, minHeight: 44, justifyContent: 'center' },
  doneText: { fontSize: 15, fontWeight: '700' },
  section: { fontSize: 12, fontWeight: '700', letterSpacing: 0.6, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8, minHeight: 60 },
  name: { fontSize: 14, fontWeight: '600' },
  preview: { fontSize: 12, marginTop: 1 },
  button: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 8, paddingHorizontal: 12, height: 32 },
  buttonText: { fontSize: 13, fontWeight: '700' },
  hint: { fontSize: 12, paddingHorizontal: 16, paddingVertical: 10 },
});
