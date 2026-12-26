/**
 * Message requests, Spam and Hidden — one screen, three tabs.
 *
 * Routes that render this screen:
 *   /direct/requests          app/direct/requests.tsx          (tab=all)
 *   /direct/requests/spam     app/direct/requests/spam.tsx     (tab=spam)
 *   /direct/requests/hidden   app/direct/requests/hidden.tsx   (tab=hidden)
 *
 * Why it looks like this:
 * - Requests are not in the inbox. They sit behind a count badge, because a
 *   stranger should never take the place of a friend.
 * - A row shows a short preview, not the whole message. Unsafe text stays short
 *   until you accept.
 * - Accept is blue, Decline grey, Block red: trust, ignore, cut off.
 * - Hidden requests are a collapsed row at the bottom, so they do not clutter
 *   the list but are never lost.
 * - Every action animates and reports through a toast, so the row disappearing
 *   is never a mystery.
 */
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  FlatList,
  LayoutAnimation,
  Platform,
  RefreshControl,
  StyleSheet,
  Text,
  UIManager,
  View,
} from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { submitPlatformReport } from '@/lib/api';
import { useLayout } from '@/lib/layout';
import { useRequestActions, useRequestLists, type RequestView } from '@/store/requestStore';
import { RequestRow } from '@/components/dm/RequestRow';
import { EmptyDm } from '@/components/dm/ui';
import { ListRow, Notice, Sheet, useNotice } from '@/components/profile/ui';
import { go, goBack } from '@/utils/navigation';
import type { RequestTab } from '@/data/mockRequests';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

const TABS: { key: RequestTab; label: string; path: string }[] = [
  { key: 'all', label: 'All Requests', path: '/direct/requests' },
  { key: 'spam', label: 'Spam', path: '/direct/requests/spam' },
  { key: 'hidden', label: 'Hidden', path: '/direct/requests/hidden' },
];

export function RequestsScreen({ initialTab = 'all' }: { initialTab?: RequestTab }) {
  const theme = useTheme();
  const { safeBottom } = useLayout();
  const router = useRouter();
  const { requests, spamRequests, hiddenRequests } = useRequestLists();
  const actions = useRequestActions();
  const { notice, show } = useNotice();

  const [tab, setTab] = useState<RequestTab>(initialTab);
  const [menuFor, setMenuFor] = useState<RequestView | null>(null);
  const [hiddenOpen, setHiddenOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const fade = useRef(new Animated.Value(1)).current;

  const lists: Record<RequestTab, RequestView[]> = {
    all: requests,
    spam: spamRequests,
    hidden: hiddenRequests,
  };
  const rows = lists[tab];
  const count = tab === 'all' ? requests.length : rows.length;

  // The URL follows the tab, so a copied link opens the same view.
  const selectTab = (next: RequestTab) => {
    if (next === tab) return;
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setTab(next);
    fade.setValue(0);
    Animated.timing(fade, { toValue: 1, duration: 220, useNativeDriver: true }).start();
    const path = TABS.find((item) => item.key === next)?.path ?? '/direct/requests';
    try {
      router.setParams({ tab: next });
    } catch {
      // setParams is not available on every platform build; the path is the
      // durable copy of the state.
    }
    if (initialTab !== next) go(path);
  };

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const refresh = () => {
    setRefreshing(true);
    setTimeout(() => setRefreshing(false), 500);
  };

  const accept = (request: RequestView) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    actions.acceptRequest(request.thread.id);
    show('Moved to Primary');
  };

  const decline = (request: RequestView) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    actions.declineRequest(request.thread.id);
    show('Declined');
  };

  const block = (request: RequestView) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    actions.blockRequest(request.thread.id, request.username);
    show('Blocked');
  };

  const spam = (request: RequestView) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    actions.markSpam(request.thread.id, request.spamReason === 'none' ? 'bulk' : request.spamReason);
    show('Moved to spam');
  };

  const title = tab === 'spam' ? 'Spam' : tab === 'hidden' ? 'Hidden Requests' : 'Message Requests';

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      {/* Header: back, title, count, settings */}
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable
          onPress={() => goBack('/direct/inbox')}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <View style={styles.titleWrap}>
          <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
            {title}
          </Text>
          {count > 0 ? <Text style={[styles.count, { color: theme.textMuted }]}>{count}</Text> : null}
        </View>
        <Pressable
          onPress={() => go('/settings/message-requests')}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Request settings">
          <Ionicons name="options-outline" size={23} color={theme.text} />
        </Pressable>
      </View>

      {/* Tabs: All Requests | Spam | Hidden */}
      <View style={[styles.tabs, { borderBottomColor: theme.border }]}>
        {TABS.map((item) => {
          const active = tab === item.key;
          const badge =
            item.key === 'spam' ? spamRequests.length : item.key === 'hidden' ? hiddenRequests.length : 0;
          return (
            <Pressable
              key={item.key}
              onPress={() => selectTab(item.key)}
              style={styles.tab}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              accessibilityLabel={item.label}>
              <Text
                style={[
                  styles.tabLabel,
                  { color: active ? theme.text : theme.textMuted, fontWeight: active ? '700' : '500' },
                ]}
                numberOfLines={1}>
                {item.label}
                {badge > 0 ? ` (${badge})` : ''}
              </Text>
              <View style={[styles.tabLine, { backgroundColor: active ? theme.text : 'transparent' }]} />
            </Pressable>
          );
        })}
      </View>

      <Animated.View style={{ flex: 1, opacity: fade }}>
        <FlatList
          data={rows}
          keyExtractor={(item) => item.thread.id}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={theme.text} />}
          contentContainerStyle={{ paddingBottom: safeBottom + 30 }}
          ListHeaderComponent={
            <View>
              <View style={[styles.infoCard, { backgroundColor: theme.surface }]}>
                <Ionicons
                  name={tab === 'spam' ? 'shield-outline' : tab === 'hidden' ? 'eye-off-outline' : 'mail-unread-outline'}
                  size={18}
                  color={theme.textMuted}
                />
                <Text style={[styles.infoText, { color: theme.textMuted }]}>
                  {tab === 'spam'
                    ? 'Instagram filtered these as spam. They will not notify you. You can review or delete them.'
                    : tab === 'hidden'
                      ? 'These are requests you hid. They do not appear in Requests. You can unhide or delete them.'
                      : 'Requests from people you do not follow appear here. You can Accept to chat, Decline to ignore, or Block to cut off. They will not know you declined unless you block.'}
                </Text>
              </View>
            </View>
          }
          ListEmptyComponent={
            <EmptyDm
              icon={tab === 'spam' ? 'shield-checkmark-outline' : 'mail-open-outline'}
              title={tab === 'spam' ? 'No spam requests' : tab === 'hidden' ? 'No hidden requests' : 'No message requests'}
              text={
                tab === 'spam'
                  ? 'Messages the filter catches land here, out of your inbox.'
                  : tab === 'hidden'
                    ? 'Requests you hide move here. You can unhide them at any time.'
                    : 'When someone you do not follow messages you, it will appear here.'
              }
              actionLabel="Back to inbox"
              onAction={() => go('/direct/inbox')}
            />
          }
          renderItem={({ item }) => (
            <RequestRow
              request={item}
              tab={tab}
              onPress={() => go(`/direct/requests/${item.thread.id}`)}
              onLongPress={() => setMenuFor(item)}
              onAccept={() => accept(item)}
              onDecline={() => decline(item)}
              onBlock={() => block(item)}
              onSpam={() => spam(item)}
              onUnspam={() => {
                LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                actions.unspam(item.thread.id);
                show('Moved to Requests');
              }}
              onUnhide={() => {
                LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                actions.unhide(item.thread.id);
                show('Moved to Requests');
              }}
              onDelete={() => decline(item)}
            />
          )}
          ListFooterComponent={
            // The collapsed Hidden row lives under the main list only.
            tab === 'all' && hiddenRequests.length > 0 ? (
              <View style={{ marginTop: 12 }}>
                <Pressable
                  onPress={() => {
                    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                    setHiddenOpen((value) => !value);
                  }}
                  style={[styles.hiddenHead, { backgroundColor: theme.surface, borderColor: theme.border }]}
                  accessibilityRole="button"
                  accessibilityLabel={`Hidden requests, ${hiddenRequests.length}`}>
                  <View style={[styles.hiddenIcon, { backgroundColor: theme.border }]}>
                    <Ionicons name="eye-off-outline" size={16} color={theme.text} />
                  </View>
                  <Text style={[styles.hiddenTitle, { color: theme.text }]}>
                    Hidden Requests ({hiddenRequests.length})
                  </Text>
                  <Ionicons
                    name={hiddenOpen ? 'chevron-up' : 'chevron-down'}
                    size={18}
                    color={theme.textMuted}
                  />
                </Pressable>
                {hiddenOpen ? (
                  <View style={[styles.hiddenBody, { borderColor: theme.border }]}>
                    {hiddenRequests.map((request) => (
                      <RequestRow
                        key={request.thread.id}
                        request={request}
                        tab="hidden"
                        onPress={() => go(`/direct/requests/${request.thread.id}`)}
                        onLongPress={() => setMenuFor(request)}
                        onAccept={() => accept(request)}
                        onDecline={() => decline(request)}
                        onBlock={() => block(request)}
                        onSpam={() => spam(request)}
                        onUnhide={() => {
                          actions.unhide(request.thread.id);
                          show('Moved to Requests');
                        }}
                        onDelete={() => decline(request)}
                      />
                    ))}
                    <Pressable
                      onPress={() => go('/direct/requests/hidden')}
                      style={styles.seeAll}
                      accessibilityRole="button">
                      <Text style={{ color: theme.accent, fontWeight: '600', fontSize: 13 }}>
                        Open Hidden Requests
                      </Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>
            ) : null
          }
        />
      </Animated.View>

      {/* Long-press sheet */}
      <Sheet
        visible={Boolean(menuFor)}
        onClose={() => setMenuFor(null)}
        title={menuFor ? `Request from ${menuFor.username}` : ''}>
        {menuFor && tab !== 'hidden' && !menuFor.thread.spam ? (
          <>
            <ListRow
              title="Accept"
              subtitle="Move to Primary and start the chat"
              icon="checkmark-circle-outline"
              onPress={() => {
                accept(menuFor);
                setMenuFor(null);
              }}
            />
            <ListRow
              title="Decline"
              subtitle="Delete it. They are not told."
              icon="close-circle-outline"
              onPress={() => {
                decline(menuFor);
                setMenuFor(null);
              }}
            />
          </>
        ) : null}
        {menuFor ? (
          <>
            <ListRow
              title="Block"
              subtitle="They can no longer message or find you"
              destructive
              icon="ban-outline"
              onPress={() => {
                block(menuFor);
                setMenuFor(null);
              }}
            />
            {!menuFor.thread.spam && tab !== 'hidden' ? (
              <ListRow
                title="Mark as Spam"
                icon="shield-outline"
                onPress={() => {
                  spam(menuFor);
                  setMenuFor(null);
                }}
              />
            ) : null}
            {menuFor.thread.spam ? (
              <ListRow
                title="Not Spam"
                subtitle="Move it back to Requests"
                icon="arrow-undo-outline"
                onPress={() => {
                  actions.unspam(menuFor.thread.id);
                  show('Moved to Requests');
                  setMenuFor(null);
                }}
              />
            ) : null}
            {!menuFor.thread.hiddenRequest ? (
              <ListRow
                title="Hide"
                subtitle="Keep it, out of Requests"
                icon="eye-off-outline"
                onPress={() => {
                  actions.hide(menuFor.thread.id);
                  show('Hidden');
                  setMenuFor(null);
                }}
              />
            ) : (
              <ListRow
                title="Unhide"
                icon="eye-outline"
                onPress={() => {
                  actions.unhide(menuFor.thread.id);
                  show('Moved to Requests');
                  setMenuFor(null);
                }}
              />
            )}
            <ListRow
              title="Report"
              icon="flag-outline"
              destructive
              onPress={() => {
                const request = menuFor;
                setMenuFor(null);
                if (!request?.username) {
                  show('Could not send report');
                  return;
                }
                void submitPlatformReport({
                  content_type: 'user',
                  content_id: request.username,
                  reason: 'other',
                  details: `Reported a message request from @${request.username}.`,
                })
                  .then(() => show('Report sent. Thanks for telling us.'))
                  .catch((error) => show(error?.message || 'Could not send report'));
              }}
            />
          </>
        ) : null}
      </Sheet>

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
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  titleWrap: { flex: 1, flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  title: { fontSize: 16, fontWeight: '700' },
  count: { fontSize: 14, fontWeight: '600' },
  tabs: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  tab: { flex: 1, alignItems: 'center', paddingTop: 12, gap: 8 },
  tabLabel: { fontSize: 13 },
  tabLine: { height: 2, width: '100%', borderRadius: 1 },
  infoCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    margin: 16,
    padding: 14,
    borderRadius: 12,
  },
  infoText: { flex: 1, fontSize: 12, lineHeight: 18 },
  hiddenHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 16,
    padding: 12,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  hiddenIcon: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  hiddenTitle: { flex: 1, fontSize: 14, fontWeight: '700' },
  hiddenBody: { marginTop: 4, borderTopWidth: StyleSheet.hairlineWidth },
  seeAll: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
