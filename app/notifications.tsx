/**
 * Notifications — /notifications
 *
 * Deep links:
 *   esogram://notifications
 *   https://esogram.app/notifications
 *   esogram://notifications?tab=likes   (the chip writes this query)
 *
 * No cards: the list is a timeline of rows, grouped by day and not by type.
 * Six chips filter it without leaving the page. A tap marks the row read, then
 * opens the post, reel, story, chat or profile the row is about; a long press
 * opens the same actions as a left swipe (Mute, Turn off, Copy link, Delete).
 */
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, SectionList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { NotificationRow } from '@/components/notifications/NotificationRow';
import {
  NotificationActionsSheet,
  NotificationSkeleton,
  NotificationTabs,
} from '@/components/notifications/NotificationBits';
import { useNotificationPalette } from '@/lib/notificationTheme';
import { useLayout } from '@/lib/layout';
import { type } from '@/lib/typography';
import {
  groupNotifications,
  NOTIFICATION_TABS,
  type AppNotification,
  type NotificationFilter,
} from '@/lib/notificationData';
import { generateNotificationLink, routeForNotification } from '@/utils/notificationDeepLink';
import { go, goBack } from '@/utils/navigation';
import { loadPendingTags } from '@/lib/tagApprovalApi';
import { PAGE_SIZE, selectVisibleNotifications, useNotificationStore } from '@/store/notificationStore';

const EMPTY_COPY: Record<NotificationFilter, string> = {
  all: 'Likes, comments, follows and mentions show here.',
  likes: 'No likes yet. Post a photo or a reel.',
  comments: 'No comments yet. They show here.',
  follows: 'No new followers yet.',
  mentions: 'No mentions yet. They show here.',
  dms: 'No message activity yet.',
};

export default function NotificationsScreen() {
  const palette = useNotificationPalette();
  const { contentMax } = useLayout();
  const router = useRouter();
  const { tab } = useLocalSearchParams<{ tab?: string }>();

  const hydrate = useNotificationStore((state) => state.hydrate);
  const status = useNotificationStore((state) => state.status);
  const filter = useNotificationStore((state) => state.filter);
  const setFilter = useNotificationStore((state) => state.setFilter);
  const followRequests = useNotificationStore((state) => state.followRequests);
  const page = useNotificationStore((state) => state.page);
  const hasMore = useNotificationStore((state) => state.hasMore);
  const loadingMore = useNotificationStore((state) => state.loadingMore);
  const refreshing = useNotificationStore((state) => state.refreshing);
  const refresh = useNotificationStore((state) => state.refresh);
  const loadMore = useNotificationStore((state) => state.loadMore);
  const markAsRead = useNotificationStore((state) => state.markAsRead);
  const markAllRead = useNotificationStore((state) => state.markAllRead);

  // Opening Activity clears the red badge, here and on the Home tab. The store
  // also sends PATCH /notifications/read-all; the local read state holds if the
  // route is missing.
  useFocusEffect(
    useCallback(() => {
      if (status === 'ready') markAllRead();
    }, [status, markAllRead])
  );

  const remove = useNotificationStore((state) => state.remove);
  const muteUser = useNotificationStore((state) => state.muteUser);
  const disableKind = useNotificationStore((state) => state.disableKind);
  const followBack = useNotificationStore((state) => state.followBack);
  const acceptRequest = useNotificationStore((state) => state.acceptRequest);
  const rejectRequest = useNotificationStore((state) => state.rejectRequest);
  const flash = useNotificationStore((state) => state.flash);

  const notifications = useNotificationStore((state) => state.notifications);
  const mutedUsers = useNotificationStore((state) => state.mutedUsers);
  const disabledKinds = useNotificationStore((state) => state.disabledKinds);
  const [sheetFor, setSheetFor] = useState<AppNotification | null>(null);
  const [pendingTags, setPendingTags] = useState<number | null>(null);
  useFocusEffect(useCallback(() => {
    let active = true;
    void loadPendingTags().then((rows) => { if (active) setPendingTags(rows.length); }).catch(() => { if (active) setPendingTags(null); });
    return () => { active = false; };
  }, []));

  const visible = useMemo(
    () => selectVisibleNotifications({ notifications, filter, mutedUsers, disabledKinds }),
    [notifications, filter, mutedUsers, disabledKinds]
  );

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  // A deep link such as ?tab=likes opens the matching chip.
  useEffect(() => {
    if (!tab) return;
    const match = NOTIFICATION_TABS.find((item) => item.id === tab);
    if (match && match.id !== filter) setFilter(match.id);
  }, [tab, filter, setFilter]);

  const rows = visible.slice(0, page * PAGE_SIZE);
  const sections = useMemo(() => groupNotifications(rows), [rows]);
  const unread = useMemo(
    () => visible.filter((row) => !row.read).length,
    [visible]
  );

  const chooseFilter = (next: NotificationFilter) => {
    Haptics.selectionAsync().catch(() => {});
    setFilter(next);
    // The chip and the address agree, so the page can be shared as it looks.
    (router.setParams as unknown as (params: Record<string, string>) => void)({ tab: next });
  };

  const openRow = (notification: AppNotification) => {
    markAsRead(notification.id);
    if (notification.kind === 'follow_request') {
      go('/notifications/follow-requests');
      return;
    }
    go(routeForNotification(notification));
  };

  const copyLink = async (notification: AppNotification) => {
    await Clipboard.setStringAsync(generateNotificationLink(notification.id));
    flash('Link copied');
  };

  const confirmFromRow = (notification: AppNotification) => {
    const request = followRequests.find((item) => item.username === notification.actor);
    if (request) acceptRequest(request.id);
    else followBack(notification.actor ?? '');
  };

  const rejectFromRow = (notification: AppNotification) => {
    const request = followRequests.find((item) => item.username === notification.actor);
    if (request) rejectRequest(request.id);
    else remove(notification.id);
  };

  const header = (
    <View>
      <View style={[styles.header, { borderBottomColor: palette.border }]}>
        {router.canGoBack() ? (
          <Pressable
            onPress={() => goBack('/home')}
            style={styles.iconButton}
            accessibilityRole="button"
            accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={26} color={palette.text} />
          </Pressable>
        ) : (
          <View style={styles.iconButton} />
        )}
        <Text style={[styles.title, { color: palette.text }]} accessibilityRole="header">
          Notifications
        </Text>
        <View style={styles.headerActions}>
          <Pressable
            onPress={() => go('/notifications/follow-requests')}
            style={styles.iconButton}
            accessibilityRole="button"
            accessibilityLabel={`Follow requests, ${followRequests.length} waiting`}>
            <Ionicons name="person-add-outline" size={24} color={palette.text} />
            {followRequests.length > 0 ? (
              <View style={[styles.headerBadge, { backgroundColor: palette.blue }]}>
                <Text style={styles.headerBadgeText}>
                  {followRequests.length > 9 ? '9+' : followRequests.length}
                </Text>
              </View>
            ) : null}
          </Pressable>
          <Pressable
            onPress={() => go('/settings/notifications')}
            style={styles.iconButton}
            accessibilityRole="button"
            accessibilityLabel="Notification settings">
            <Ionicons name="settings-outline" size={23} color={palette.text} />
          </Pressable>
        </View>
      </View>

      <Pressable accessibilityRole="button" accessibilityLabel={`Tag Approval${pendingTags !== null ? `, ${pendingTags} pending` : ''}`}
        onPress={() => go('/tag-approval')} style={{ minHeight: 48, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Text style={{ color: palette.text, fontWeight: '700' }}>Tag Approval</Text>
        {pendingTags ? <View style={{ backgroundColor: palette.danger, borderRadius: 12, minWidth: 24, height: 24, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: palette.onBlue, fontWeight: '700' }}>{pendingTags}</Text></View> : null}
      </Pressable>
      <NotificationTabs active={filter} onSelect={chooseFilter} />

      <View style={styles.markRow}>
        <Text style={[styles.markCount, { color: palette.secondary }]}>
          {unread > 0 ? `${unread} new` : 'All caught up'}
        </Text>
        {unread > 0 ? (
          <Pressable
            onPress={() => markAllRead()}
            accessibilityRole="button"
            accessibilityLabel="Mark all as read"
            hitSlop={8}>
            <Text style={[styles.markButton, { color: palette.blue }]}>Mark all as read</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );

  const empty = (
    <View style={styles.empty}>
      <View style={[styles.emptyIcon, { borderColor: palette.border }]}>
        <Ionicons name="heart-outline" size={34} color={palette.secondary} />
      </View>
      <Text style={[styles.emptyTitle, type.h3, { color: palette.text }]}>No notifications yet</Text>
      <Text style={[styles.emptyText, type.body, { color: palette.secondary }]}>
        {EMPTY_COPY[filter]}
      </Text>
      <Pressable
        onPress={() => go('/explore/people')}
        style={[styles.emptyButton, { backgroundColor: palette.blue }]}
        accessibilityRole="button"
        accessibilityLabel="Find people">
        <Text style={styles.emptyButtonText}>Find people</Text>
      </Pressable>
    </View>
  );

  if (status !== 'ready') {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: palette.background }]} edges={['top']}>
        <View style={styles.headerSkeleton}>
          <View style={[styles.skeletonTitle, { backgroundColor: palette.skeleton }]} />
        </View>
        <NotificationSkeleton />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: palette.background }]} edges={['top']}>
      {header}
      <SectionList
        sections={sections}
        keyExtractor={(item) => item.id}
        stickySectionHeadersEnabled
        showsVerticalScrollIndicator={false}
        refreshing={refreshing}
        onRefresh={refresh}
        onEndReached={() => {
          if (hasMore) loadMore();
        }}
        onEndReachedThreshold={0.6}
        ListFooterComponent={
          loadingMore ? (
            <View style={styles.footer}>
              <Text style={[styles.footerText, { color: palette.secondary }]}>Loading…</Text>
            </View>
          ) : null
        }
        contentContainerStyle={{ width: '100%', maxWidth: contentMax, alignSelf: 'center', paddingBottom: 40 }}
        renderSectionHeader={({ section }) => (
          <View style={[styles.sectionHeader, { backgroundColor: palette.background }]}>
            <Text style={[styles.sectionTitle, type.bodyStrong, { color: palette.text }]}>{section.title}</Text>
          </View>
        )}
        renderItem={({ item }) => (
          <NotificationRow
            notification={item}
            onPress={() => openRow(item)}
            onLongPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              setSheetFor(item);
            }}
            onFollow={() => followBack(item.suggestedUser ?? item.actor ?? '')}
            onConfirm={() => confirmFromRow(item)}
            onReject={() => rejectFromRow(item)}
            onWatch={() => item.actor && go(`/live/${item.actor}`)}
            onWish={() => item.actor && go(`/direct/${item.actor}`)}
            onMute={() => {
              if (!item.actor) return;
              muteUser(item.actor);
              flash(`Muted notifications from @${item.actor}`);
            }}
            onDelete={() => {
              remove(item.id);
              flash('Notification deleted');
            }}
          />
        )}
        ListEmptyComponent={empty}
      />

      <NotificationActionsSheet
        notification={sheetFor}
        visible={sheetFor !== null}
        onClose={() => setSheetFor(null)}
        onMute={() => {
          if (sheetFor?.actor) {
            muteUser(sheetFor.actor);
            flash(`Muted notifications from @${sheetFor.actor}`);
          }
          setSheetFor(null);
        }}
        onTurnOff={() => {
          if (sheetFor) disableKind(sheetFor.kind);
          setSheetFor(null);
          flash('Turned off this notification type');
        }}
        onDelete={() => {
          if (sheetFor) remove(sheetFor.id);
          setSheetFor(null);
          flash('Notification deleted');
        }}
        onOpen={() => {
          if (sheetFor) openRow(sheetFor);
          setSheetFor(null);
        }}
        onCopyLink={() => {
          if (sheetFor) void copyLink(sheetFor);
          setSheetFor(null);
        }}
      />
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
  iconButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 2,
  },
  title: { flex: 1, fontSize: 20, fontWeight: '700', marginLeft: 4 },
  headerActions: { flexDirection: 'row', alignItems: 'center' },
  headerBadge: {
    position: 'absolute',
    top: 6,
    right: 4,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '700' },
  markRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  markCount: { fontSize: 13 },
  markButton: { fontSize: 13, fontWeight: '700' },
  sectionHeader: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 6 },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
  footer: { paddingVertical: 16, alignItems: 'center' },
  footerText: { fontSize: 13 },
  empty: { alignItems: 'center', paddingHorizontal: 32, paddingTop: 56, gap: 10 },
  emptyIcon: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: { fontSize: 17, fontWeight: '700' },
  emptyText: { fontSize: 14, textAlign: 'center', lineHeight: 19 },
  emptyButton: {
    marginTop: 6,
    minHeight: 40,
    borderRadius: 8,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  headerSkeleton: { paddingHorizontal: 16, paddingVertical: 16 },
  skeletonTitle: { width: 180, height: 20, borderRadius: 6 },
});
