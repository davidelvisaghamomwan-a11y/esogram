/**
 * One notification — /notifications/:notificationId
 *
 * Deep link: esogram://notifications/:id
 *            https://esogram.app/notifications/:id
 *
 * A row has one line; this page has the whole thing: who, what, when, the post
 * or reel it is about, and every next step (open, reply, delete).
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { useNotificationPalette } from '@/lib/notificationTheme';
import { toImageSource } from '@/lib/feed';
import {
  actorAvatar,
  filterForKind,
  notificationSentence,
  shortTimeAgo,
  type AppNotification,
} from '@/lib/notificationData';
import { routeForNotification } from '@/utils/notificationDeepLink';
import { useProfileStore } from '@/store/profileStore';
import { useNotificationStore } from '@/store/notificationStore';
import { go, goBack } from '@/utils/navigation';

export default function NotificationDetailScreen() {
  const { notificationId } = useLocalSearchParams<{ notificationId?: string }>();
  const palette = useNotificationPalette();
  const hydrate = useNotificationStore((state) => state.hydrate);
  const notifications = useNotificationStore((state) => state.notifications);
  const markAsRead = useNotificationStore((state) => state.markAsRead);
  const remove = useNotificationStore((state) => state.remove);
  const flash = useNotificationStore((state) => state.flash);
  const users = useProfileStore((state) => state.users);

  const notification = useMemo(
    () => notifications.find((row) => row.id === notificationId),
    [notifications, notificationId]
  );

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (notification && !notification.read) markAsRead(notification.id);
  }, [notification, markAsRead]);

  if (!notification) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: palette.background }]} edges={['top']}>
        <Header title="Notification" />
        <View style={styles.empty}>
          <Ionicons name="notifications-off-outline" size={42} color={palette.secondary} />
          <Text style={[styles.emptyTitle, { color: palette.text }]}>Notification not found</Text>
          <Text style={[styles.emptyText, { color: palette.secondary }]}>
            It may have been deleted, or the link is old.
          </Text>
          <Pressable
            onPress={() => go('/notifications')}
            style={[styles.primary, { backgroundColor: palette.blue }]}
            accessibilityRole="button"
            accessibilityLabel="Open notifications">
            <Text style={styles.primaryText}>Open notifications</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const actor = notification.actor ? users[notification.actor] : undefined;
  const primaryRoute = routeForNotification(notification);
  const primaryLabel = labelFor(notification);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: palette.background }]} edges={['top']}>
      <Header title="Notification" />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 40 }}>
        <View style={[styles.card, { borderBottomColor: palette.border }]}>
          {actor ? (
            <Pressable
              onPress={() => go(`/profile/${actor.username}`)}
              accessibilityRole="button"
              accessibilityLabel={`Open ${actor.username}`}>
              <Image
                source={toImageSource(actorAvatar(notification))}
                style={[styles.avatar, { backgroundColor: palette.skeleton }]}
              />
            </Pressable>
          ) : (
            <View style={[styles.avatar, styles.avatarFallback, { backgroundColor: palette.greyButton }]}>
              <Ionicons name="shield-checkmark-outline" size={28} color={palette.secondary} />
            </View>
          )}
          <Text style={[styles.sentence, { color: palette.text }]}>
            {notificationSentence(notification)}
          </Text>
          {notification.detail ? (
            <Text style={[styles.detail, { color: palette.secondary }]}>{notification.detail}</Text>
          ) : null}
          <Text style={[styles.time, { color: palette.secondary }]}>
            {fullTime(notification.at)} · {shortTimeAgo(notification.at)} ·{' '}
            {filterForKind(notification.kind)}
          </Text>
        </View>

        {notification.thumbnail ? (
          <Pressable
            onPress={() => go(primaryRoute)}
            style={[styles.preview, { borderColor: palette.border }]}
            accessibilityRole="button"
            accessibilityLabel="Open related content">
            <Image
              source={toImageSource(notification.thumbnail)}
              style={[styles.previewImage, { backgroundColor: palette.skeleton }]}
            />
            <View style={styles.previewText}>
              <Text style={[styles.previewTitle, { color: palette.text }]} numberOfLines={1}>
                {previewTitle(notification)}
              </Text>
              <Text style={[styles.previewSubtitle, { color: palette.secondary }]} numberOfLines={2}>
                {previewSubtitle(notification)}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={palette.secondary} />
          </Pressable>
        ) : null}

        <View style={styles.actions}>
          <Pressable
            onPress={() => go(primaryRoute)}
            style={[styles.primary, { backgroundColor: palette.blue }]}
            accessibilityRole="button"
            accessibilityLabel={primaryLabel}>
            <Text style={styles.primaryText}>{primaryLabel}</Text>
          </Pressable>

          {notification.actor ? (
            <Pressable
              onPress={() => go(`/direct/${notification.actor}`)}
              style={[styles.secondary, { borderColor: palette.border }]}
              accessibilityRole="button"
              accessibilityLabel={`Reply to ${notification.actor}`}>
              <Text style={[styles.secondaryText, { color: palette.text }]}>Reply</Text>
            </Pressable>
          ) : null}

          <Pressable
            onPress={() => {
              remove(notification.id);
              flash('Notification deleted');
              goBack('/notifications');
            }}
            style={[styles.secondary, { borderColor: palette.border }]}
            accessibilityRole="button"
            accessibilityLabel="Delete notification">
            <Text style={[styles.secondaryText, { color: palette.danger }]}>Delete</Text>
          </Pressable>
        </View>

        <Pressable
          onPress={() => go('/notifications')}
          style={styles.allLink}
          accessibilityRole="button"
          accessibilityLabel="See all notifications">
          <Text style={[styles.allLinkText, { color: palette.blue }]}>See all notifications</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

function Header({ title }: { title: string }) {
  const palette = useNotificationPalette();
  return (
    <View style={[styles.header, { borderBottomColor: palette.border }]}>
      <Pressable
        onPress={() => goBack('/notifications')}
        style={styles.iconButton}
        accessibilityRole="button"
        accessibilityLabel="Back">
        <Ionicons name="chevron-back" size={26} color={palette.text} />
      </Pressable>
      <Text style={[styles.headerTitle, { color: palette.text }]}>{title}</Text>
      <View style={styles.iconButton} />
    </View>
  );
}

function labelFor(notification: AppNotification): string {
  if (notification.postId) {
    return notification.kind === 'comment' || notification.kind === 'comment_reply' || notification.kind === 'comment_like'
      ? 'Go to comment'
      : 'Go to post';
  }
  if (notification.reelId) return 'Go to reel';
  if (notification.threadId) return 'Go to chat';
  if (notification.kind === 'system') return 'Open settings';
  if (notification.actor) return 'Go to profile';
  return 'Open';
}

function previewTitle(notification: AppNotification): string {
  if (notification.kind === 'comment' || notification.kind === 'comment_reply' || notification.kind === 'comment_like') return 'Your post and comments';
  if (notification.reelId) return 'Your reel';
  if (notification.actor) return `@${notification.actor}`;
  return 'Your post';
}

function previewSubtitle(notification: AppNotification): string {
  if (notification.kind === 'comment' || notification.kind === 'comment_reply' || notification.kind === 'comment_like') {
    return notification.detail ?? 'Open the highlighted comment';
  }
  return `Open ${notification.kind === 'like_reel' ? 'the reel' : 'the post'}`;
}

function fullTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 2,
  },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, fontSize: 17, fontWeight: '700', textAlign: 'center' },
  card: {
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingVertical: 24,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  avatar: { width: 76, height: 76, borderRadius: 38 },
  avatarFallback: { alignItems: 'center', justifyContent: 'center' },
  sentence: { fontSize: 16, fontWeight: '700', textAlign: 'center' },
  detail: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  time: { fontSize: 12, marginTop: 4 },
  preview: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: 10,
    marginHorizontal: 16,
    marginTop: 16,
    padding: 10,
  },
  previewImage: { width: 64, height: 64, borderRadius: 6 },
  previewText: { flex: 1, minWidth: 0 },
  previewTitle: { fontSize: 14, fontWeight: '700' },
  previewSubtitle: { fontSize: 13, marginTop: 3 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingHorizontal: 16, marginTop: 20 },
  primary: {
    minHeight: 42,
    borderRadius: 8,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
    flexGrow: 1,
  },
  primaryText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  secondary: {
    minHeight: 42,
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: { fontSize: 14, fontWeight: '700' },
  allLink: { alignItems: 'center', paddingVertical: 24 },
  allLinkText: { fontSize: 14, fontWeight: '700' },
  empty: { alignItems: 'center', paddingHorizontal: 32, paddingTop: 64, gap: 10 },
  emptyTitle: { fontSize: 17, fontWeight: '700' },
  emptyText: { fontSize: 14, textAlign: 'center', lineHeight: 19 },
});
