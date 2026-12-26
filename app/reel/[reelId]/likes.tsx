/**
 * Reel likes — /reel/:reelId/likes
 *
 * Deep link: esogram://reel/456/likes
 *
 * Every row opens a profile and has a Follow button. The header count is the
 * reel's own like count, so the list and the heart never disagree.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { FlatList, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useReel, useReelsStore } from '@/store/reelsStore';
import { useProfileStore } from '@/store/profileStore';
import { useSuspendedStore } from '@/store/suspendedStore';
import { formatCount } from '@/lib/reels';
import { go } from '@/utils/navigation';
import { REEL_COLORS, ReelPage, ReelPageHeader } from '@/components/reels/ReelPage';
import { VerifiedBadge } from '@/components/verified/VerifiedBadge';

export default function ReelLikesScreen() {
  const { reelId: raw } = useLocalSearchParams<{ reelId?: string }>();
  const reelId = typeof raw === 'string' ? raw : '';
  const reel = useReel(reelId);
  const status = useReelsStore((state) => state.status);
  const load = useReelsStore((state) => state.load);

  // A cold deep link opens this page before the player has loaded the reels.
  useEffect(() => {
    if (status === 'idle') void load();
  }, [status, load]);

  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const followingMap = useProfileStore((state) => state.following);
  const toggleFollow = useProfileStore((state) => state.toggleFollow);
  const publicStatuses = useSuspendedStore((state) => state.publicStatuses);

  const following = followingMap[me] ?? [];
  const likers = Object.values(users).filter(
    (user) =>
      user.username !== me &&
      user.username !== reel?.username &&
      publicStatuses[user.username]?.status !== 'suspended'
  );
  const count = reel?.likes ?? 0;

  return (
    <ReelPage>
      <ReelPageHeader
        title="Likes"
        subtitle={`${formatCount(count)} ${count === 1 ? 'like' : 'likes'}`}
        fallback={`/reel/${reelId}`}
      />

      <FlatList
        data={likers}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Ionicons name="heart-outline" size={40} color={REEL_COLORS.muted} />
            <Text style={styles.emptyTitle}>No likes yet</Text>
            <Text style={styles.emptyBody}>Be the first to like this reel.</Text>
          </View>
        }
        renderItem={({ item }) => {
          const isFollowing = following.includes(item.username);
          return (
            <Pressable
              onPress={() => go(`/profile/${item.username}`)}
              style={styles.row}
              accessibilityRole="button"
              accessibilityLabel={`Open ${item.username}`}>
              <Image source={{ uri: item.avatar }} style={styles.avatar} />
              <View style={styles.body}>
                <View style={styles.nameRow}>
                  <Text style={styles.username} numberOfLines={1}>
                    {item.username}
                  </Text>
                  {item.isVerified ? (
                    <VerifiedBadge
                      username={item.username}
                      isVerified={Boolean(item.isVerified)}
                      showUsername={false}
                      size={13}
                    />
                  ) : null}
                </View>
                <Text style={styles.meta} numberOfLines={1}>
                  {item.displayName}
                </Text>
              </View>
              <Pressable
                onPress={() => toggleFollow(item.username)}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={
                  isFollowing ? `Unfollow ${item.username}` : `Follow ${item.username}`
                }>
                <Text
                  style={[
                    styles.follow,
                    { color: isFollowing ? REEL_COLORS.muted : REEL_COLORS.accent },
                  ]}>
                  {isFollowing ? 'Following' : 'Follow'}
                </Text>
              </Pressable>
            </Pressable>
          );
        }}
      />
    </ReelPage>
  );
}

const styles = StyleSheet.create({
  list: { flexGrow: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: REEL_COLORS.border,
  },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: REEL_COLORS.surface },
  body: { flex: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 4, minWidth: 0 },
  username: { color: REEL_COLORS.text, fontSize: 14, fontWeight: '700', flexShrink: 1, minWidth: 0 },
  meta: { color: REEL_COLORS.muted, fontSize: 12, marginTop: 2 },
  follow: { fontSize: 13, fontWeight: '700' },
  empty: { alignItems: 'center', paddingVertical: 52, gap: 8 },
  emptyTitle: { color: REEL_COLORS.text, fontSize: 16, fontWeight: '700' },
  emptyBody: { color: REEL_COLORS.muted, fontSize: 13 },
});
