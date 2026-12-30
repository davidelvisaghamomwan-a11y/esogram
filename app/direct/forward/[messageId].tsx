/**
 * Forward a message — esogram://direct/forward/:messageId
 *
 * The chat's Forward action opens this screen. It shows the message you picked,
 * then one row per conversation; tick one or more and send. The forwarded copy
 * carries the "Forwarded" label in the new thread (see `store/dmStore.forward`)
 * and the sender is you.
 *
 * The route takes only the message id, so the link works from a notification
 * too: the screen finds the message across every thread.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { previewOf } from '@/lib/dm/format';
import { sortThreads, summarizeThread, useDmStore } from '@/store/dmStore';
import { useProfileStore } from '@/store/profileStore';
import { EmptyDm, ThreadAvatar } from '@/components/dm/ui';
import { Notice, useNotice } from '@/components/profile/ui';
import { goBack } from '@/utils/navigation';

export default function ForwardMessageScreen() {
  const params = useLocalSearchParams<{ messageId?: string }>();
  const messageId = typeof params.messageId === 'string' ? params.messageId : '';
  const theme = useTheme();
  const { safeBottom } = useLayout();
  const me = useProfileStore((state) => state.me);
  const threads = useDmStore((state) => state.threads);
  const messages = useDmStore((state) => state.messages);
  const forward = useDmStore((state) => state.forward);
  const { notice, show } = useNotice();

  const [selected, setSelected] = useState<string[]>([]);

  /** The message plus the thread it came from, found by id alone. */
  const found = useMemo(() => {
    for (const thread of threads) {
      const message = (messages[thread.id] ?? []).find((item) => item.id === messageId);
      if (message) return { message, thread };
    }
    return null;
  }, [messageId, messages, threads]);

  const targets = useMemo(
    () => sortThreads(threads.filter((thread) => !(thread.request && thread.requestIncoming !== false) && !thread.blocked && thread.id !== found?.thread.id)),
    [found?.thread.id, threads]
  );

  const toggle = (id: string) =>
    setSelected((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
    );

  const send = () => {
    if (!found) return;
    if (selected.length === 0) {
      show('Pick a conversation first');
      return;
    }
    forward(found.message.id, found.thread.id, selected);
    goBack(`/direct/t/${found.thread.id}`);
    show(selected.length === 1 ? 'Forwarded' : `Forwarded to ${selected.length} chats`);
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable
          onPress={() => goBack(found ? `/direct/t/${found.thread.id}` : '/direct/inbox')}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Forward</Text>
        <Pressable
          onPress={send}
          style={styles.sendButton}
          accessibilityRole="button"
          accessibilityLabel={`Forward to ${selected.length} chats`}>
          <Text
            style={[
              styles.sendText,
              { color: selected.length > 0 ? theme.accent : theme.textMuted },
            ]}>
            Send
          </Text>
        </Pressable>
      </View>

      {!found ? (
        <EmptyDm
          title="Message not found"
          text="This link does not point to a message any more."
          actionLabel="Open inbox"
          onAction={() => goBack('/direct/inbox')}
        />
      ) : (
        <ScrollView contentContainerStyle={{ paddingBottom: safeBottom + 30 }}>
          {/* What you are forwarding */}
          <View style={[styles.quote, { backgroundColor: theme.surface }]}>
            <Ionicons name="arrow-redo-outline" size={18} color={theme.textMuted} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.quoteTitle, { color: theme.text }]} numberOfLines={1}>
                {found.message.senderId === me ? 'Your message' : found.message.senderId}
              </Text>
              <Text style={[styles.quoteText, { color: theme.textMuted }]} numberOfLines={2}>
                {previewOf(found.message, found.message.senderId === me)}
              </Text>
            </View>
          </View>

          <Text style={[styles.hint, { color: theme.textMuted }]}>
            {selected.length > 0
              ? `${selected.length} selected`
              : 'Pick one or more conversations.'}
          </Text>

          {targets.length === 0 ? (
            <EmptyDm
              title="No other conversations"
              text="Start a chat first, then forward this message to it."
              actionLabel="New message"
              onAction={() => goBack('/direct/new')}
            />
          ) : (
            targets.map((thread) => {
              const summary = summarizeThread({ messages }, thread);
              const checked = selected.includes(thread.id);
              return (
                <Pressable
                  key={thread.id}
                  onPress={() => toggle(thread.id)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked }}
                  accessibilityLabel={`${checked ? 'Remove' : 'Add'} ${summary.name}`}
                  style={({ pressed }) => [
                    styles.row,
                    { backgroundColor: pressed ? theme.surface : 'transparent' },
                  ]}>
                  <ThreadAvatar thread={thread} size={48} online={summary.online} />
                  <View style={styles.rowBody}>
                    <Text style={[styles.rowName, { color: theme.text }]} numberOfLines={1}>
                      {summary.name}
                    </Text>
                    <Text style={[styles.rowPreview, { color: theme.textMuted }]} numberOfLines={1}>
                      {summary.preview}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.check,
                      {
                        backgroundColor: checked ? theme.accent : 'transparent',
                        borderColor: checked ? theme.accent : theme.border,
                      },
                    ]}>
                    {checked ? <Ionicons name="checkmark" size={15} color={theme.onAccent} /> : null}
                  </View>
                </Pressable>
              );
            })
          )}
        </ScrollView>
      )}

      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    paddingHorizontal: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 17, fontWeight: '700' },
  sendButton: { paddingHorizontal: 14, minHeight: 44, justifyContent: 'center' },
  sendText: { fontSize: 15, fontWeight: '700' },
  quote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    margin: 16,
    padding: 12,
    borderRadius: 12,
  },
  quoteTitle: { fontSize: 13, fontWeight: '700' },
  quoteText: { fontSize: 13, marginTop: 2 },
  hint: { fontSize: 12, paddingHorizontal: 18, paddingBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 9 },
  rowBody: { flex: 1, gap: 2 },
  rowName: { fontSize: 15, fontWeight: '600' },
  rowPreview: { fontSize: 13 },
  check: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
});
