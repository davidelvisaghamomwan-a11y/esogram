import { Image, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useRouter } from 'expo-router';
import { useTheme } from '@/lib/theme';
import { VerifiedInline } from '@/components/verified/VerifiedBadge';
import { useLayout } from '@/lib/layout';
import { useProfileStore } from '@/store/profileStore';

/**
 * "Suggested post", inserted after the fifth post.
 *
 * It says why it is there ("Because you follow jordan_hikes") and opens the
 * post or reel it points to. A suggestion without a reason is an ad; a reason
 * makes it a recommendation.
 */
export function SuggestedPostCard() {
  const theme = useTheme();
  const router = useRouter();
  const { gutter } = useLayout();
  const me = useProfileStore((state) => state.me);
  const followingMap = useProfileStore((state) => state.following);
  const reels = useProfileStore((state) => state.reels);
  const posts = useProfileStore((state) => state.posts);
  const users = useProfileStore((state) => state.users);

  const following = followingMap[me] ?? [];
  const reel =
    reels.find((item) => following.includes(item.username)) ?? reels[0] ?? null;
  const post =
    posts.find(
      (item) => item.username !== me && !following.includes(item.username)
    ) ?? posts[0] ?? null;

  const target = reel
    ? { id: reel.id, image: reel.image, caption: reel.caption, username: reel.username, kind: 'reel' as const }
    : post
      ? { id: post.id, image: post.image, caption: post.caption, username: post.username, kind: 'post' as const }
      : null;

  if (!target) return null;

  const reason = following.includes(target.username)
    ? `Because you follow ${target.username}`
    : `Popular with people you follow`;

  return (
    <View style={[styles.card, { borderBottomColor: theme.border, paddingHorizontal: gutter }]}>
      <View style={styles.titleRow}>
        <Text style={[styles.title, { color: theme.text }]}>Suggested post</Text>
        <Text style={[styles.reason, { color: theme.textMuted }]} numberOfLines={1}>
          {reason}
        </Text>
      </View>
      <Pressable
        onPress={() =>
          router.push((target.kind === 'reel' ? `/reel/${target.id}` : `/post/${target.id}`) as never)
        }
        accessibilityRole="button"
        accessibilityLabel={`Suggested ${target.kind} by ${target.username}`}>
        <Image source={{ uri: target.image }} style={styles.image} />
        <View style={styles.footer}>
          <Image source={{ uri: users[target.username]?.avatar }} style={styles.avatar} />
          <Text style={[styles.caption, { color: theme.text }]} numberOfLines={1}>
            {target.username}
            <VerifiedInline
              username={target.username}
              isVerified={Boolean(users[target.username]?.isVerified)}
              size={11}
            />{' '}
            <Text style={{ color: theme.textMuted }}>{target.caption}</Text>
          </Text>
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingTop: 12,
    paddingBottom: 10,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
    marginBottom: 8,
  },
  title: {
    fontSize: 13,
    fontWeight: '700',
  },
  reason: {
    fontSize: 11,
    flex: 1,
  },
  image: {
    width: '100%',
    aspectRatio: 1,
    backgroundColor: '#EFEFEF',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
  },
  avatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
  },
  caption: {
    flex: 1,
    fontSize: 13,
  },
});
