import { Image, Pressable, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { daysSince, toImageSource, type FeedPost } from '@/lib/feed';

type Labels = {
  likes: string;
  viewAll: string;
  comments: string;
  today: string;
  daysAgo: string;
};

type PostCardProps = {
  post: FeedPost;
  labels: Labels;
  onToggleLike: (post: FeedPost) => void;
  onToggleSave: (post: FeedPost) => void;
  onOpenComments: (post: FeedPost) => void;
  onOpenMenu: (post: FeedPost) => void;
  onOpenProfile: (post: FeedPost) => void;
};

export function PostCard({
  post,
  labels,
  onToggleLike,
  onToggleSave,
  onOpenComments,
  onOpenMenu,
  onOpenProfile,
}: PostCardProps) {
  const { width } = useWindowDimensions();
  const age = daysSince(post.createdAt);
  const timeLabel = age === 0 ? labels.today : `${age} ${labels.daysAgo}`;
  const recentComments = post.comments.slice(-2);
  const tags = post.tags.map((tag) => (tag.startsWith('#') ? tag : `#${tag}`)).join(' ');
  const image = toImageSource(post.image);
  const avatar = toImageSource(post.author.avatar);

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Pressable
          style={styles.author}
          onPress={() => onOpenProfile(post)}
          accessibilityRole="button"
          accessibilityLabel={post.author.username}>
          <Image source={avatar} style={styles.avatar} />
          <Text style={styles.username} numberOfLines={1}>
            {post.author.username}
          </Text>
        </Pressable>
        <TouchableOpacity onPress={() => onOpenMenu(post)} hitSlop={10}>
          <Image source={require('@/assets/images/dots.png')} style={styles.dots} />
        </TouchableOpacity>
      </View>

      {image ? (
        <Image
          source={image}
          style={{ width, height: width, backgroundColor: '#f2f2f2' }}
          resizeMode="cover"
        />
      ) : null}

      <View style={styles.actions}>
        <TouchableOpacity
          onPress={() => onToggleLike(post)}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Like"
          accessibilityState={{ selected: post.likedByMe }}>
          <Image
            source={require('@/assets/images/heart (1).png')}
            style={[styles.icon, post.likedByMe && styles.iconLiked]}
          />
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => onOpenComments(post)}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Comments">
          <Image source={require('@/assets/images/bubble-chat.png')} style={styles.icon} />
        </TouchableOpacity>
        <TouchableOpacity hitSlop={8} accessibilityRole="button" accessibilityLabel="Share">
          <Image source={require('@/assets/images/send (1).png')} style={styles.icon} />
        </TouchableOpacity>
        <View style={styles.spacer} />
        <TouchableOpacity
          onPress={() => onToggleSave(post)}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Save"
          accessibilityState={{ selected: post.savedByMe }}>
          <Image source={require('@/assets/images/bookmark.png')} style={styles.icon} />
        </TouchableOpacity>
      </View>

      {post.likes > 0 ? (
        <Text style={styles.likes}>
          {post.likes} {labels.likes}
        </Text>
      ) : null}

      <Text style={styles.caption}>
        <Text style={styles.captionUser}>{post.author.username} </Text>
        {post.caption}
      </Text>

      {tags ? <Text style={styles.tags}>{tags}</Text> : null}

      {recentComments.map((comment) => (
        <Text key={comment.id} style={styles.comment}>
          <Text style={styles.commentUser}>{comment.username} </Text>
          {comment.text}
        </Text>
      ))}

      {post.comments.length > 0 ? (
        <TouchableOpacity onPress={() => onOpenComments(post)} hitSlop={8}>
          <Text style={styles.viewAll}>
            {labels.viewAll} {post.comments.length} {labels.comments}
          </Text>
        </TouchableOpacity>
      ) : null}

      <Text style={styles.time}>{timeLabel.toUpperCase()}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#ffffff',
    paddingBottom: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 13,
    paddingTop: 10,
    paddingBottom: 8,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 0.5,
    borderColor: '#d5d0d0',
    backgroundColor: '#f2f2f2',
  },
  author: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  username: {
    flex: 1,
    marginLeft: 10,
    fontSize: 16,
    fontWeight: '700',
    color: '#000000',
  },
  dots: {
    width: 20,
    height: 20,
    resizeMode: 'contain',
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 13,
    paddingTop: 10,
    paddingBottom: 6,
  },
  icon: {
    width: 24,
    height: 24,
    marginRight: 14,
    resizeMode: 'contain',
  },
  iconLiked: {
    tintColor: '#ED4956',
  },
  spacer: {
    flex: 1,
  },
  likes: {
    paddingHorizontal: 15,
    fontSize: 13,
    fontWeight: '700',
    color: '#000000',
  },
  caption: {
    paddingHorizontal: 15,
    marginTop: 4,
    fontSize: 13,
    color: '#000000',
  },
  captionUser: {
    fontWeight: '700',
  },
  tags: {
    paddingHorizontal: 15,
    marginTop: 3,
    fontSize: 13,
    color: '#3648AC',
  },
  comment: {
    paddingHorizontal: 15,
    marginTop: 4,
    fontSize: 13,
    color: '#000000',
  },
  commentUser: {
    fontWeight: '700',
  },
  viewAll: {
    paddingHorizontal: 15,
    marginTop: 4,
    fontSize: 14,
    color: '#8e8e8e',
  },
  time: {
    paddingHorizontal: 15,
    marginTop: 4,
    fontSize: 10,
    color: '#8e8e8e',
  },
});
