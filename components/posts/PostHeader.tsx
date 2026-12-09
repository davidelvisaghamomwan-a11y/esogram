import { Image, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Icon } from '@/components/Icon';
import { toImageSource, type FeedPost } from '@/lib/feed';
import { LINE, TEXT } from './theme';

type Props = {
  post: FeedPost;
  sponsoredLabel: string;
  onOpenProfile: () => void;
  onOpenOptions: () => void;
  moreLabel: string;
};

/** Avatar, username, blue check, place line and the three-dot button. */
export function PostHeader({ post, sponsoredLabel, onOpenProfile, onOpenOptions, moreLabel }: Props) {
  const avatar = toImageSource(post.author.avatar) ?? require('@/assets/images/profile1.jpg');

  return (
    <View style={styles.header}>
      <Pressable
        style={styles.author}
        onPress={onOpenProfile}
        accessibilityRole="button"
        accessibilityLabel={post.author.username}>
        <View style={styles.avatarWrap}>
          <Image source={avatar} style={styles.avatar} />
          <View style={styles.ring} pointerEvents="none" />
        </View>
        <View style={styles.authorText}>
          <View style={styles.nameRow}>
            <Text style={styles.username} numberOfLines={1}>
              {post.author.username}
            </Text>
            {post.author.isVerified ? (
              <Image
                source={require('@/assets/images/icons/verified.png')}
                style={styles.verified}
                accessibilityLabel="Verified"
              />
            ) : null}
            {post.isSponsored ? <Text style={styles.sponsored}>{sponsoredLabel}</Text> : null}
          </View>
          {post.location ? (
            <Text style={styles.location} numberOfLines={1}>
              {post.location}
            </Text>
          ) : post.audio ? (
            <Text style={styles.location} numberOfLines={1}>
              {post.audio.name} · {post.audio.artist}
            </Text>
          ) : null}
        </View>
      </Pressable>
      <TouchableOpacity
        onPress={onOpenOptions}
        hitSlop={12}
        accessibilityRole="button"
        accessibilityLabel={moreLabel}>
        <Icon name="more" size={20} color={TEXT} />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  author: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarWrap: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#1A1A1A',
  },
  ring: {
    position: 'absolute',
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: LINE,
  },
  authorText: {
    flex: 1,
    marginLeft: 10,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  username: {
    color: TEXT,
    fontSize: 14,
    fontWeight: '700',
    flexShrink: 1,
  },
  verified: {
    width: 13,
    height: 13,
  },
  sponsored: {
    color: '#A8A8A8',
    fontSize: 11,
  },
  location: {
    color: TEXT,
    fontSize: 12,
    marginTop: 1,
  },
});
