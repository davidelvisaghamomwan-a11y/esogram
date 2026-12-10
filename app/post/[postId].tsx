/**
 * Post detail — /post/:postId
 *
 * Deep link: instaclone://post/123
 *            https://instaclone.app/post/123
 *
 * Every element is a link: username -> profile, location -> explore location,
 * #hashtag -> hashtag page, tagged people -> their profile, comments -> the
 * comment sheet (where commenter names open profiles), share -> deep link.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useProfileStore } from '@/store/profileStore';
import { buildPostShare } from '@/components/profile/share';
import { CaptionText } from '@/components/profile/CaptionText';
import { LikeAnimation } from '@/components/posts/LikeAnimation';
import { CommentsSheet } from '@/components/profile/CommentsSheet';
import { ListRow, Notice, ScreenHeader, Sheet, useNotice } from '@/components/profile/ui';
import { go } from '@/utils/navigation';

export default function PostDetailScreen() {
  const { postId: rawId, from } = useLocalSearchParams<{ postId?: string; from?: string }>();
  const postId = typeof rawId === 'string' ? rawId : '';
  // Explore opens a post with ?from=explore, so the header names the way back.
  const source = from === 'explore' ? 'From Explore' : undefined;
  const theme = useTheme();
  const { width, gutter } = useLayout();
  const posts = useProfileStore((state) => state.posts);
  const users = useProfileStore((state) => state.users);
  const comments = useProfileStore((state) => state.comments);
  const likedPosts = useProfileStore((state) => state.likedPosts);
  const savedPostIds = useProfileStore((state) => state.savedPostIds);
  const toggleLikePost = useProfileStore((state) => state.toggleLikePost);
  const toggleSave = useProfileStore((state) => state.toggleSave);
  const { notice, show } = useNotice();

  const post = useMemo(() => posts.find((item) => item.id === postId), [posts, postId]);
  const author = post ? users[post.username] : undefined;
  const liked = Boolean(likedPosts[postId]);
  const saved = savedPostIds.includes(postId);
  const commentCount = (comments[postId] ?? []).length;

  const [commentsOpen, setCommentsOpen] = useState(false);
  const [tagsOpen, setTagsOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [burst, setBurst] = useState(0);
  const lastTap = useRef(0);
  const tapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (tapTimer.current) clearTimeout(tapTimer.current);
    },
    [],
  );

  if (!post || !author) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
        <ScreenHeader title="Post" subtitle={source} />
        <View style={styles.missing}>
          <Text style={[styles.missingText, { color: theme.textMuted }]}>
            This post is not available.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  const mediaSize = Math.min(width, 640);

  /**
   * One tap shows the tagged people, two taps like the post. The single tap
   * waits 260ms so a double tap never flashes the tag chips first.
   */
  const onMediaPress = () => {
    const now = Date.now();
    if (now - lastTap.current < 280) {
      if (tapTimer.current) {
        clearTimeout(tapTimer.current);
        tapTimer.current = null;
      }
      lastTap.current = 0;
      if (!liked) toggleLikePost(post.id);
      setBurst((value) => value + 1);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      return;
    }
    lastTap.current = now;
    tapTimer.current = setTimeout(() => {
      tapTimer.current = null;
      setTagsOpen((value) => !value);
    }, 260);
  };

  const share = async () => {
    try {
      await Share.share({ message: buildPostShare(post.id) });
    } catch {
      show('Could not open the share sheet.');
    }
  };

  const copyLink = async () => {
    await Clipboard.setStringAsync(buildPostShare(post.id).split('\n')[1]);
    setMoreOpen(false);
    show('Link copied');
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <ScreenHeader
        title="Post"
        subtitle={source}
        right={
          <Pressable onPress={() => setMoreOpen(true)} style={styles.headerButton} accessibilityRole="button" accessibilityLabel="More">
            <Ionicons name="ellipsis-horizontal" size={22} color={theme.text} />
          </Pressable>
        }
      />

      <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
        {/* Author */}
        <Pressable
          onPress={() => go(`/profile/${author.username}`)}
          style={styles.authorRow}
          accessibilityRole="button"
          accessibilityLabel={`Open ${author.username} profile`}>
          <Image source={{ uri: author.avatar }} style={styles.avatar} />
          <View style={{ flex: 1 }}>
            <View style={styles.authorNameRow}>
              <Text style={[styles.authorName, { color: theme.text }]}>{author.username}</Text>
              {author.isVerified ? <Ionicons name="checkmark-circle" size={14} color={theme.accent} /> : null}
            </View>
            {post.locationName ? (
              <Text style={[styles.location, { color: theme.textMuted }]} numberOfLines={1}>
                {post.locationName}
              </Text>
            ) : null}
          </View>
          <Ionicons name="ellipsis-horizontal" size={20} color={theme.text} />
        </Pressable>

        {/* Photo + tagged people */}
        <Pressable
          onPress={onMediaPress}
          style={{ width: mediaSize, height: mediaSize, alignSelf: 'center' }}
          accessibilityRole="button"
          accessibilityLabel="Post photo. Double tap to like, tap to show tagged people">
          <Image source={{ uri: post.image }} style={styles.media} />
          <LikeAnimation trigger={burst} />
          {tagsOpen
            ? post.tagged.map((tag, index) => (
                <Pressable
                  key={tag}
                  onPress={() => go(`/profile/${tag}`)}
                  style={[
                    styles.tagChip,
                    {
                      left: 24 + (index % 2) * 110,
                      top: 40 + Math.floor(index / 2) * 52,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${tag} profile`}>
                  <Image source={{ uri: users[tag]?.avatar }} style={styles.tagAvatar} />
                  <Text style={styles.tagText} numberOfLines={1}>
                    {tag}
                  </Text>
                </Pressable>
              ))
            : null}
          {post.tagged.length > 0 ? (
            <View style={styles.tagHint}>
              <Ionicons name="pricetag-outline" size={14} color="#FFFFFF" />
              <Text style={styles.tagHintText}>{post.tagged.length}</Text>
            </View>
          ) : null}
        </Pressable>

        {/* Actions */}
        <View style={styles.actions}>
          <View style={styles.actionsLeft}>
            <Pressable
              onPress={() => toggleLikePost(post.id)}
              style={styles.iconButton}
              accessibilityRole="button"
              accessibilityLabel={liked ? 'Unlike' : 'Like'}>
              <Ionicons name={liked ? 'heart' : 'heart-outline'} size={26} color={liked ? '#FF3040' : theme.text} />
            </Pressable>
            <Pressable
              onPress={() => setCommentsOpen(true)}
              style={styles.iconButton}
              accessibilityRole="button"
              accessibilityLabel="Open comments">
              <Ionicons name="chatbubble-outline" size={25} color={theme.text} />
            </Pressable>
            <Pressable onPress={() => go(`/post/${post.id}/share`)} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Share post">
              <Ionicons name="paper-plane-outline" size={25} color={theme.text} />
            </Pressable>
          </View>
          <Pressable
            onPress={() => {
              toggleSave(post.id);
              show(saved ? 'Removed from saved' : 'Saved');
            }}
            style={styles.iconButton}
            accessibilityRole="button"
            accessibilityLabel={saved ? 'Unsave post' : 'Save post'}>
            <Ionicons name={saved ? 'bookmark' : 'bookmark-outline'} size={25} color={theme.text} />
          </Pressable>
        </View>

        <View style={{ paddingHorizontal: gutter }}>
          <Text style={[styles.likes, { color: theme.text }]} onPress={() => go(`/post/${post.id}/likes`)}>
            {post.likes} likes
          </Text>
          <CaptionText
            caption={`${author.username} ${post.caption}`}
            style={[styles.caption, { color: theme.text }]}
          />
          <Pressable onPress={() => setCommentsOpen(true)} accessibilityRole="button">
            <Text style={[styles.comments, { color: theme.textMuted }]}>
              {commentCount === 0 ? 'Add a comment…' : `View all ${commentCount} comments`}
            </Text>
          </Pressable>
          {post.locationName ? (
            <Pressable
              onPress={() => go(`/explore/location/${post.locationId}`)}
              style={styles.locationRow}
              accessibilityRole="button"
              accessibilityLabel={`Open ${post.locationName}`}>
              <Ionicons name="location-outline" size={14} color={theme.text} />
              <Text style={[styles.locationLink, { color: theme.text }]}>{post.locationName}</Text>
            </Pressable>
          ) : null}
          <Text style={[styles.date, { color: theme.textMuted }]}>
            {new Date(post.createdAt).toLocaleDateString(undefined, {
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })}
          </Text>
        </View>
      </ScrollView>

      <CommentsSheet visible={commentsOpen} postId={post.id} onClose={() => setCommentsOpen(false)} />

      <Sheet visible={moreOpen} onClose={() => setMoreOpen(false)} title="Post options">
        <ListRow
          title="Copy link"
          icon="link-outline"
          onPress={() => {
            void copyLink();
          }}
        />
        <ListRow
          title="Share to…"
          icon="share-outline"
          onPress={() => {
            setMoreOpen(false);
            void share();
          }}
        />
        <ListRow
          title="Report"
          icon="flag-outline"
          onPress={() => {
            setMoreOpen(false);
            go(`/post/${post.id}/report`);
          }}
        />
        <ListRow
          title="Open author profile"
          icon="person-outline"
          onPress={() => {
            setMoreOpen(false);
            go(`/profile/${author.username}`);
          }}
        />
      </Sheet>

      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  headerButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 8 },
  avatar: { width: 34, height: 34, borderRadius: 17 },
  authorNameRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  authorName: { fontSize: 14, fontWeight: '700' },
  location: { fontSize: 11, marginTop: 1 },
  media: { width: '100%', height: '100%', backgroundColor: '#EFEFEF' },
  tagChip: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 16,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    paddingHorizontal: 8,
    paddingVertical: 5,
    maxWidth: 140,
  },
  tagAvatar: { width: 20, height: 20, borderRadius: 10 },
  tagText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
  tagHint: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  tagHintText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 6 },
  actionsLeft: { flexDirection: 'row', alignItems: 'center' },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  likes: { fontSize: 14, fontWeight: '700' },
  caption: { fontSize: 14, lineHeight: 19, marginTop: 4 },
  comments: { fontSize: 13, marginTop: 8 },
  locationRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 8 },
  locationLink: { fontSize: 13, fontWeight: '600' },
  date: { fontSize: 11, marginTop: 8 },
  missing: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  missingText: { fontSize: 15 },
});
