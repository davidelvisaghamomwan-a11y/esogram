/**
 * Direct inbox — esogram://direct/inbox
 *
 * The order of the screen is the point of it:
 *   1. Pinned (max 3, newest pin first, light grey block) — the chats you always
 *      need, so they never move when a message arrives.
 *   2. The normal inbox (unread first, then newest) — muted chats stay here,
 *      with a grey count and a crossed bell, quiet but not hidden.
 *   3. Archived (collapsed count at the bottom) — out of sight, not deleted.
 *
 * Long-press a row for Pin / Mute / Archive / Mark unread / Delete. A fourth pin
 * asks you to unpin one first. Archiving shows a 3-second Undo.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { summarizeThread, useDmStore } from '@/store/dmStore';
import { useOrganizeActions, useOrganizedThreads, usePinnedCount } from '@/store/chatOrganizeStore';
import { useProfileStore } from '@/store/profileStore';
import { useBlockMuteStore } from '@/store/blockMuteStore';
import { type DmThread } from '@/lib/dmData';
import { MAX_PINNED, MUTE_OPTIONS, inboxOrder, type MuteDuration } from '@/data/mockOrganize';
import { ThreadRow } from '@/components/dm/ThreadRow';
import { ActiveCallBar } from '@/components/dm/ActiveCallBar';
import { DmSidebar } from '@/components/dm/DmSidebar';
import { EmptyDm, SearchPill } from '@/components/dm/ui';
import { ListRow, Notice, Sheet, useNotice } from '@/components/profile/ui';
import { go, goBack } from '@/utils/navigation';
import { prepareDmNotifications } from '@/lib/dm/notifications';
import { confirm } from '@/utils/confirm';

export default function DmInboxScreen() {
  const theme = useTheme();
  const { safeBottom, tablet } = useLayout();
  const insets = useSafeAreaInsets();
  const me = useProfileStore((state) => state.me);
  const threads = useDmStore((state) => state.threads);
  const messages = useDmStore((state) => state.messages);
  const setActiveThread = useDmStore((state) => state.setActiveThread);
  const markUnread = useDmStore((state) => state.markUnread);
  const deleteThread = useDmStore((state) => state.deleteThread);
  const settings = useDmStore((state) => state.settings);
  const mutedAccounts = useBlockMuteStore((state) => state.muted);
  const { pinned: pinnedThreads, archived } = useOrganizedThreads();
  const pinnedCount = usePinnedCount();
  const organize = useOrganizeActions();
  const { notice, show } = useNotice();

  const [menuThread, setMenuThread] = useState<DmThread | null>(null);
  const [muteThread, setMuteThread] = useState<DmThread | null>(null);
  const [undo, setUndo] = useState<{ thread: DmThread; name: string } | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [tab, setTab] = useState<'primary' | 'general' | 'requests'>('primary');

  useEffect(() => {
    setActiveThread(null);
    void prepareDmNotifications();
  }, [setActiveThread]);

  // A timed mute ends on its own; the inbox is where that becomes visible.
  useFocusEffect(
    useCallback(() => {
      organize.refreshMutes();
      // GET /api/threads: a chat that exists on the Worker shows up here.
      void useDmStore.getState().syncThreads();
      return undefined;
    }, [organize])
  );

  useEffect(
    () => () => {
      if (undoTimer.current) clearTimeout(undoTimer.current);
    },
    []
  );

  const mutedMessages = useMemo(
    () => new Set(mutedAccounts.filter((row) => row.muteMessages).map((row) => row.username)),
    [mutedAccounts]
  );

  const requests = useMemo(
    () => threads.filter((thread) => thread.request && thread.requestIncoming !== false && !thread.hiddenRequest && !thread.spam),
    [threads]
  );

  const general = useMemo(
    () =>
      [...threads]
        .filter(
          (thread) =>
            !(thread.request && thread.requestIncoming !== false) &&
            !thread.archived &&
            !thread.blocked &&
            (thread.muted || mutedMessages.has(thread.members.find((member) => member !== me) ?? ''))
        )
        .sort(inboxOrder),
    [me, mutedMessages, threads]
  );

  const pinned = useMemo(
    () => pinnedThreads.filter((thread) => !(thread.request && thread.requestIncoming !== false) && !thread.blocked),
    [pinnedThreads]
  );

  const inbox = useMemo(
    () =>
      [...threads]
        .filter(
          (thread) =>
            !(thread.request && thread.requestIncoming !== false) &&
            !thread.archived &&
            !thread.pinned &&
            !thread.blocked &&
            !mutedMessages.has(thread.members.find((member) => member !== me) ?? '')
        )
        .sort(inboxOrder),
    [me, mutedMessages, threads]
  );

  const rows = inbox.map((thread) => summarizeThread({ messages }, thread));
  const pinnedRows = pinned.map((thread) => summarizeThread({ messages }, thread));
  const generalRows = general.map((thread) => summarizeThread({ messages }, thread));
  const visibleRows = tab === 'general' ? generalRows : rows;

  const toast = (text: string) => {
    Haptics.selectionAsync().catch(() => {});
    show(text);
  };

  const pin = async (thread: DmThread) => {
    if (thread.pinned) {
      organize.unpinChat(thread.id);
      toast('Unpinned');
      return;
    }
    const ok = organize.pinChat(thread.id);
    if (!ok) {
      const openEdit = await confirm({
        title: `You can only pin ${MAX_PINNED} chats`,
        message: 'Unpin one to pin this chat.',
        confirmLabel: 'Unpin one',
      });
      if (openEdit) go('/direct/pinned');
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    show('Pinned');
  };

  const archive = (thread: DmThread) => {
    organize.archiveChat(thread.id);
    if (undoTimer.current) clearTimeout(undoTimer.current);
    setUndo({ thread, name: summarizeThread({ messages }, thread).name });
    show('Archived');
    undoTimer.current = setTimeout(() => setUndo(null), 3000);
  };

  const undoArchive = () => {
    if (!undo) return;
    organize.unarchiveChat(undo.thread.id);
    if (undoTimer.current) clearTimeout(undoTimer.current);
    setUndo(null);
    show('Restored to inbox');
  };

  const mute = (thread: DmThread, duration: MuteDuration) => {
    organize.muteChat(thread.id, duration);
    const option = MUTE_OPTIONS.find((item) => item.key === duration);
    show(option?.toast ?? 'Muted');
  };

  const menuName = menuThread ? summarizeThread({ messages }, menuThread).name : '';

  /* Tablet: the list stays on the left. */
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

  const renderPinned = () =>
    pinnedRows.length > 0 ? (
      <View style={[styles.pinnedBlock, { backgroundColor: theme.surface }]}>
        <View style={styles.sectionHead}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>
            Pinned <Text style={{ color: theme.textMuted }}>{pinnedCount}/{MAX_PINNED}</Text>
          </Text>
          <Pressable onPress={() => go('/direct/pinned')} accessibilityRole="button" accessibilityLabel="Edit pinned chats">
            <Text style={[styles.sectionLink, { color: theme.accent }]}>Edit</Text>
          </Pressable>
        </View>
        {pinnedRows.map((summary) => (
          <ThreadRow
            key={summary.thread.id}
            summary={summary}
            onPress={() => go(`/direct/t/${summary.thread.id}`)}
            onLongPress={() => setMenuThread(summary.thread)}
            onMute={() => setMuteThread(summary.thread)}
            onArchive={() => archive(summary.thread)}
            onDelete={() => {
              deleteThread(summary.thread.id);
              show('Chat deleted');
            }}
            onMarkUnread={() => {
              markUnread(summary.thread.id);
              show('Marked as unread');
            }}
          />
        ))}
      </View>
    ) : null;

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { paddingHorizontal: 4 }]}>
        <Pressable onPress={() => goBack('/profile')} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Pressable onPress={() => go(`/profile/${me}`)} style={styles.account} accessibilityRole="button" accessibilityLabel={`${me} profile`}>
          <Text style={[styles.accountName, { color: theme.text }]} numberOfLines={1}>
            {me}
          </Text>
          <Ionicons name="chevron-down" size={16} color={theme.text} />
        </Pressable>
        <Pressable onPress={() => go('/direct/settings')} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Message settings">
          <Ionicons name="options-outline" size={24} color={theme.text} />
        </Pressable>
        <Pressable onPress={() => go('/direct/new')} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="New message">
          <Ionicons name="create-outline" size={26} color={theme.text} />
        </Pressable>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: safeBottom + 32 }}>
        <SearchPill placeholder="Ask Esogram AI or search" onPress={() => go('/direct/search')} />
        <ActiveCallBar />

        {/* The built-in assistant has its own thread, always at the top. */}
        <Pressable
          onPress={() => go('/direct/ai')}
          style={[styles.aiRow, { borderBottomColor: theme.border }]}
          accessibilityRole="button"
          accessibilityLabel="Open Esogram AI chat">
          <View style={[styles.aiAvatar, { backgroundColor: theme.ai }]}>
            <Ionicons name="sparkles" size={18} color={theme.onAccent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.aiName, { color: theme.text }]} numberOfLines={1}>
              Esogram AI
            </Text>
            <Text style={[styles.aiPreview, { color: theme.textMuted }]} numberOfLines={1}>
              Ask anything
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={theme.textMuted} />
        </Pressable>

        <View style={styles.sectionHead}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>Messages</Text>
          {requests.length > 0 && tab !== 'requests' ? (
            <Pressable
              onPress={() => setTab('requests')}
              accessibilityRole="button"
              accessibilityLabel={`Requests, ${requests.length}`}>
              <Text style={[styles.sectionLink, { color: theme.accent }]}>
                Requests ({requests.length})
              </Text>
            </Pressable>
          ) : null}
        </View>

        <View style={styles.tabs}>
          {(
            [
              { key: 'primary', label: 'Primary', badge: 0 },
              { key: 'general', label: 'General', badge: 0 },
              { key: 'requests', label: requests.length > 0 ? `Requests (${requests.length})` : 'Requests', badge: requests.length },
            ] as const
          ).map((item) => {
            const active = tab === item.key;
            return (
              <Pressable
                key={item.key}
                onPress={() => setTab(item.key)}
                style={[
                  styles.tab,
                  {
                    backgroundColor: active ? theme.text : theme.surfaceAlt,
                  },
                ]}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                accessibilityLabel={item.label}>
                <Text
                  style={[
                    styles.tabLabel,
                    { color: active ? theme.background : theme.text, fontWeight: active ? '700' : '600' },
                  ]}
                  numberOfLines={1}>
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {tab === 'requests' ? (
          requests.length === 0 ? (
            <EmptyDm title="No requests" text="Messages from people you do not follow land here first." />
          ) : (
            <View style={{ paddingTop: 6 }}>
              {requests.map((thread) => (
                <ThreadRow
                  key={thread.id}
                  summary={summarizeThread({ messages }, thread)}
                  onPress={() => go(`/direct/requests/${thread.id}`)}
                />
              ))}
              <Pressable
                onPress={() => go('/direct/requests')}
                style={[styles.sectionHead, { paddingHorizontal: 16, gap: 6 }]}
                accessibilityRole="button"
                accessibilityLabel="Open message requests">
                <Text style={[styles.sectionLink, { color: theme.accent }]}>See all requests</Text>
                <Ionicons name="chevron-forward" size={14} color={theme.accent} />
              </Pressable>
            </View>
          )
        ) : (
          <>
            {tab === 'primary' && settings.showPinned ? renderPinned() : null}

            {visibleRows.length === 0 && pinnedRows.length === 0 ? (
              <EmptyDm
                title={tab === 'general' ? 'Nothing in General' : 'No messages yet'}
                text={
                  tab === 'general'
                    ? 'Muted chats gather here, still in your inbox.'
                    : 'Send a message to a friend. Your conversations stay here.'
                }
                actionLabel="New message"
                onAction={() => go('/direct/new')}
              />
            ) : (
              visibleRows.map((summary) => (
                <ThreadRow
                  key={summary.thread.id}
                  summary={summary}
                  onPress={() => go(`/direct/t/${summary.thread.id}`)}
                  onLongPress={() => setMenuThread(summary.thread)}
                  onMute={() => setMuteThread(summary.thread)}
                  onArchive={() => archive(summary.thread)}
                  onDelete={() => {
                    deleteThread(summary.thread.id);
                    show('Chat deleted');
                  }}
                  onMarkUnread={() => {
                    markUnread(summary.thread.id);
                    show('Marked as unread');
                  }}
                />
              ))
            )}

            {tab === 'primary' && settings.showArchived && archived.length > 0 ? (
              <Pressable
                onPress={() => go('/direct/archived')}
                style={[styles.archivedRow, { borderTopColor: theme.border }]}
                accessibilityRole="button"
                accessibilityLabel={`Archived chats, ${archived.length}`}>
                <Ionicons name="archive-outline" size={18} color={theme.textMuted} />
                <Text style={[styles.archivedText, { color: theme.textMuted }]}>
                  Archived chats ({archived.length})
                </Text>
                <Ionicons name="chevron-forward" size={16} color={theme.textMuted} />
              </Pressable>
            ) : null}
          </>
        )}
      </ScrollView>

      {/* Long-press: organise this chat */}
      <Sheet visible={Boolean(menuThread)} onClose={() => setMenuThread(null)} title={menuName}>
        {menuThread ? (
          <>
            <ListRow
              title={menuThread.pinned ? 'Unpin' : 'Pin'}
              subtitle={
                menuThread.pinned
                  ? 'Remove it from the top of the inbox'
                  : `Keep it at the top (${pinnedCount}/${MAX_PINNED})`
              }
              icon={menuThread.pinned ? 'pin-outline' : 'pin'}
              onPress={() => {
                const target = menuThread;
                setMenuThread(null);
                void pin(target);
              }}
            />
            <ListRow
              title={menuThread.muted ? 'Unmute' : 'Mute'}
              subtitle={
                menuThread.muted
                  ? 'Turn notifications back on'
                  : 'No push, no sound, grey count'
              }
              icon={menuThread.muted ? 'notifications-outline' : 'notifications-off-outline'}
              onPress={() => {
                const target = menuThread;
                setMenuThread(null);
                if (target.muted) {
                  organize.unmuteChat(target.id);
                  toast('Unmuted');
                } else {
                  setMuteThread(target);
                }
              }}
            />
            <ListRow
              title="Archive"
              subtitle="Hide it in Archived. New messages keep it there."
              icon="archive-outline"
              onPress={() => {
                const target = menuThread;
                setMenuThread(null);
                archive(target);
              }}
            />
            <ListRow
              title="Mark as unread"
              icon="ellipse-outline"
              onPress={() => {
                const target = menuThread;
                setMenuThread(null);
                markUnread(target.id);
                show('Marked as unread');
              }}
            />
            {menuThread.kind === 'direct' ? (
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
                const target = menuThread;
                setMenuThread(null);
                if (target) {
                  deleteThread(target.id);
                  show('Chat deleted');
                }
              }}
            />
          </>
        ) : null}
      </Sheet>

      {/* Mute lengths */}
      <Sheet visible={Boolean(muteThread)} onClose={() => setMuteThread(null)} title="Mute notifications">
        {MUTE_OPTIONS.map((option) => (
          <ListRow
            key={option.key}
            title={option.label}
            icon="notifications-off-outline"
            onPress={() => {
              const target = muteThread;
              setMuteThread(null);
              if (target) mute(target, option.key);
            }}
          />
        ))}
      </Sheet>

      {/* Undo archive, for three seconds */}
      {undo ? (
        <Animated.View
          style={[
            styles.undoBar,
            { backgroundColor: theme.elevated, borderColor: theme.border, bottom: safeBottom + 16 },
          ]}>
          <Text style={[styles.undoText, { color: theme.text }]} numberOfLines={1}>
            Archived “{undo.name}”
          </Text>
          <Pressable onPress={undoArchive} accessibilityRole="button" accessibilityLabel="Undo archive">
            <Text style={[styles.undoAction, { color: theme.accent }]}>Undo</Text>
          </Pressable>
        </Animated.View>
      ) : null}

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
  tabs: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 8 },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 36, paddingHorizontal: 12, borderRadius: 10 },
  tabLabel: { fontSize: 13 },
  tabLine: { height: 2, width: '100%', borderRadius: 1 },
  pinnedBlock: { paddingTop: 6, paddingBottom: 2 },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 4,
  },
  sectionTitle: { fontSize: 14, fontWeight: '700' },
  sectionLink: { fontSize: 13, fontWeight: '600' },
  archivedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 18,
    paddingVertical: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: 8,
  },
  archivedText: { fontSize: 13, fontWeight: '600', flex: 1 },
  undoBar: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  undoText: { flex: 1, fontSize: 13, fontWeight: '600' },
  undoAction: { fontSize: 13, fontWeight: '700' },
  aiRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
    minHeight: 56,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  aiAvatar: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  aiName: { fontSize: 15, fontWeight: '600' },
  aiPreview: { fontSize: 13, marginTop: 2 },
});
