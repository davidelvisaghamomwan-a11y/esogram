import { useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import type { FeedPost } from '@/lib/feed';
import { PostActionBar } from './PostActionBar';
import { PostCaption } from './PostCaption';
import { PostCommentsPreview } from './PostCommentsPreview';
import { PostHeader } from './PostHeader';
import { PostLikes } from './PostLikes';
import { PostMedia } from './PostMedia';
import { PostOptionsModal } from './PostOptionsModal';
import { PostTimestamp } from './PostTimestamp';
import { INK, LINE } from './theme';
import type { PostLabels } from './types';

type Props = {
  post: FeedPost;
  labels: PostLabels;
  /** The card is on screen; only visible videos play. */
  isVisible: boolean;
  onToggleLike: (post: FeedPost) => void;
  onToggleSave: (post: FeedPost) => void;
  onOpenComments: (post: FeedPost) => void;
  onOpenProfile: (post: FeedPost) => void;
  onShare: (post: FeedPost) => void;
  onReport: (post: FeedPost) => void;
  /** The signed-in user wrote this post, so it can be deleted. */
  canDelete: boolean;
  onDelete: (post: FeedPost) => void;
};

/** One post: header, media, actions, likes, caption, comments preview, time. */
export function PostCard({
  post,
  labels,
  isVisible,
  onToggleLike,
  onToggleSave,
  onOpenComments,
  onOpenProfile,
  onShare,
  onReport,
  canDelete,
  onDelete,
}: Props) {
  const { width: windowWidth } = useWindowDimensions();
  const [width, setWidth] = useState(windowWidth);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [burst, setBurst] = useState(0);

  const handleDoubleTapLike = () => {
    if (!post.likedByMe) onToggleLike(post);
    setBurst((value) => value + 1);
  };

  return (
    <View
      style={styles.card}
      onLayout={(event) => {
        const measured = Math.round(event.nativeEvent.layout.width);
        if (measured > 0 && measured !== width) setWidth(measured);
      }}>
      <PostHeader
        post={post}
        sponsoredLabel={labels.sponsored}
        moreLabel={labels.more}
        onOpenProfile={() => onOpenProfile(post)}
        onOpenOptions={() => setOptionsOpen(true)}
      />

      <PostMedia
        post={post}
        width={width}
        active={isVisible}
        labels={{
          play: labels.play,
          pause: labels.pause,
          mute: labels.mute,
          unmute: labels.unmute,
        }}
        burst={burst}
        onDoubleTapLike={handleDoubleTapLike}
      />

      <PostActionBar
        liked={post.likedByMe}
        saved={post.savedByMe}
        onLike={() => onToggleLike(post)}
        onComment={() => onOpenComments(post)}
        onShare={() => onShare(post)}
        onSave={() => onToggleSave(post)}
      />

      <PostLikes
        count={post.likes}
        likedBy={post.likedBy}
        likesLabel={labels.likes}
        likedByLabel={labels.likedBy}
        andLabel={labels.and}
        othersLabel={labels.others}
      />

      <PostCaption
        username={post.author.username}
        caption={post.caption}
        tags={post.tags}
        moreLabel={labels.more}
      />

      <PostCommentsPreview
        comments={post.comments}
        viewAllLabel={labels.viewAll}
        commentsLabel={labels.comments}
        addCommentLabel={labels.addComment}
        onOpenComments={() => onOpenComments(post)}
      />

      <PostTimestamp
        createdAt={post.createdAt}
        minutesAgo={labels.minutesAgo}
        hoursAgo={labels.hoursAgo}
        daysAgo={labels.daysAgo}
        today={labels.today}
      />

      <PostOptionsModal
        visible={optionsOpen}
        saved={post.savedByMe}
        canDelete={canDelete}
        labels={labels}
        onClose={() => setOptionsOpen(false)}
        onToggleSave={() => {
          setOptionsOpen(false);
          onToggleSave(post);
        }}
        onShare={() => {
          setOptionsOpen(false);
          onShare(post);
        }}
        onReport={() => {
          setOptionsOpen(false);
          onReport(post);
        }}
        onDelete={() => {
          setOptionsOpen(false);
          onDelete(post);
        }}
      />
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
});
