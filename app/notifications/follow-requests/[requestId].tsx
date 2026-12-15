/**
 * One follow request — /notifications/follow-requests/:requestId
 *
 * Deep link: esogram://notifications/follow-requests/fr-jordan
 *
 * A single request deserves a full screen: the photo, the name, when it came
 * and the two decisions. Confirm accepts (the requester becomes a follower and
 * can see private posts); Delete is silent. A missing id means the request was
 * already handled, so the screen says so instead of guessing.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useEffect } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { VerifiedBadge } from '@/components/verified/VerifiedBadge';
import { shortTimeAgo } from '@/lib/notificationData';
import { usePrivateStore } from '@/store/privateStore';
import { go, goBack } from '@/utils/navigation';
import { useLayout } from '@/lib/layout';
import { type as typeStyles } from '@/lib/typography';

export default function FollowRequestDetailScreen() {
  const theme = useTheme();
  const { small } = useLayout();
  const params = useLocalSearchParams<{ requestId?: string }>();
  const requestId = typeof params.requestId === 'string' ? params.requestId : '';
  const requests = usePrivateStore((state) => state.followRequests);
  const accept = usePrivateStore((state) => state.acceptRequest);
  const decline = usePrivateStore((state) => state.declineRequest);
  const hydrate = usePrivateStore((state) => state.hydrate);

  useEffect(() => {
    // A cold start on this link needs the queue before the row can be found.
    void hydrate();
  }, [hydrate]);

  const request = requests.find((row) => row.id === requestId);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={styles.header}>
        <Pressable onPress={() => goBack('/notifications/follow-requests')} style={styles.iconButton} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Follow request</Text>
        <View style={styles.iconButton} />
      </View>

      {request ? (
        <View style={styles.body}>
          <Image source={{ uri: request.avatarUrl }} style={[styles.avatar, { backgroundColor: theme.skeleton }]} />
          <View style={styles.nameLine}>
            <Text style={[styles.username, { color: theme.text, fontSize: small ? 17 : 18 }]}>{request.username}</Text>
            <VerifiedBadge
              username={request.username}
              isVerified={Boolean(request.isVerified)}
              showUsername={false}
              size={15}
            />
          </View>
          <Text style={[styles.name, { color: theme.textMuted }]}>{request.name}</Text>
          <Text style={[styles.time, { color: theme.textMuted }]}>
            Requested {shortTimeAgo(request.requestedAt)}
          </Text>
          <Text style={[styles.note, { color: theme.textMuted, fontSize: small ? 13 : 14 }]}>
            Confirm to let @{request.username} see your private posts and stories.
          </Text>

          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
              accept(request.id);
            }}
            style={[styles.primary, { backgroundColor: theme.accent }]}
            accessibilityRole="button"
            accessibilityLabel={`Confirm ${request.username}`}>
            <Text style={styles.primaryText}>Confirm</Text>
          </Pressable>
          <Pressable
            onPress={() => decline(request.id)}
            style={[styles.secondary, { backgroundColor: theme.surface, borderColor: theme.border }]}
            accessibilityRole="button"
            accessibilityLabel={`Delete request from ${request.username}`}>
            <Text style={[styles.secondaryText, { color: theme.text }]}>Delete</Text>
          </Pressable>
          <Pressable onPress={() => go(`/profile/${request.username}`)} style={styles.link} accessibilityRole="button">
            <Text style={[styles.linkText, { color: theme.accent }]}>View profile</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.body}>
          <Ionicons name="checkmark-done-circle-outline" size={54} color={theme.textMuted} />
          <Text style={[styles.username, { color: theme.text }]}>Request not found</Text>
          <Text style={[styles.note, { color: theme.textMuted }]}>
            This request was already accepted or deleted.
          </Text>
          <Pressable
            onPress={() => go('/notifications/follow-requests')}
            style={[styles.primary, { backgroundColor: theme.accent }]}
            accessibilityRole="button">
            <Text style={styles.primaryText}>All follow requests</Text>
          </Pressable>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 52 },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { ...typeStyles.h3, flex: 1, fontSize: 17 },
  body: { flex: 1, width: '100%', maxWidth: 600, alignSelf: 'center', alignItems: 'center', paddingTop: 34, paddingHorizontal: 28, gap: 8 },
  avatar: { width: 104, height: 104, borderRadius: 52, marginBottom: 6 },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  username: { ...typeStyles.h3 },
  name: { ...typeStyles.body },
  time: { ...typeStyles.caption },
  note: { ...typeStyles.body, textAlign: 'center', lineHeight: 20, marginTop: 6 },
  primary: { minHeight: 40, borderRadius: 8, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, marginTop: 14, minWidth: 220 },
  primaryText: { ...typeStyles.button, color: '#FFFFFF', fontSize: 14 },
  secondary: { minHeight: 40, borderRadius: 8, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, minWidth: 220 },
  secondaryText: { ...typeStyles.button, fontSize: 14 },
  link: { paddingVertical: 10 },
  linkText: { ...typeStyles.bodyStrong, fontSize: 14 },
});
