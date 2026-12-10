/**
 * "Suggested for you", the horizontal card that sits after the first nine
 * Explore tiles. The avatar and the name open the profile; Follow writes to the
 * same follow graph as the profile screen, so both update together.
 */
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { toImageSource } from '@/lib/feed';
import { useExplorePalette } from '@/lib/exploreTheme';
import { useProfileStore } from '@/store/profileStore';
import { useExploreStore } from '@/store/exploreStore';
import { go } from '@/utils/navigation';
import { VerifiedBadge } from '@/components/verified/VerifiedBadge';

export function SuggestedPeopleCard() {
  const palette = useExplorePalette();
  const users = useProfileStore((state) => state.users);
  const me = useProfileStore((state) => state.me);
  const following = useProfileStore((state) => state.following[state.me] ?? []);
  const toggleFollow = useProfileStore((state) => state.toggleFollow);
  const snoozed = useExploreStore((state) => state.snoozeSuggested);

  if (snoozed) return null;

  const people = Object.values(users)
    .filter((user) => user.username !== me && !following.includes(user.username))
    .slice(0, 8);

  if (!people.length) return null;

  return (
    <View style={[styles.wrap, { borderBottomColor: palette.border }]}>
      <View style={styles.head}>
        <Text style={[styles.title, { color: palette.text }]}>Suggested for you</Text>
        <Pressable
          onPress={() => go('/explore/people')}
          accessibilityRole="button"
          accessibilityLabel="See all suggested people"
          hitSlop={6}>
          <Text style={styles.seeAll}>See all</Text>
        </Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {people.map((user) => (
          <View key={user.username} style={styles.person}>
            <Pressable
              onPress={() => go(`/profile/${user.username}`)}
              accessibilityRole="button"
              accessibilityLabel={user.username}>
              <Image
                source={toImageSource(user.avatar)}
                style={[styles.avatar, { backgroundColor: palette.skeleton }]}
              />
            </Pressable>
            <View style={styles.nameRow}>
              <Text style={[styles.username, { color: palette.text }]} numberOfLines={1}>
                {user.username}
              </Text>
              <VerifiedBadge
                username={user.username}
                isVerified={Boolean(user.isVerified)}
                showUsername={false}
                size={13}
              />
            </View>
            <Pressable
              onPress={() => toggleFollow(user.username)}
              style={styles.follow}
              accessibilityRole="button"
              accessibilityLabel={`Follow ${user.username}`}>
              <Text style={styles.followText}>Follow</Text>
            </Pressable>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingTop: 4, paddingBottom: 16, borderBottomWidth: StyleSheet.hairlineWidth },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  title: { fontSize: 16, fontWeight: '700' },
  seeAll: { fontSize: 14, fontWeight: '700', color: '#0095F6' },
  row: { gap: 14, paddingHorizontal: 12 },
  person: { width: 92, alignItems: 'center' },
  avatar: { width: 76, height: 76, borderRadius: 38 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 3, maxWidth: '100%' },
  username: { fontSize: 13, fontWeight: '600', marginTop: 6, maxWidth: 90, textAlign: 'center' },
  follow: {
    marginTop: 6,
    minHeight: 30,
    minWidth: 76,
    borderRadius: 8,
    backgroundColor: '#0095F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  followText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
});
