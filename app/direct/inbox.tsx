/**
 * Direct inbox — instaclone://direct/inbox
 *
 * From the top: account switcher, new message and message settings; the search
 * pill (because a DM is usually "find this person fast"); message requests;
 * notes (reply to a face, not a name); then the threads, pinned first.
 *
 * Long-press a thread for pin, mute, mark unread, archive, view profile and
 * delete. Every element below is a link to a real screen.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { sortThreads, summarizeThread, useDmStore } from '@/store/dmStore';
import { useProfileStore } from '@/store/profileStore';
import { type DmThread } from '@/lib/dmData';
import { ThreadRow } from '@/components/dm/ThreadRow';
import { NotesRow } from '@/components/dm/NotesRow';
import { ActiveCallBar } from '@/components/dm/ActiveCallBar';
import { DmSidebar } from '@/components/dm/DmSidebar';
import { EmptyDm, SearchPill, PersonAvatar } from '@/components/dm/ui';
import { ListRow, Notice, Sheet, useNotice } from '@/components/profile/ui';
import { go, goBack } from '@/utils/navigation';
import { prepareDmNotifications } from '@/lib/dm/notifications';

export default function DmInboxScreen() {
  const theme = useTheme();
  const { gutter, safeBottom, tablet } = useLayout();
  const insets = useSafeAreaInsets();
  const me = useProfileStore((state) => state.me);
  const threads = useDmStore((state) => state.threads);
  const messages = useDmStore((state) => state.messages);
  const setActiveThread = useDmStore((state) => state.setActiveThread);
  const togglePinThread = useDmStore((state) => state.togglePinThread);
  const toggleMuteThread = useDmStore((state) => state.toggleMuteThread);
  const markUnread = useDmStore((state) => state.markUnread);
  const toggleArchiveThread = useDmStore((state) => state.toggleArchiveThread);
  const deleteThread = useDmStore((state) => state.deleteThread);
  const { notice, show } = useNotice();

  const [menuThread, setMenuThread] = useState<DmThread | null>(null);
  const [archivedOpen, setArchivedOpen] = useState(false);

  useEffect(() => {
    setActiveThread(null);
    void prepareDmNotifications();
  }, [setActiveThread]);

  const requests = useMemo(
    () => threads.filter((thread) => thread.request && !thread.hiddenRequest),
    [threads]
  );
  const archived = useMemo(() => threads.filter((thread) => thread.archived && !thread.request), [threads]);
  const inbox = useMemo(
    () =>
      sortThreads(threads.filter((thread) => !thread.request && !thread.archived && !thread.blocked)),
    [threads]
  );
  const rows = inbox.map((thread) => summarizeThread({ messages }, thread));

  const menuName = menuThread
    ? summarizeThread({ messages }, menuThread).name
    : '';

  /*
   * Tablet and open Fold: a two-pane Direct. The list sits on the left and an
   * empty state asks for a chat on the right. A tap opens the thread, which
   * keeps the same two panes, so the inbox does not push a full screen.
   */
  if (tablet) {
    return (
      <View style={{ flex: 1, flexDirection: 'row', backgroundColor: theme.background }}>
        <DmSidebar activeId="" />
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 32, paddingBottom: 32 + insets.bottom }}>
          <View style={{ width: 88, height: 88, borderRadius: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.surface }}>
            <Ionicons name="chatbubbles-outline" size={44} color={theme.textMuted} />
          </View>
          <Text style={{ color: theme.text, fontSize: 20, fontWeight: '700' }}>Select a conversation</Text>
          <Text style={{ color: theme.textMuted, fontSize: 14, textAlign: 'center', lineHeight: 20 }}>
            Choose a chat on the left to open it here.
          </Text>
        </View>
      </View>
    );
  }

  return (    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      {/* Account, new message, settings */}
      <View style={[styles.header, { paddingHorizontal: 4 }]}>
        <Pressable
          onPress={() => goBack('/profile')}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Pressable
          onPress={() => go(`/profile/${me}`)}
          style={styles.account}
          accessibilityRole="button"
          accessibilityLabel={`${me} profile`}>
          <Text style={[styles.accountName, { color: theme.text }]} numberOfLines={1}>
            {me}
          </Text>
          <Ionicons name="chevron-down" size={16} color={theme.text} />
        </Pressable>
        <Pressable
          onPress={() => go('/direct/settings')}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Message settings">
          <Ionicons name="options-outline" size={24} color={theme.text} />
        </Pressable>
        <Pressable
          onPress={() => go('/direct/new')}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="New message">
          <Ionicons name="create-outline" size={26} color={theme.text} />
        </Pressable>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: safeBottom + 32 }}>
        <SearchPill placeholder="Search messages" onPress={() => go('/direct/search')} />
        <ActiveCallBar />

        {requests.length > 0 ? (
          <Pressable
            onPress={() => go('/direct/requests')}
            style={[styles.requests, { marginHorizontal: gutter, backgroundColor: theme.surface }]}
            accessibilityRole="button"
            accessibilityLabel={`${requests.length} message requests`}>
            <View style={styles.requestAvatars}>
              {requests.slice(0, 3).map((thread, index) => {
                const other = thread.members.find((member) => member !== me) ?? me;
                return (
                  <View key={thread.id} style={{ marginLeft: index === 0 ? 0 : -12 }}>
                    <PersonAvatar username={other} size={34} ring={theme.background} />
                  </View>
                );
              })}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.requestTitle, { color: theme.text }]}>
                {requests.length} message request{requests.length === 1 ? '' : 's'}
              </Text>
              <Text style={[styles.requestText, { color: theme.textMuted }]} numberOfLines={1}>
                {requests
                  .slice(0, 2)
                  .map((thread) => summarizeThread({ messages }, thread).name)
                  .join(', ')}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
          </Pressable>
        ) : null}

        {/* Notes: thought bubbles above the message list. */}
        <NotesRow />

        <View style={[styles.divider, { backgroundColor: theme.border }]} />

        <View style={styles.sectionRow}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>Messages</Text>
          <Pressable
            onPress={() => go('/direct/requests')}
            accessibilityRole="button"
            accessibilityLabel="Message requests">
            <Text style={[styles.sectionLink, { color: theme.accent }]}>
              {requests.length > 0 ? `Requests (${requests.length})` : 'Requests'}
            </Text>
          </Pressable>
        </View>

        {rows.length === 0 ? (
          <EmptyDm
            title="No messages yet"
            text="Send a message to a friend. Your conversations stay here."
            actionLabel="New message"
            onAction={() => go('/direct/new')}
          />
        ) : (
          rows.map((summary) => (
            <ThreadRow
              key={summary.thread.id}
              summary={summary}
              onPress={() => go(`/direct/t/${summary.thread.id}`)}
              onLongPress={() => setMenuThread(summary.thread)}
            />
          ))
        )}

        {archived.length > 0 ? (
          <Pressable
            onPress={() => setArchivedOpen(true)}
            style={[styles.archived, { borderTopColor: theme.border }]}
            accessibilityRole="button">
            <Ionicons name="archive-outline" size={18} color={theme.textMuted} />
            <Text style={[styles.archivedText, { color: theme.textMuted }]}>
              Archived ({archived.length})
            </Text>
          </Pressable>
        ) : null}
      </ScrollView>

      {/* Thread long-press menu */}
      <Sheet
        visible={Boolean(menuThread)}
        onClose={() => setMenuThread(null)}
        title={menuName}>
        <ListRow
          title={menuThread?.pinned ? 'Unpin' : 'Pin to inbox'}
          icon={menuThread?.pinned ? 'pin-outline' : 'pin'}
          onPress={() => {
            if (menuThread) togglePinThread(menuThread.id);
            setMenuThread(null);
            show(menuThread?.pinned ? 'Unpinned' : 'Pinned');
          }}
        />
        <ListRow
          title={menuThread?.muted ? 'Unmute' : 'Mute notifications'}
          icon={menuThread?.muted ? 'notifications-outline' : 'notifications-off-outline'}
          onPress={() => {
            if (menuThread) toggleMuteThread(menuThread.id);
            setMenuThread(null);
            show(menuThread?.muted ? 'Notifications on' : 'Muted');
          }}
        />
        <ListRow
          title="Mark as unread"
          icon="ellipse-outline"
          onPress={() => {
            if (menuThread) markUnread(menuThread.id);
            setMenuThread(null);
            show('Marked as unread');
          }}
        />
        <ListRow
          title="Archive"
          icon="archive-outline"
          onPress={() => {
            if (menuThread) toggleArchiveThread(menuThread.id);
            setMenuThread(null);
            show('Archived');
          }}
        />
        {menuThread?.kind === 'direct' ? (
          <ListRow
            title="View profile"
            icon="person-outline"
            onPress={() => {
              const username = menuThread?.members.find((member) => member !== me);
              setMenuThread(null);
              if (username) go(`/profile/${username}`);
            }}
          />
        ) : (
          <ListRow
            title="Group info"
            icon="people-outline"
            onPress={() => {
              const id = menuThread?.id;
              setMenuThread(null);
              if (id) go(`/direct/t/${id}/info`);
            }}
          />
        )}
        <ListRow
          title="Delete chat"
          destructive
          icon="trash-outline"
          onPress={() => {
            if (menuThread) deleteThread(menuThread.id);
            setMenuThread(null);
            show('Chat deleted');
          }}
        />
      </Sheet>

      {/* Archived chats */}
      <Sheet visible={archivedOpen} onClose={() => setArchivedOpen(false)} title="Archived">
        {archived.map((thread) => {
          const summary = summarizeThread({ messages }, thread);
          return (
            <ListRow
              key={thread.id}
              title={summary.name}
              subtitle={summary.preview}
              icon="chatbubble-outline"
              onPress={() => {
                setArchivedOpen(false);
                go(`/direct/t/${thread.id}`);
              }}
              right={
                <Pressable
                  onPress={() => toggleArchiveThread(thread.id)}
                  style={styles.unarchive}
                  accessibilityRole="button"
                  accessibilityLabel="Unarchive">
                  <Text style={{ color: theme.accent, fontWeight: '600' }}>Unarchive</Text>
                </Pressable>
              }
            />
          );
        })}
        {archived.length === 0 ? <EmptyDm title="Nothing archived" /> : null}
      </Sheet>

      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 52 },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  account: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44 },
  accountName: { fontSize: 19, fontWeight: '700', flexShrink: 1 },
  requests: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 12,
    padding: 10,
    marginTop: 12,
  },
  requestAvatars: { flexDirection: 'row', alignItems: 'center' },
  requestTitle: { fontSize: 14, fontWeight: '700' },
  requestText: { fontSize: 12, marginTop: 1 },
  notesRow: { gap: 14, paddingTop: 16, paddingBottom: 12 },
  noteItem: { width: 74, alignItems: 'center' },
  noteRing: { borderWidth: 2, borderRadius: 34, padding: 2 },
  notePlus: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noteName: { fontSize: 11, fontWeight: '600', marginTop: 6, maxWidth: '100%' },
  noteText: { fontSize: 10, marginTop: 1, maxWidth: '100%' },
  divider: { height: StyleSheet.hairlineWidth, marginHorizontal: 16 },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 6,
  },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
  sectionLink: { fontSize: 13, fontWeight: '600' },
  archived: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 18,
    paddingVertical: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: 8,
  },
  archivedText: { fontSize: 13, fontWeight: '600' },
  unarchive: { paddingHorizontal: 6, paddingVertical: 8 },
  noteRoot: { flex: 1, justifyContent: 'flex-end' },
  noteBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.45)' },
  noteSheet: {
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
    paddingHorizontal: 16,
  },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, marginBottom: 12 },
  noteSheetTitle: { fontSize: 17, fontWeight: '700', textAlign: 'center' },
  noteSheetHint: { fontSize: 12, textAlign: 'center', marginTop: 4 },
  noteInputWrap: { borderRadius: 24, paddingHorizontal: 16, marginTop: 14 },
  noteInput: { fontSize: 15, minHeight: 48, paddingVertical: 12 },
  emojiRow: { gap: 6, paddingVertical: 12 },
  emojiChip: { borderRadius: 20, padding: 6 },
  noteButton: { minHeight: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  noteButtonText: { fontSize: 14, fontWeight: '700' },
  deleteNote: { minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
});
