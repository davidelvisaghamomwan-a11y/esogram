import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { Icon } from '@/components/Icon';
import type { FeedPost } from '@/lib/feed';
import { useTheme } from '@/lib/theme';
import { useProfileStore } from '@/store/profileStore';
import { VerifiedBadge } from '@/components/verified/VerifiedBadge';

type Props = {
  post: FeedPost;
  onOpenProfile: () => void;
  onOpenLocation: () => void;
  onOpenOptions: () => void;
};

/**
 * Avatar, username, blue check, place line, audio line and the three dots.
 * The avatar is 32 px and the row is 12 px from the screen edge, as in the
 * Instagram feed. The whole author block opens the profile.
 */
export function PostHeader({ post, onOpenProfile, onOpenLocation, onOpenOptions }: Props) {
  const theme = useTheme();
  const users = useProfileStore((state) => state.users);
  const authorVerified =
    users[post.author.username]?.isVerified ?? post.author.isVerified ?? false;

  return (
    <View style={styles.header}>
      <Pressable
        style={styles.author}
        onPress={onOpenProfile}
        accessibilityRole="button"
        accessibilityLabel={post.author.username}>
        {/* 40 px, as the brief asks. A photo first, then the letter circle. */}
        <Avatar source={post.author.avatar} name={post.author.username} size={40} />
        <View style={styles.authorText}>
          <View style={styles.nameRow}>
            <Text style={[styles.username, { color: theme.text }]} numberOfLines={1}>
              {post.author.username}
            </Text>
            <VerifiedBadge
              username={post.author.username}
              isVerified={authorVerified}
              showUsername={false}
              size={14}
            />
            {post.audience === 'close_friends' ? (
              <View style={[styles.closePill, { backgroundColor: theme.closeFriendBg }]}
                accessibilityLabel="Close Friends post">
                <Ionicons name="star" size={9} color={theme.closeFriend} />
                <Text style={[styles.closePillText, { color: theme.closeFriend }]}>Close Friends</Text>
              </View>
            ) : null}
            {post.isSponsored ? (
              <Text style={[styles.sponsored, { color: theme.textMuted }]}>Sponsored</Text>
            ) : null}
          </View>
          {post.location ? (
            <Pressable
              onPress={onOpenLocation}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={`Open ${post.location}`}>
              <Text style={[styles.secondary, { color: theme.text }]} numberOfLines={1}>
                {post.location}
              </Text>
            </Pressable>
          ) : post.audio ? (
            <Text style={[styles.secondary, { color: theme.text }]} numberOfLines={1}>
              {post.audio.name} · {post.audio.artist}
            </Text>
          ) : null}
        </View>
      </Pressable>
      <Pressable
        onPress={onOpenOptions}
        accessibilityRole="button"
        accessibilityLabel="More options"
        style={styles.moreButton}>
        <Icon name="more" size={20} color={theme.text} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 12,
    paddingRight: 2,
    paddingVertical: 6,
  },
  author: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
  },
  authorText: {
    flex: 1,
    marginLeft: 10,
    marginRight: 4,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexWrap: 'wrap',
  },
  username: {
    fontSize: 14,
    fontWeight: '700',
    flexShrink: 1,
  },
  verified: {
    width: 13,
    height: 13,
  },
  closePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    height: 17,
    borderRadius: 9,
  },
  closePillText: { fontSize: 9, fontWeight: '700' },
  sponsored: {
    fontSize: 11,
  },
  secondary: {
    fontSize: 11,
    lineHeight: 14,
    marginTop: 1,
  },
  // 48 x 48 keeps the three dots easy to hit.
  moreButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
