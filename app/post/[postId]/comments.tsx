/**
 * Comments — /post/:postId/comments
 *
 * Deep link: instaclone://post/123/comments
 *
 * The sheet and this screen share the same store, so a comment sent from a post
 * appears here and a comment sent here shows under the post at once. Names open
 * the profile, the heart likes a comment, and Send posts to
 * POST /api/posts/:id/comments through `store/feedStore.ts`.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  FlatList,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { usePost, usePostComments, useFeedStore } from '@/store/feedStore';
import { useProfileStore } from '@/store/profileStore';
import { goBack, go } from '@/utils/navigation';

export default function PostCommentsScreen() {
  const { postId: raw } = useLocalSearchParams<{ postId?: string }>();
  const postId = typeof raw === 'string' ? raw : '';
  const theme = useTheme();
  const { contentMax, safeBottom } = useLayout();

  const post = usePost(postId);
  const comments = usePostComments(postId);
  const addComment = useFeedStore((state) => state.addComment);
  const commentLikes = useFeedStore((state) => state.commentLikes);
  const toggleCommentLike = useFeedStore((state) => state.toggleCommentLike);
  const users = useProfileStore((state) => state.users);
  const me = useProfileStore((state) => state.me);

  const [draft, setDraft] = useState('');
  const author = post ? users[post.author.username] : undefined;

  const title = useMemo(
    () => (comments.length ? `${comments.length} comments` : 'Comments'),
    [comments.length]
  );

  const send = () => {
    const text = draft.trim();
    if (!text) return;
    addComment(postId, text);
    setDraft('');
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <KeyboardAvoidingView
        style={styles.screen}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={[styles.header, { borderBottomColor: theme.border }]}>
          <Pressable
            onPress={() => goBack(`/post/${postId}`)}
            style={styles.iconButton}
            accessibilityRole="button"
            accessibilityLabel="Back">
            <Image
              source={require('@/assets/images/arrow-left.png')}
              style={[styles.headerIcon, { tintColor: theme.text }]}
            />
          </Pressable>
          <View style={styles.headerCenter}>
            <Text style={[styles.headerTitle, { color: theme.text }]}>Comments</Text>
            <Text style={[styles.headerSub, { color: theme.textMuted }]}>{title}</Text>
          </View>
          <Pressable
            onPress={() => go(`/post/${postId}/likes`)}
            style={styles.iconButton}
            accessibilityRole="button"
            accessibilityLabel="Likes">
            <Ionicons name="heart-outline" size={22} color={theme.text} />
          </Pressable>
        </View>

        <FlatList
          data={comments}
          keyExtractor={(item) => item.id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            styles.list,
            { width: '100%', maxWidth: contentMax, alignSelf: 'center' },
          ]}
          ListHeaderComponent={
            post ? (
              <View style={[styles.postLine, { borderBottomColor: theme.border }]}>
                <Image source={{ uri: author?.avatar }} style={styles.postAvatar} />
                <Text style={[styles.postText, { color: theme.text }]} numberOfLines={2}>
                  <Text style={styles.bold}>{post.author.username} </Text>
                  {post.caption}
                </Text>
              </View>
            ) : null
          }
          ListEmptyComponent={
            <View style={styles.empty}>
              <Text style={[styles.emptyTitle, { color: theme.text }]}>No comments yet</Text>
              <Text style={[styles.emptyBody, { color: theme.textMuted }]}>
                Start the conversation.
              </Text>
            </View>
          }
          renderItem={({ item }) => (
            <View style={styles.comment}>
              <Pressable
                onPress={() => go(`/profile/${item.username}`)}
                accessibilityRole="button"
                accessibilityLabel={`Open ${item.username}`}>
                <Image source={{ uri: users[item.username]?.avatar }} style={styles.avatar} />
              </Pressable>
              <View style={styles.commentBody}>
                <Text style={[styles.commentText, { color: theme.text }]}>
                  <Text
                    style={styles.bold}
                    onPress={() => go(`/profile/${item.username}`)}
                    suppressHighlighting>
                    {item.username}{' '}
                  </Text>
                  {item.text}
                </Text>
                <View style={styles.metaRow}>
                  <Text style={[styles.meta, { color: theme.textMuted }]}>
                    {timeAgo(item.createdAt)}
                  </Text>
                  <Text style={[styles.meta, { color: theme.textMuted }]}>Reply</Text>
                </View>
              </View>
              <Pressable
                onPress={() => toggleCommentLike(item.id)}
                style={styles.heart}
                accessibilityRole="button"
                accessibilityLabel={commentLikes[item.id] ? 'Unlike comment' : 'Like comment'}>
                <Ionicons
                  name={commentLikes[item.id] ? 'heart' : 'heart-outline'}
                  size={15}
                  color={commentLikes[item.id] ? theme.danger : theme.textMuted}
                />
              </Pressable>
            </View>
          )}
        />

        <View
          style={[
            styles.composer,
            {
              borderTopColor: theme.border,
              backgroundColor: theme.background,
              paddingBottom: Math.max(safeBottom, 10),
              maxWidth: contentMax,
              width: '100%',
              alignSelf: 'center',
            },
          ]}>
          <Image source={{ uri: users[me]?.avatar }} style={styles.avatar} />
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder="Add a comment…"
            placeholderTextColor={theme.textMuted}
            style={[styles.input, { color: theme.text, backgroundColor: theme.input }]}
            onSubmitEditing={send}
            returnKeyType="send"
            accessibilityLabel="Comment text"
          />
          <Pressable
            onPress={send}
            disabled={!draft.trim()}
            style={styles.sendButton}
            accessibilityRole="button"
            accessibilityLabel="Post comment">
            <Text style={[styles.send, { color: draft.trim() ? theme.accent : theme.textMuted }]}>
              Post
            </Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function timeAgo(iso: string): string {
  const minutes = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 60_000));
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 4,
    paddingVertical: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  headerIcon: { width: 22, height: 22, resizeMode: 'contain' },
  headerCenter: { flex: 1, alignItems: 'center' },
  headerTitle: { fontSize: 15, fontWeight: '700' },
  headerSub: { fontSize: 11, marginTop: 1 },
  list: { paddingBottom: 20, flexGrow: 1 },
  postLine: {
    flexDirection: 'row',
    gap: 10,
    padding: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  postAvatar: { width: 32, height: 32, borderRadius: 16, backgroundColor: '#EFEFEF' },
  postText: { flex: 1, fontSize: 13, lineHeight: 18 },
  empty: { alignItems: 'center', paddingVertical: 44, gap: 6 },
  emptyTitle: { fontSize: 16, fontWeight: '700' },
  emptyBody: { fontSize: 13 },
  comment: { flexDirection: 'row', gap: 10, paddingHorizontal: 14, paddingVertical: 9 },
  avatar: { width: 32, height: 32, borderRadius: 16, backgroundColor: '#EFEFEF' },
  commentBody: { flex: 1 },
  commentText: { fontSize: 13, lineHeight: 18 },
  bold: { fontWeight: '700' },
  metaRow: { flexDirection: 'row', gap: 14, marginTop: 4 },
  meta: { fontSize: 11 },
  heart: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  composer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  input: {
    flex: 1,
    minHeight: 40,
    maxHeight: 110,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
    fontSize: 14,
  },
  sendButton: { minWidth: 48, minHeight: 40, alignItems: 'center', justifyContent: 'center' },
  send: { fontSize: 14, fontWeight: '700' },
});
