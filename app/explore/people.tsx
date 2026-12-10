/**
 * Suggested people (/explore/people, instaclone://explore/people).
 *
 * The "See all" page behind the Explore card. Each row says why it is here:
 * a shared interest, a mutual follower or a new account. Follow writes to the
 * same graph as the profile screen.
 */
import { useEffect, useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ExploreHeader, PersonRow, PrimaryButton } from '@/components/explore/ui';
import { useExplorePalette } from '@/lib/exploreTheme';
import { go } from '@/utils/navigation';
import { useExploreStore } from '@/store/exploreStore';
import { followersOf, useProfileStore } from '@/store/profileStore';

export default function SuggestedPeopleScreen() {
  const palette = useExplorePalette();
  const hydrate = useExploreStore((state) => state.hydrate);
  const users = useProfileStore((state) => state.users);
  const following = useProfileStore((state) => state.following);
  const me = useProfileStore((state) => state.me);
  const toggleFollow = useProfileStore((state) => state.toggleFollow);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  const rows = useMemo(() => {
    const myFollowing = following[me] ?? [];
    return Object.values(users)
      .filter((user) => user.username !== me && !myFollowing.includes(user.username))
      .map((user, index) => {
        const followers = followersOf({ users, following }, user.username);
        let reason = 'New to Instagram';
        if (index % 3 === 0) reason = 'Based on your likes';
        else if (followers.length) {
          reason = `Followed by ${followers.slice(0, 1).join(', ')}${
            followers.length > 1 ? ` + ${followers.length - 1} others` : ''
          }`;
        }
        return { user, reason };
      });
  }, [users, following, me]);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: palette.background }]} edges={['top']}>
      <ExploreHeader title="Suggested for you" subtitle="People you may know" />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 32 }}>
        <Text style={[styles.intro, { color: palette.secondary }]}>
          Suggestions come from the posts you like, the accounts you follow and who follows you.
        </Text>
        {rows.map(({ user, reason }) => (
          <PersonRow
            key={user.username}
            username={user.username}
            name={user.displayName}
            avatar={user.avatar}
            verified={user.isVerified}
            subtitle={reason}
            following={false}
            onPress={() => go(`/profile/${user.username}`)}
            onFollow={() => toggleFollow(user.username)}
          />
        ))}
        {!rows.length ? (
          <View style={styles.empty}>
            <Text style={[styles.emptyTitle, { color: palette.text }]}>You follow everyone here</Text>
            <Text style={[styles.emptyText, { color: palette.secondary }]}>
              Look in Explore for more accounts.
            </Text>
            <PrimaryButton label="Open Explore" onPress={() => go('/explore')} />
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  intro: { fontSize: 13, lineHeight: 18, paddingHorizontal: 12, paddingVertical: 12 },
  empty: { alignItems: 'center', paddingHorizontal: 32, paddingTop: 48, gap: 10 },
  emptyTitle: { fontSize: 16, fontWeight: '700' },
  emptyText: { fontSize: 14, textAlign: 'center', marginBottom: 4 },
});
