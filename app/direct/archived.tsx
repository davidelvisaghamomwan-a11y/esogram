/**
 * Archived chats — esogram://direct/archived
 * https://esogram.app/direct/archived
 *
 * Archived chats leave the inbox and get no badge. With "Keep archived" on
 * (the default) a new message does not pull them back; off, it does, and it
 * can notify again.
 *
 * Rows open the chat through /direct/archived/t/:threadId, which shows an
 * "This chat is archived" banner with an Unarchive button.
 */
import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import {
  FlatList,
  RefreshControl,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { summarizeThread, useDmStore } from '@/store/dmStore';
import { useOrganizeActions, useOrganizedThreads } from '@/store/chatOrganizeStore';
import { useProfileStore } from '@/store/profileStore';
import { MUTE_OPTIONS, type MuteDuration } from '@/data/mockOrganize';
import { ThreadRow } from '@/components/dm/ThreadRow';
import { EmptyDm } from '@/components/dm/ui';
import { ListRow, Notice, Sheet, useNotice } from '@/components/profile/ui';
import { go, goBack } from '@/utils/navigation';
import type { DmThread } from '@/lib/dmData';

export default function ArchivedChatsScreen() {
  const theme = useTheme();
  const { safeBottom } = useLayout();
  const me = useProfileStore((state) => state.me);
  const messages = useDmStore((state) => state.messages);
  const markUnread = useDmStore((state) => state.markUnread);
  const deleteThread = useDmStore((state) => state.deleteThread);
  const settings = useDmStore((state) => state.settings);
  const setSettings = useDmStore((state) => state.setSettings);
  const { archived } = useOrganizedThreads();
  const organize = useOrganizeActions();
  const { notice, show } = useNotice();
  const [menuFor, setMenuFor] = useState<DmThread | null>(null);
  const [muteFor, setMuteFor] = useState<DmThread | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const rows = useMemo(
    () => archived.map((thread) => summarizeThread({ messages }, thread)),
    [archived, messages]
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
          <Text style={[styles.title, { color: theme.text }]}>Archived Chats</Text>
          {archived.length > 0 ? (
            <Text style={[styles.count, { color: theme.textMuted }]}>{archived.length}</Text>
          ) : null}
        </View>
        <Pressable onPress={() => go('/direct/search')} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Search chats">
          <Ionicons name="search" size={22} color={theme.text} />
        </Pressable>
      </View>

      <FlatList
        data={rows}
        keyExtractor={(item) => item.thread.id}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              setTimeout(() => setRefreshing(false), 500);
            }}
            tintColor={theme.text}
          />
        }
        contentContainerStyle={{ paddingBottom: safeBottom + 30 }}
        ListHeaderComponent={
          <View>
            <View style={[styles.info, { backgroundColor: theme.surface }]}>
              <Ionicons name="archive-outline" size={18} color={theme.textMuted} />
              <Text style={[styles.infoText, { color: theme.textMuted }]}>
                Archived chats are hidden from your inbox. They do not notify you, and new messages
                stay archived by default.
              </Text>
            </View>
            <View style={styles.toggleRow}>
              <View style={{ flex: 1, paddingRight: 12 }}>
                <Text style={[styles.toggleTitle, { color: theme.text }]}>Keep chats archived</Text>
                <Text style={[styles.toggleSub, { color: theme.textMuted }]}>
                  {settings.keepArchived
                    ? 'New messages stay in Archived.'
                    : 'A new message moves the chat back to your inbox.'}
                </Text>
              </View>
              <Switch
                value={settings.keepArchived}
                onValueChange={(value) => {
                  setSettings({ keepArchived: value });
                  show(value ? 'New messages stay archived' : 'New messages return to inbox');
                }}
                trackColor={{ true: theme.accent, false: theme.border }}
                thumbColor="#FFFFFF"
                accessibilityLabel="Keep chats archived"
              />
            </View>
          </View>
        }
        ListEmptyComponent={
          <EmptyDm
            icon="archive-outline"
            title="No archived chats"
            text="Chats you archive will appear here."
            actionLabel="Back to inbox"
            onAction={() => go('/direct/inbox')}
          />
        }
        renderItem={({ item }) => (
          <ThreadRow
            summary={item}
            variant="archived"
            dimmed
            onPress={() => go(`/direct/archived/t/${item.thread.id}`)}
            onLongPress={() => setMenuFor(item.thread)}
            onArchive={() => {
              organize.unarchiveChat(item.thread.id);
              show('Unarchived');
            }}
            onDelete={() => {
              deleteThread(item.thread.id);
              show('Chat deleted');
            }}
            onMute={() => setMuteFor(item.thread)}
            onBlock={() => {
              const username = item.thread.members.find((member) => member !== me);
              setMenuFor(null);
              if (username) go(`/profile/${username}`);
            }}
          />
        )}
      />

      {/* Long-press: what you can do with an archived chat */}
      <Sheet
        visible={Boolean(menuFor)}
        onClose={() => setMenuFor(null)}
        title={menuFor ? summarizeThread({ messages }, menuFor).name : ''}>
        {menuFor ? (
          <>
            <ListRow
              title="Unarchive"
              subtitle="Move it back to the inbox"
              icon="archive-outline"
              onPress={() => {
                const target = menuFor;
                setMenuFor(null);
                organize.unarchiveChat(target.id);
                show('Unarchived');
              }}
            />
            <ListRow
              title={menuFor.muted ? 'Unmute' : 'Mute'}
              icon="notifications-off-outline"
              onPress={() => {
                const target = menuFor;
                setMenuFor(null);
                if (target.muted) {
                  organize.unmuteChat(target.id);
                  show('Unmuted');
                } else {
                  setMuteFor(target);
                }
              }}
            />
            <ListRow
              title="Mark as unread"
              icon="ellipse-outline"
              onPress={() => {
                const target = menuFor;
                setMenuFor(null);
                markUnread(target.id);
                show('Marked as unread');
              }}
            />
            <ListRow
              title="Delete chat"
              destructive
              icon="trash-outline"
              onPress={() => {
                const target = menuFor;
                setMenuFor(null);
                deleteThread(target.id);
                show('Chat deleted');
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
  toggleRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingBottom: 12 },
  toggleTitle: { fontSize: 14, fontWeight: '600' },
  toggleSub: { fontSize: 12, marginTop: 2 },
});
