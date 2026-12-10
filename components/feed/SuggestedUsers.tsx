import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '@/lib/theme';
import { VerifiedBadge } from '@/components/verified/VerifiedBadge';
import { useLayout } from '@/lib/layout';
import { useProfileStore } from '@/store/profileStore';

/**
 * "Suggested for you", inserted after the third post.
 *
 * Cards are 148 px wide with a 76 px avatar, the username and a Follow button,
 * so four fit across a phone and the row reads as people, not as an ad.
 */
export function SuggestedUsers() {
  const theme = useTheme();
  const router = useRouter();
  const { gutter } = useLayout();
  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const followingMap = useProfileStore((state) => state.following);
  const toggleFollow = useProfileStore((state) => state.toggleFollow);

  const following = followingMap[me] ?? [];
  const people = Object.values(users)
    .filter((user) => user.username !== me && !following.includes(user.username))
    .slice(0, 8);

  if (!people.length) return null;

  return (
    <View style={[styles.block, { borderBottomColor: theme.border }]}>
      <View style={[styles.titleRow, { paddingHorizontal: gutter }]}>
        <Text style={[styles.title, { color: theme.text }]}>Suggested for you</Text>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: gutter - 6, paddingBottom: 12 }}>
        {people.map((user) => (
          <View key={user.id} style={[styles.card, { backgroundColor: theme.surface }]}>
            <Pressable
              onPress={() => router.push(`/profile/${user.username}` as never)}
              accessibilityRole="button"
              accessibilityLabel={user.username}
              style={styles.identity}>
              <Image source={{ uri: user.avatar }} style={styles.avatar} />
              <View style={styles.nameRow}>
                <Text style={[styles.username, { color: theme.text }]} numberOfLines={1}>
                  {user.username}
                </Text>
                <VerifiedBadge
                  username={user.username}
                  isVerified={Boolean(user.isVerified)}
                  showUsername={false}
                  size={12}
                />
              </View>
              <Text style={[styles.meta, { color: theme.textMuted }]} numberOfLines={1}>
                Suggested for you
              </Text>
            </Pressable>
            <Pressable
              onPress={() => toggleFollow(user.username)}
              style={[styles.follow, { backgroundColor: theme.accent }]}
              accessibilityRole="button"
              accessibilityLabel={`Follow ${user.username}`}>
              <Text style={[styles.followText, { color: theme.onAccent }]}>Follow</Text>
            </Pressable>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  block: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
  },
  titleRow: {
    paddingBottom: 8,
  },
  title: {
    fontSize: 14,
    fontWeight: '700',
  },
  card: {
    width: 148,
    borderRadius: 10,
    marginHorizontal: 6,
    paddingVertical: 14,
    paddingHorizontal: 10,
    alignItems: 'center',
    minHeight: 186,
  },
  identity: {
    alignItems: 'center',
    alignSelf: 'stretch',
  },
  avatar: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: '#EFEFEF',
  },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  username: {
    fontWeight: '700',
    fontSize: 13,
    marginTop: 8,
    maxWidth: '100%',
  },
  meta: {
    fontSize: 11,
    marginTop: 2,
  },
  follow: {
    marginTop: 10,
    minHeight: 32,
    alignSelf: 'stretch',
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  followText: {
    fontSize: 13,
    fontWeight: '700',
  },
});
