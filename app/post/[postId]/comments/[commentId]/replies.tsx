/**
 * Replies — /post/:postId/comments/:commentId/replies
 *
 * Deep link: esogram://post/123/comments/456/replies
 *
 * The parent comment stays at the top, then every reply, then a composer that
 * already says "Replying to @name". A reply written here is a normal comment
 * with `parentId` set, so the thread on the sheet shows it too.
 *
 * A tap on a name opens that profile; a heart likes the reply or the parent.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import {
  FlatList,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { commentTimeAgo, formatCount } from '@/lib/mockComments';
import { commentById, repliesFor, useCommentStore } from '@/store/commentStore';
import { useCommentThread } from '@/lib/useCommentThread';
import { useProfileStore } from '@/store/profileStore';
import { CommentRow } from '@/components/comments/CommentRow';
import { CommentText } from '@/components/comments/CommentText';
import { CommentComposer } from '@/components/comments/CommentComposer';
import { Notice, useNotice } from '@/components/profile/ui';
import { go, goBack } from '@/utils/navigation';
import { guardRestrictedAction } from '@/lib/restrictedActions';
import { uploadCommentPicture, withPictureToken } from '@/lib/commentMedia';
import { useKeyboardPadding } from '@/lib/hooks/useKeyboardPadding';
import type { PickedMedia } from '@/lib/uploads';

export default function CommentRepliesScreen() {
  const { postId: rawPost, commentId: rawComment } = useLocalSearchParams<{
    postId?: string;
    commentId?: string;
  }>();
  const postId = typeof rawPost === 'string' ? rawPost : '';
  const commentId = typeof rawComment === 'string' ? rawComment : '';
  const theme = useTheme();

  const {
    comments,
    loading: threadLoading,
    error: threadError,
    loaded: threadLoaded,
    reload: reloadThread,
  } = useCommentThread(postId, { enabled: Boolean(postId && commentId) });
  const addComment = useCommentStore((state) => state.addComment);
  const likeComment = useCommentStore((state) => state.likeComment);
  const deleteComment = useCommentStore((state) => state.deleteComment);
  const users = useProfileStore((state) => state.users);
  const me = useProfileStore((state) => state.me);
  const { notice, show } = useNotice();
  // Edge to edge: the window does not shrink for the keyboard, so the
  // KeyboardAvoidingView below lifts the composer above the keys.
  const insets = useSafeAreaInsets();
  const keyboardPad = useKeyboardPadding();

  const [draft, setDraft] = useState('');
  const [replyTargetId, setReplyTargetId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const parent = commentById(comments, commentId);
  const replies = repliesFor(comments, commentId);
  const parentLiked = parent?.likedBy.includes(me) ?? false;

  /** A picked picture goes to R2 first; the reply keeps its public address. */
  const send = async (text: string = draft, photo?: PickedMedia | null) => {
    if (!guardRestrictedAction('comment')) return;
    if (uploading) return;
    let pictureUrl: string | null = null;
    if (photo) {
      setUploading(true);
      const uploaded = await uploadCommentPicture(photo);
      setUploading(false);
      if (!uploaded.ok) {
        show(uploaded.message);
        return;
      }
      pictureUrl = uploaded.url;
    }
    const created = addComment(postId, withPictureToken(text, pictureUrl), replyTargetId ?? commentId);
    if (!created) return;
    setDraft('');
    setReplyTargetId(null);
    show('Reply posted');
  };

  if (!parent) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
        <View style={[styles.header, { borderBottomColor: theme.border }]}>
          <Pressable
            onPress={() => goBack(`/post/${postId}/comments`)}
            style={styles.iconButton}
            accessibilityRole="button"
            accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={24} color={theme.text} />
          </Pressable>
          <Text style={[styles.headerTitle, { color: theme.text }]}>Replies</Text>
          <View style={styles.iconButton} />
        </View>
        <View style={styles.empty}>
          {threadLoading || (!threadLoaded && !threadError) ? (
            <Text style={[styles.emptyText, { color: theme.textMuted }]}>Loading replies…</Text>
          ) : threadError ? (
            <>
              <Text style={[styles.emptyText, { color: theme.textMuted }]}>Couldn&apos;t load replies.</Text>
              <Pressable onPress={reloadThread} accessibilityRole="button">
                <Text style={[styles.emptyText, { color: theme.accent, fontWeight: '700' }]}>Try again</Text>
              </Pressable>
            </>
          ) : (
            <Text style={[styles.emptyText, { color: theme.textMuted }]}>
              This comment was deleted.
            </Text>
          )}
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable
          onPress={() => goBack(`/post/${postId}/comments`)}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Back to comments">
          <Ionicons name="chevron-back" size={24} color={theme.text} />
        </Pressable>
        <View style={styles.headerCenter}>
          <Text style={[styles.headerTitle, { color: theme.text }]}>Replies</Text>
          <Text style={[styles.headerSub, { color: theme.textMuted }]}>
            {replies.length} {replies.length === 1 ? 'reply' : 'replies'}
          </Text>
        </View>
        <View style={styles.iconButton} />
      </View>

      <FlatList
        data={replies}
        keyExtractor={(item) => item.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={[styles.parent, { borderBottomColor: theme.border }]}>
            <View style={styles.parentRow}>
              <Pressable
                onPress={() => go(`/profile/${parent.username}`)}
                accessibilityRole="button"
                accessibilityLabel={`Open ${parent.username}`}>
                <Image source={{ uri: parent.avatarUrl ?? users[parent.username]?.avatar }} style={styles.avatar} />
              </Pressable>
              <View style={styles.parentBody}>
                <Text style={[styles.parentName, { color: theme.text }]}>
                  {parent.username}
                  {parent.pinned ? <Text style={{ color: theme.textMuted }}> · pinned</Text> : null}
                </Text>
                <CommentText text={parent.text} />
                <View style={styles.metaRow}>
                  <Text style={[styles.meta, { color: theme.textMuted }]}>
                    {commentTimeAgo(parent.createdAt)}
                  </Text>
                  <Text style={[styles.meta, { color: theme.textMuted }]}>
                    {formatCount(parent.likedBy.length)} likes
                  </Text>
                </View>
              </View>
              <Pressable
                onPress={() => likeComment(parent.id)}
                style={styles.heart}
                accessibilityRole="button"
                accessibilityLabel={parentLiked ? 'Unlike comment' : 'Like comment'}>
                <Ionicons
                  name={parentLiked ? 'heart' : 'heart-outline'}
                  size={17}
                  color={parentLiked ? theme.danger : theme.textMuted}
                />
              </Pressable>
            </View>
            <Text style={[styles.repliesLabel, { color: theme.textMuted }]}>
              Replies to @{parent.username}
            </Text>
          </View>
        }
        ListEmptyComponent={
          <Text style={[styles.emptyText, { color: theme.textMuted }]}>
            No replies yet. Be the first.
          </Text>
        }
        renderItem={({ item }) => (
          <View style={[styles.replyWrap, { borderLeftColor: theme.border }]}>
            <CommentRow
              comment={item}
              avatar={item.avatarUrl ?? users[item.username]?.avatar}
              myAvatar={users[me]?.avatar}
              liked={item.likedBy.includes(me)}
              replies={[]}
              replyAvatars={{}}
              onLike={() => likeComment(item.id)}
              onReply={() => { setReplyTargetId(item.id); setDraft(`@${item.username} `); }}
              onMenu={() => {
                if (item.username === me) {
                  deleteComment(item.id);
                  show('Reply deleted');
                }
              }}
              onOpenReplies={() => undefined}
              onOpenLikes={() => go(`/comments/${item.id}/likes`)}
              dense
            />
          </View>
        )}
      />

      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ paddingBottom: insets.bottom + keyboardPad }}>
          <CommentComposer
            draft={draft}
            onChange={setDraft}
            onSend={send}
            replyTo={parent.username}
            onCancelReply={() => goBack(`/post/${postId}/comments`)}
          />
        </View>
      </KeyboardAvoidingView>
      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 50,
    paddingHorizontal: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerCenter: { flex: 1, alignItems: 'center' },
  headerTitle: { fontSize: 15, fontWeight: '700' },
  headerSub: { fontSize: 11, marginTop: 1 },
  list: { paddingBottom: 20, flexGrow: 1 },
  parent: { borderBottomWidth: StyleSheet.hairlineWidth, paddingBottom: 10 },
  parentRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingTop: 14 },
  avatar: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#EFEFEF' },
  parentBody: { flex: 1, minWidth: 0 },
  parentName: { fontSize: 13, fontWeight: '700', marginBottom: 2 },
  metaRow: { flexDirection: 'row', gap: 14, marginTop: 4 },
  meta: { fontSize: 11 },
  heart: { width: 30, alignItems: 'center', paddingTop: 2 },
  repliesLabel: { fontSize: 11, fontWeight: '600', paddingHorizontal: 16, paddingTop: 10 },
  replyWrap: { marginLeft: 16, borderLeftWidth: StyleSheet.hairlineWidth },
  empty: { paddingVertical: 48, alignItems: 'center' },
  emptyText: { fontSize: 13, textAlign: 'center', paddingVertical: 16 },
});
