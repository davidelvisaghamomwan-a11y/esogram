import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { Icon } from '@/components/Icon';
import type { FeedPost } from '@/lib/feed';
import { useTheme } from '@/lib/theme';

type Props = {
  post: FeedPost;
  sponsoredLabel: string;
  onOpenProfile: () => void;
  onOpenOptions: () => void;
  moreLabel: string;
};

/** Avatar, username, blue check, place line and the three-dot button. */
export function PostHeader({ post, sponsoredLabel, onOpenProfile, onOpenOptions, moreLabel }: Props) {
  const theme = useTheme();

  return (
    <View style={styles.header}>
      <Pressable
        style={styles.author}
        onPress={onOpenProfile}
        accessibilityRole="button"
        accessibilityLabel={post.author.username}>
        <View style={styles.avatarWrap}>
          <Avatar source={post.author.avatar} name={post.author.username} size={34} />
          <View
            style={[styles.ring, { borderColor: theme.border }]}
            pointerEvents="none"
          />
        </View>
        <View style={styles.authorText}>
          <View style={styles.nameRow}>
            <Text style={[styles.username, { color: theme.text }]} numberOfLines={1}>
              {post.author.username}
            </Text>
            {post.author.isVerified ? (
              <Image
                source={require('@/assets/images/icons/verified.png')}
                style={styles.verified}
                accessibilityLabel="Verified"
              />
            ) : null}
            {post.isSponsored ? (
              <Text style={[styles.sponsored, { color: theme.textMuted }]}>{sponsoredLabel}</Text>
            ) : null}
          </View>
          {post.location ? (
            <Text style={[styles.location, { color: theme.text }]} numberOfLines={1}>
              {post.location}
            </Text>
          ) : post.audio ? (
            <Text style={[styles.location, { color: theme.text }]} numberOfLines={1}>
              {post.audio.name} · {post.audio.artist}
            </Text>
          ) : null}
        </View>
      </Pressable>
      <Pressable
        onPress={onOpenOptions}
        accessibilityRole="button"
        accessibilityLabel={moreLabel}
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
    paddingRight: 4,
    paddingVertical: 6,
  },
  author: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
  },
  avatarWrap: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: {
    position: 'absolute',
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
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
  sponsored: {
    fontSize: 11,
  },
  location: {
    fontSize: 12,
    marginTop: 1,
  },
  // 48 x 48 keeps the three dots easy to hit without pushing the name.
  moreButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
