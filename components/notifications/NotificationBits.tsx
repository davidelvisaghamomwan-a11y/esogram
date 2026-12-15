/**
 * Small Activity pieces: the skeleton wall, the filter tabs and the long-press
 * sheet. The tabs are text with an underline, not pills, because a filter on a
 * timeline should read as a quiet switch, not another button.
 */
import { useEffect, useRef } from 'react';
import {
  Animated,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { ListRow, Sheet } from '@/components/profile/ui';
import { useNotificationPalette } from '@/lib/notificationTheme';
import { type as typeStyles } from '@/lib/typography';
import {
  NOTIFICATION_TABS,
  filterForKind,
  type AppNotification,
  type NotificationFilter,
} from '@/lib/notificationData';

export function NotificationTabs({
  active,
  onSelect,
}: {
  active: NotificationFilter;
  onSelect: (filter: NotificationFilter) => void;
}) {
  const palette = useNotificationPalette();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={[styles.tabScroll, { borderBottomColor: palette.border }]}>
      <View style={styles.tabs}>
        {NOTIFICATION_TABS.map((tab) => {
          const selected = tab.id === active;
          return (
            <Pressable
              key={tab.id}
              onPress={() => onSelect(tab.id)}
              style={styles.tab}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              accessibilityLabel={tab.label}>
              <Text
                style={[
                  styles.tabText,
                  { color: selected ? palette.text : palette.secondary },
                  selected ? styles.tabTextActive : null,
                ]}>
                {tab.label}
              </Text>
              <View
                style={[styles.tabLine, { backgroundColor: selected ? palette.text : 'transparent' }]}
              />
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}

/** Eight grey rows that pulse while the first page loads. */
export function NotificationSkeleton({ rows = 8 }: { rows?: number }) {
  const palette = useNotificationPalette();
  const pulse = useRef(new Animated.Value(0.55)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.55, duration: 700, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  return (
    <Animated.View style={{ opacity: pulse }} accessibilityLabel="Loading notifications">
      {Array.from({ length: rows }).map((_, index) => (
        <View key={index} style={styles.skeletonRow}>
          <View style={[styles.skeletonAvatar, { backgroundColor: palette.skeleton }]} />
          <View style={styles.skeletonText}>
            <View style={[styles.skeletonLine, { width: '78%', backgroundColor: palette.skeleton }]} />
            <View
              style={[
                styles.skeletonLine,
                { width: '38%', marginTop: 7, backgroundColor: palette.skeleton },
              ]}
            />
          </View>
          <View style={[styles.skeletonThumb, { backgroundColor: palette.skeleton }]} />
        </View>
      ))}
    </Animated.View>
  );
}

export function NotificationActionsSheet({
  notification,
  visible,
  onClose,
  onMute,
  onTurnOff,
  onDelete,
  onOpen,
  onCopyLink,
}: {
  notification: AppNotification | null;
  visible: boolean;
  onClose: () => void;
  onMute: () => void;
  onTurnOff: () => void;
  onDelete: () => void;
  onOpen: () => void;
  onCopyLink: () => void;
}) {
  if (!notification) return null;
  const openLabel = notification.postId
    ? 'Go to post'
    : notification.reelId
      ? 'Go to reel'
      : notification.threadId
        ? 'Go to conversation'
        : notification.actor
          ? 'Go to profile'
          : 'Open';
  return (
    <Sheet visible={visible} onClose={onClose} title="Notification">
      {notification.actor ? (
        <ListRow
          icon="notifications-off-outline"
          title={`Mute notifications from @${notification.actor}`}
          onPress={onMute}
        />
      ) : null}
      <ListRow
        icon="options-outline"
        title={`Turn off ${turnOffLabel(notification, 'this type')}`}
        onPress={onTurnOff}
      />
      <ListRow
        icon="open-outline"
        title={openLabel}
        onPress={() => {
          onClose();
          onOpen();
        }}
      />
      <ListRow
        icon="link-outline"
        title="Copy link"
        onPress={() => {
          onClose();
          onCopyLink();
        }}
      />
      <ListRow icon="trash-outline" title="Delete notification" onPress={onDelete} destructive />
    </Sheet>
  );
}

function turnOffLabel(notification: AppNotification, fallback: string): string {
  const filter = filterForKind(notification.kind);
  switch (filter) {
    case 'likes':
      return 'likes';
    case 'comments':
      return 'comments';
    case 'follows':
      return 'follows';
    case 'mentions':
      return 'mentions';
    case 'dms':
      return 'messages';
    default:
      return fallback;
  }
}

const styles = StyleSheet.create({
  tabScroll: { flexGrow: 0, borderBottomWidth: StyleSheet.hairlineWidth },
  tabs: { flexDirection: 'row' },
  tab: { paddingHorizontal: 18, paddingTop: 10, alignItems: 'center' },
  tabText: { ...typeStyles.label, fontWeight: '500', paddingBottom: 8 },
  tabTextActive: { ...typeStyles.bodyStrong, fontWeight: '700' },
  tabLine: { height: 1.5, width: '100%' },

  skeletonRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 12 },
  skeletonAvatar: { width: 44, height: 44, borderRadius: 22 },
  skeletonText: { flex: 1 },
  skeletonLine: { height: 10, borderRadius: 5 },
  skeletonThumb: { width: 44, height: 44 },
});
