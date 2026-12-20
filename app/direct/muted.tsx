/**
 * Muted chats — esogram://direct/muted
 * https://esogram.app/direct/muted
 *
 * Muted chats stay in the inbox; this screen is only a filter, so you can find
 * them all in one place. A muted chat shows a grey count and a crossed bell,
 * and sends no push, sound or vibration.
 */
import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { summarizeThread, useDmStore } from '@/store/dmStore';
import { useOrganizeActions, useOrganizedThreads } from '@/store/chatOrganizeStore';
import { MUTE_OPTIONS, muteUntilLabel, type MuteDuration } from '@/data/mockOrganize';
import { ThreadRow } from '@/components/dm/ThreadRow';
import { EmptyDm } from '@/components/dm/ui';
import { ListRow, Notice, Sheet, useNotice } from '@/components/profile/ui';
import { go, goBack } from '@/utils/navigation';
import type { DmThread } from '@/lib/dmData';

export default function MutedChatsScreen() {
  const theme = useTheme();
  const { safeBottom } = useLayout();
  const messages = useDmStore((state) => state.messages);
  const archiveChat = useDmStore((state) => state.archiveChat);
  const { muted } = useOrganizedThreads();
  const organize = useOrganizeActions();
  const { notice, show } = useNotice();
  const [menuFor, setMenuFor] = useState<DmThread | null>(null);
  const [muteFor, setMuteFor] = useState<DmThread | null>(null);

  const rows = useMemo(
    () => muted.map((thread) => summarizeThread({ messages }, thread)),
    [messages, muted]
  );

  const mute = (thread: DmThread, duration: MuteDuration) => {
    organize.muteChat(thread.id, duration);
    show(MUTE_OPTIONS.find((item) => item.key === duration)?.toast ?? 'Muted');
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable onPress={() => goBack('/direct/inbox')} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <View style={styles.titleWrap}>
          <Text style={[styles.title, { color: theme.text }]}>Muted Chats</Text>
          {muted.length > 0 ? <Text style={[styles.count, { color: theme.textMuted }]}>{muted.length}</Text> : null}
        </View>
        <View style={styles.iconButton} />
      </View>

      <FlatList
        data={rows}
        keyExtractor={(item) => item.thread.id}
        contentContainerStyle={{ paddingBottom: safeBottom + 30 }}
        ListHeaderComponent={
          <View style={[styles.info, { backgroundColor: theme.surface }]}>
            <Ionicons name="notifications-off-outline" size={18} color={theme.textMuted} />
            <Text style={[styles.infoText, { color: theme.textMuted }]}>
              These chats still arrive, without a push, a sound or a vibration. Their count is grey,
              so it does not pull your eye.
            </Text>
          </View>
        }
        ListEmptyComponent={
          <EmptyDm
            icon="notifications-off-outline"
            title="No muted chats"
            text="Mute a chat from the inbox to quiet it down."
            actionLabel="Back to inbox"
            onAction={() => go('/direct/inbox')}
          />
        }
        renderItem={({ item }) => (
          <ThreadRow
            summary={item}
            dimmed
            onPress={() => go(`/direct/t/${item.thread.id}`)}
            onLongPress={() => setMenuFor(item.thread)}
            onArchive={() => {
              archiveChat(item.thread.id);
              show('Archived');
            }}
            onMute={() => setMuteFor(item.thread)}
            onDelete={() => {
              setMenuFor(item.thread);
            }}
          />
        )}
      />

      <Sheet
        visible={Boolean(menuFor)}
        onClose={() => setMenuFor(null)}
        title={menuFor ? summarizeThread({ messages }, menuFor).name : ''}>
        {menuFor ? (
          <>
            <Text style={[styles.until, { color: theme.textMuted }]}>{muteUntilLabel(menuFor) || 'Not muted'}</Text>
            <ListRow
              title="Unmute"
              subtitle="Push, sound and the blue count come back"
              icon="notifications-outline"
              onPress={() => {
                const target = menuFor;
                setMenuFor(null);
                organize.unmuteChat(target.id);
                show('Unmuted');
              }}
            />
            <ListRow
              title="Change mute length"
              icon="timer-outline"
              onPress={() => {
                const target = menuFor;
                setMenuFor(null);
                setMuteFor(target);
              }}
            />
            <ListRow
              title="Archive chat"
              icon="archive-outline"
              onPress={() => {
                const target = menuFor;
                setMenuFor(null);
                archiveChat(target.id);
                show('Archived');
              }}
            />
            <ListRow
              title="Open chat"
              icon="chatbubble-outline"
              onPress={() => {
                const target = menuFor;
                setMenuFor(null);
                go(`/direct/t/${target.id}`);
              }}
            />
          </>
        ) : null}
      </Sheet>

      <Sheet visible={Boolean(muteFor)} onClose={() => setMuteFor(null)} title="Mute notifications">
        {MUTE_OPTIONS.map((option) => (
          <ListRow
            key={option.key}
            title={option.label}
            icon="notifications-off-outline"
            onPress={() => {
              const target = muteFor;
              setMuteFor(null);
              if (target) mute(target, option.key);
            }}
          />
        ))}
      </Sheet>

      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  titleWrap: { flex: 1, flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  title: { fontSize: 16, fontWeight: '700' },
  count: { fontSize: 13, fontWeight: '600' },
  info: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, margin: 16, padding: 14, borderRadius: 12 },
  infoText: { flex: 1, fontSize: 12, lineHeight: 18 },
  until: { fontSize: 12, paddingHorizontal: 16, paddingBottom: 8 },
});
