import { useRef, useState } from 'react';
import {
  Animated,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { Icon } from '@/components/Icon';
import { toImageSource, type FeedPost, type MediaSource } from '@/lib/feed';

type Labels = {
  likes: string;
  viewAll: string;
  comments: string;
  today: string;
  daysAgo: string;
  minutesAgo: string;
  hoursAgo: string;
  addComment: string;
};

type PostCardProps = {
  post: FeedPost;
  labels: Labels;
  onToggleLike: (post: FeedPost) => void;
  onToggleSave: (post: FeedPost) => void;
  onOpenComments: (post: FeedPost) => void;
  onOpenMenu: (post: FeedPost) => void;
  onOpenProfile: (post: FeedPost) => void;
  onShare: (post: FeedPost) => void;
};

const INK = '#000000';
const LINE = '#262626';
const TEXT = '#FFFFFF';
const MUTED = '#A8A8A8';
const LINK = '#4F9CF9';
const LIKED = '#FF3040';

/** "5 min ago", "3 h ago", "2 days ago", using the translated suffixes. */
function timeAgo(createdAt: string, labels: Labels): string {
  const created = new Date(createdAt).getTime();
  const minutes = Math.max(0, Math.floor((Date.now() - created) / 60_000));
  if (minutes < 60) return `${Math.max(1, minutes)} ${labels.minutesAgo}`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} ${labels.hoursAgo}`;
  const days = Math.floor(hours / 24);
  return days === 0 ? labels.today : `${days} ${labels.daysAgo}`;
}

export function PostCard({
  post,
  labels,
  onToggleLike,
  onToggleSave,
  onOpenComments,
  onOpenMenu,
  onOpenProfile,
  onShare,
}: PostCardProps) {
  const { width: windowWidth } = useWindowDimensions();
  // The card measures itself: the window width is wrong on the web build, which
  // reports the whole page width instead of the phone frame.
  const [width, setWidth] = useState(windowWidth);
  const media: MediaSource[] = post.images?.length ? post.images : [post.image];
  const [page, setPage] = useState(0);
  const lastTap = useRef(0);
  const burst = useRef(new Animated.Value(0)).current;

  const avatar = toImageSource(post.author.avatar);
  const tags = post.tags.map((tag) => (tag.startsWith('#') ? tag : `#${tag}`)).join(' ');
  const latestComment = post.comments[post.comments.length - 1];

  // A second tap inside 300 ms keeps the post liked and flashes the big heart.
  const handleMediaPress = () => {
    const now = Date.now();
    if (now - lastTap.current < 300) {
      lastTap.current = 0;
      if (!post.likedByMe) onToggleLike(post);
      burst.setValue(0);
      Animated.sequence([
        Animated.timing(burst, { toValue: 1, duration: 160, useNativeDriver: true }),
        Animated.timing(burst, { toValue: 0, duration: 520, delay: 260, useNativeDriver: true }),
      ]).start();
    } else {
      lastTap.current = now;
    }
  };

  return (
    <View
      style={styles.card}
      onLayout={(event) => {
        const measured = Math.round(event.nativeEvent.layout.width);
        if (measured > 0 && measured !== width) setWidth(measured);
      }}>
      <View style={styles.header}>
        <Pressable
          style={styles.author}
          onPress={() => onOpenProfile(post)}
          accessibilityRole="button"
          accessibilityLabel={post.author.username}>
          <Image source={avatar} style={styles.avatar} />
          <View style={styles.authorText}>
            <Text style={styles.username} numberOfLines={1}>
              {post.author.username}
            </Text>
            {post.location ? (
              <Text style={styles.location} numberOfLines={1}>
                {post.location}
              </Text>
            ) : null}
          </View>
        </Pressable>
        <TouchableOpacity onPress={() => onOpenMenu(post)} hitSlop={12} accessibilityLabel="More options">
          <Icon name="more" size={20} color={TEXT} />
        </TouchableOpacity>
      </View>

      <View style={{ width, height: width }}>
        <ScrollView
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={(event) => {
            const next = Math.round(event.nativeEvent.contentOffset.x / width);
            setPage(Math.max(0, Math.min(media.length - 1, next)));
          }}>
          {media.map((item, index) => (
            <Pressable key={`${post.id}-${index}`} onPress={handleMediaPress} style={{ width, height: width }}>
              <Image
                source={toImageSource(item)}
                style={{ width, height: width, backgroundColor: LINE }}
                resizeMode="cover"
              />
            </Pressable>
          ))}
        </ScrollView>

        {media.length > 1 ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>
              {page + 1}/{media.length}
            </Text>
          </View>
        ) : null}

        <Animated.View
          pointerEvents="none"
          style={[
            styles.burst,
            {
              opacity: burst,
              transform: [
                { scale: burst.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1.15] }) },
              ],
            },
          ]}>
          <Icon name="heart-filled" size={96} color="#FFFFFF" />
        </Animated.View>
      </View>

      {media.length > 1 ? (
        <View style={styles.dots}>
          {media.map((item, index) => (
            <View
              key={`dot-${post.id}-${index}`}
              style={[styles.dot, index === page ? styles.dotActive : null]}
            />
          ))}
        </View>
      ) : null}

      <View style={styles.actions}>
        <TouchableOpacity
          onPress={() => onToggleLike(post)}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Like"
          accessibilityState={{ selected: post.likedByMe }}>
          <Icon
            name={post.likedByMe ? 'heart-filled' : 'heart'}
            size={26}
            color={post.likedByMe ? LIKED : TEXT}
          />
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => onOpenComments(post)}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Comments">
          <Icon name="comment" size={24} color={TEXT} />
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => onShare(post)}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Share">
          <Icon name="share" size={24} color={TEXT} />
        </TouchableOpacity>
        <View style={styles.spacer} />
        <TouchableOpacity
          onPress={() => onToggleSave(post)}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Save"
          accessibilityState={{ selected: post.savedByMe }}>
          <Icon
            name={post.savedByMe ? 'bookmark-filled' : 'bookmark'}
            size={24}
            color={TEXT}
          />
        </TouchableOpacity>
      </View>

      <Text style={styles.likes}>
        {post.likes > 0 ? `${post.likes.toLocaleString('en-US')} ${labels.likes}` : labels.likes}
      </Text>

      <Text style={styles.caption}>
        <Text style={styles.captionUser}>{post.author.username} </Text>
        {post.caption}
        {tags ? <Text style={styles.tags}> {tags}</Text> : null}
      </Text>

      {post.comments.length > 0 ? (
        <TouchableOpacity onPress={() => onOpenComments(post)} hitSlop={6}>
          <Text style={styles.viewAll}>
            {labels.viewAll} {post.comments.length} {labels.comments}
          </Text>
        </TouchableOpacity>
      ) : null}

      {latestComment ? (
        <Text style={styles.preview} numberOfLines={1}>
          <Text style={styles.previewUser}>{latestComment.username} </Text>
          {latestComment.text}
        </Text>
      ) : null}

      <Text style={styles.time}>{timeAgo(post.createdAt, labels)}</Text>

      <Pressable style={styles.addCommentRow} onPress={() => onOpenComments(post)}>
        <Image source={require('@/assets/images/profile1.jpg')} style={styles.commentAvatar} />
        <Text style={styles.addComment}>{labels.addComment}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: INK,
    borderBottomWidth: 1,
    borderBottomColor: LINE,
    paddingBottom: 10,
  },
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
  avatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#1A1A1A',
  },
  authorText: {
    flex: 1,
    marginLeft: 10,
  },
  username: {
    color: TEXT,
    fontSize: 14,
    fontWeight: '700',
  },
  location: {
    color: TEXT,
    fontSize: 12,
    marginTop: 1,
  },
  badge: {
    position: 'absolute',
    top: 10,
    right: 10,
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  badgeText: {
    color: TEXT,
    fontSize: 11,
    fontWeight: '700',
  },
  burst: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    paddingTop: 10,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#4A4A4A',
  },
  dotActive: {
    backgroundColor: '#FFFFFF',
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 6,
  },
  spacer: {
    flex: 1,
  },
  likes: {
    color: TEXT,
    fontSize: 14,
    fontWeight: '700',
    paddingHorizontal: 12,
    marginTop: 2,
  },
  caption: {
    color: TEXT,
    fontSize: 14,
    lineHeight: 19,
    paddingHorizontal: 12,
    marginTop: 5,
  },
  captionUser: {
    fontWeight: '700',
  },
  tags: {
    color: LINK,
  },
  viewAll: {
    color: MUTED,
    fontSize: 14,
    paddingHorizontal: 12,
    marginTop: 5,
  },
  preview: {
    color: MUTED,
    fontSize: 14,
    paddingHorizontal: 12,
    marginTop: 4,
  },
  previewUser: {
    fontWeight: '700',
    color: MUTED,
  },
  time: {
    color: MUTED,
    fontSize: 11,
    paddingHorizontal: 12,
    marginTop: 5,
  },
  addCommentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingTop: 10,
  },
  commentAvatar: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#1A1A1A',
  },
  addComment: {
    color: MUTED,
    fontSize: 14,
    marginLeft: 10,
  },
});
