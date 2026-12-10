/**
 * Follow requests — /notifications/follow-requests
 *
 * Deep link: instaclone://notifications/follow-requests
 *
 * A request is a decision, so every row carries Confirm and Delete. Confirm
 * writes the follow graph (the requester becomes a follower), sends the request
 * to the Worker and shows "Accepted"; Delete drops it. The avatar or the row
 * opens the profile first, because a private account is a judgement call.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useEffect } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NotificationToast } from '@/components/notifications/NotificationToast';
import { useNotificationPalette } from '@/lib/notificationTheme';
import { toImageSource } from '@/lib/feed';
import { shortTimeAgo } from '@/lib/notificationData';
import { useProfileStore } from '@/store/profileStore';
import { useNotificationStore } from '@/store/notificationStore';
import { go, goBack } from '@/utils/navigation';

export default function FollowRequestsScreen() {
  const palette = useNotificationPalette();
  const hydrate = useNotificationStore((state) => state.hydrate);
  const requests = useNotificationStore((state) => state.followRequests);
  const accept = useNotificationStore((state) => state.acceptRequest);
  const reject = useNotificationStore((state) => state.rejectRequest);
  const rejectAll = useNotificationStore((state) => state.rejectAllRequests);
  const users = useProfileStore((state) => state.users);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: palette.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: palette.border }]}>
        <Pressable
          onPress={() => goBack('/notifications')}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={palette.text} />
        </Pressable>
        <Text style={[styles.title, { color: palette.text }]}>Follow requests</Text>
        <Pressable
          onPress={() => requests.length && rejectAll()}
          disabled={!requests.length}
          style={styles.rightButton}
          accessibilityRole="button"
          accessibilityLabel="Delete all follow requests">
          <Text style={[styles.rightText, { color: requests.length ? palette.text : palette.secondary }]}>
            Delete all
          </Text>
        </Pressable>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 40 }}>
        <Text style={[styles.intro, { color: palette.secondary }]}>
          {requests.length
            ? `${requests.length} ${requests.length === 1 ? 'person is' : 'people are'} waiting to follow you.`
            : 'Only people you confirm can see your private posts.'}
        </Text>

        {requests.map((request) => {
          const user = users[request.username];
          return (
            <View key={request.id} style={[styles.row, { borderBottomColor: palette.border }]}>
              <Pressable
                onPress={() => go(`/profile/${request.username}`)}
                style={styles.person}
                accessibilityRole="button"
                accessibilityLabel={`Open ${request.username}`}>
                <Image
                  source={toImageSource(user?.avatar ?? '')}
                  style={[styles.avatar, { backgroundColor: palette.skeleton }]}
                />
                <View style={styles.textBlock}>
                  <Text style={[styles.username, { color: palette.text }]} numberOfLines={1}>
                    {request.username}
                  </Text>
                  {user?.displayName ? (
                    <Text style={[styles.name, { color: palette.secondary }]} numberOfLines={1}>
                      {user.displayName}
                    </Text>
                  ) : null}
                  {request.mutuals ? (
                    <Text style={[styles.mutuals, { color: palette.secondary }]} numberOfLines={1}>
                      {request.mutuals}
                    </Text>
                  ) : null}
                  <Text style={[styles.time, { color: palette.secondary }]}>
                    {shortTimeAgo(request.at)}
                  </Text>
                </View>
              </Pressable>
              <View style={styles.actions}>
                <Pressable
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    accept(request.id);
                  }}
                  style={[styles.button, { backgroundColor: palette.blue }]}
                  accessibilityRole="button"
                  accessibilityLabel={`Confirm ${request.username}`}>
                  <Text style={styles.confirmText}>Confirm</Text>
                </Pressable>
                <Pressable
                  onPress={() => reject(request.id)}
                  style={[styles.button, { backgroundColor: palette.greyButton }]}
                  accessibilityRole="button"
                  accessibilityLabel={`Delete request from ${request.username}`}>
                  <Text style={[styles.deleteText, { color: palette.text }]}>Delete</Text>
                </Pressable>
              </View>
            </View>
          );
        })}

        {!requests.length ? (
          <View style={styles.empty}>
            <View style={[styles.emptyIcon, { borderColor: palette.border }]}>
              <Ionicons name="person-add-outline" size={34} color={palette.secondary} />
            </View>
            <Text style={[styles.emptyTitle, { color: palette.text }]}>No follow requests</Text>
            <Text style={[styles.emptyText, { color: palette.secondary }]}>
              When someone asks to follow your private account, you can confirm or delete it here.
            </Text>
            <Pressable
              onPress={() => go('/notifications')}
              style={[styles.emptyButton, { backgroundColor: palette.blue }]}
              accessibilityRole="button"
              accessibilityLabel="Back to notifications">
              <Text style={styles.confirmText}>Back to notifications</Text>
            </Pressable>
          </View>
        ) : null}
      </ScrollView>

      <NotificationToast />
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
    paddingHorizontal: 2,
  },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 20, fontWeight: '700' },
  rightButton: { paddingHorizontal: 12, minHeight: 44, justifyContent: 'center' },
  rightText: { fontSize: 14, fontWeight: '700' },
  intro: { fontSize: 13, lineHeight: 18, paddingHorizontal: 16, paddingVertical: 12 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  person: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minWidth: 0 },
  avatar: { width: 54, height: 54, borderRadius: 27 },
  textBlock: { flex: 1, minWidth: 0 },
  username: { fontSize: 14, fontWeight: '700' },
  name: { fontSize: 13, marginTop: 1 },
  mutuals: { fontSize: 12, marginTop: 2 },
  time: { fontSize: 12, marginTop: 2 },
  actions: { gap: 6 },
  button: {
    minWidth: 84,
    minHeight: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  confirmText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  deleteText: { fontSize: 13, fontWeight: '700' },
  empty: { alignItems: 'center', paddingHorizontal: 32, paddingTop: 48, gap: 10 },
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
});
