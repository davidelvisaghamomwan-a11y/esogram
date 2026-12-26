/**
 * Reel comments.
 *
 * The same comments the post sheet shows, in the Reels colours. A name opens a
 * profile, the heart likes a comment, and Send writes through
 * `POST /api/reels/:id/comments` (through the store, so it is optimistic).
 */
import { Ionicons } from '@expo/vector-icons';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useKeyboardPadding } from '@/lib/hooks/useKeyboardPadding';
import { useEffect, useMemo, useState } from 'react';
import { useProfileStore } from '@/store/profileStore';
import { useAccountDeleteStore } from '@/store/accountDeleteStore';
import { useSuspendedStore } from '@/store/suspendedStore';
import { useReelsStore } from '@/store/reelsStore';
import { useCommentStore } from '@/store/commentStore';
import { useCommentThread } from '@/lib/useCommentThread';
import { formatCount, reelTimeAgo, type ReelComment } from '@/lib/reels';
import { guardRestrictedAction } from '@/lib/restrictedActions';
import { go } from '@/utils/navigation';
import { VerifiedInline } from '@/components/verified/VerifiedBadge';
import { EsogramAvatar } from '@/components/EsogramAvatar';
import { fonts2026 } from '@/src/theme/fonts2026';
import { partialProfileFromAuthor, profileRoute, usePrefetchProfile } from '@/lib/profileQueries';

type Props = {
  visible: boolean;
  reelId: string;
  totalComments: number;
  /** The reel's author, so their comments carry the Author badge. */
  author?: string;
  onClose: () => void;
  /** Profile viewer: commenter names stay on the same reel. */
  lockProfiles?: boolean;
};

/** The input placeholder cycles, as the Reels spec asks. */
const PLACEHOLDERS = [
  'Add a comment…',
  'Start the conversation…',
  'What do you think of this?',
];

export function ReelCommentsSheet({ visible, reelId, totalComments, author, onClose, lockProfiles = false }: Props) {
  const insets = useSafeAreaInsets();
  // Android adds the keyboard height itself; iOS uses KeyboardAvoidingView.
  const keyboardPad = useKeyboardPadding();
  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const prefetchProfile = usePrefetchProfile();
  const profileForComment = (item: { username: string; isVerified?: boolean; userId?: string }) => {
    const user = users[item.username];
    return partialProfileFromAuthor({
      userId: item.userId ?? user?.id,
      username: item.username,
      displayName: user?.displayName,
      avatar: user?.avatar,
      isVerified: item.isVerified ?? user?.isVerified,
    });
  };
  const openCommentProfile = (item: { username: string; isVerified?: boolean; userId?: string }) => {
    if (lockProfiles) return;
    onClose();
    go(profileRoute(profileForComment(item)));
  };
  // Same canonical comments table as the post sheet and the reel counter.
  const {
    comments: threadComments,
    loading: commentsLoading,
    error: commentsError,
    loaded: commentsLoaded,
    total: threadTotal,
    reload: reloadComments,
  } = useCommentThread(reelId, { enabled: visible, resource: 'reels', expectedComments: totalComments > 0 });
  const comments = useMemo<ReelComment[]>(() =>
    threadComments.map((comment) => ({
      id: comment.id,
      username: comment.username,
      userId: comment.userId,
      text: comment.text,
      createdAt: comment.createdAt,
      isVerified: comment.isVerified,
      parentId: comment.parentId,
      ...(comment.displayName ? { displayName: comment.displayName } : {}),
      ...(comment.avatarUrl ? { avatarUrl: comment.avatarUrl } : {}),
      likes: 0,
    })),
    [threadComments]
  );
  const knownTotal = Math.max(threadTotal, totalComments);
  const goneAccounts = useAccountDeleteStore((state) => state.gone);
  const publicStatuses = useSuspendedStore((state) => state.publicStatuses);
  const visibleComments = comments.filter(
    (comment) =>
      !goneAccounts[comment.username] &&
      publicStatuses[comment.username]?.status !== 'suspended'
  );
  const addComment = useCommentStore((state) => state.addComment);
  const commentLikes = useReelsStore((state) => state.commentLikes);
  const toggleCommentLike = useReelsStore((state) => state.toggleCommentLike);
  const showToast = useReelsStore((state) => state.showToast);

  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [replyToId, setReplyToId] = useState<string | null>(null);
  // Top comments first, or the newest first.
  const [sort, setSort] = useState<'top' | 'newest'>('top');
  const [placeholderIndex, setPlaceholderIndex] = useState(0);

  // The spec cycles the placeholder; only while the field is empty.
  useEffect(() => {
    if (!visible || text) return;
    const timer = setInterval(
      () => setPlaceholderIndex((index) => (index + 1) % PLACEHOLDERS.length),
      3500
    );
    return () => clearInterval(timer);
  }, [visible, text]);

  const sorted = useMemo(() => {
    type ThreadRow = ReelComment & { depth?: number };
    const ids = new Set(visibleComments.map((comment) => comment.id));
    const tops = visibleComments.filter(
      (comment) => !comment.parentId || !ids.has(comment.parentId)
    );
    if (sort === 'newest') {
      tops.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    } else {
      tops.sort(
        (a, b) =>
          b.likes + (commentLikes[b.id] ? 1 : 0) - (a.likes + (commentLikes[a.id] ? 1 : 0))
      );
    }
    const out: ThreadRow[] = [];
    const seen = new Set<string>();
    for (const top of tops) {
      if (seen.has(top.id)) continue;
      seen.add(top.id);
      out.push(top);
      const replies = visibleComments
        .filter((comment) => comment.parentId === top.id)
        .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
      for (const reply of replies) {
        if (seen.has(reply.id)) continue;
        seen.add(reply.id);
        out.push({ ...reply, depth: 1 });
      }
    }
    return out;
  }, [commentLikes, sort, visibleComments]);

  const send = () => {
    const body = text.trim();
    if (!body) return;
    if (!guardRestrictedAction('comment')) return;
    addComment(
      reelId,
      replyTo ? `@${replyTo} ${body}` : body,
      replyToId,
      undefined,
      'reels'
    );
    setText('');
    setReplyTo(null);
    setReplyToId(null);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        // The keyboard padding lifts the whole sheet, not just its contents.
        style={[styles.root, { paddingBottom: keyboardPad }]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable
          style={styles.backdrop}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close comments"
        />
        <View
          style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 8) }]}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <Pressable
              onPress={onClose}
              style={styles.headerButton}
              accessibilityRole="button"
              accessibilityLabel="Close">
              <Ionicons name="close" size={22} color="#FFFFFF" />
            </Pressable>
            <Text style={styles.title} numberOfLines={1}>
              {knownTotal
                ? `${formatCount(knownTotal)} ${knownTotal === 1 ? 'comment' : 'comments'}`
                : 'Comments'}
            </Text>
            <Pressable
              onPress={() => setSort((current) => (current === 'top' ? 'newest' : 'top'))}
              style={styles.headerButton}
              accessibilityRole="button"
              accessibilityLabel={`Sort comments. Now: ${sort === 'top' ? 'Top comments' : 'Newest first'}`}>
              <Ionicons name="swap-vertical" size={18} color="#FFFFFF" />
              <Text style={styles.sortText}>{sort === 'top' ? 'Top' : 'Newest'}</Text>
            </Pressable>
          </View>

          <FlatList
            data={sorted}
            keyExtractor={(item) => item.id}
            style={styles.list}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={
              commentsLoading || (!commentsLoaded && !commentsError) ? (
                <View style={styles.empty}>
                  <ActivityIndicator color="#D3D3D3" />
                  <Text style={styles.emptyBody}>Loading comments…</Text>
                </View>
              ) : commentsError ? (
                <View style={styles.empty}>
                  <Text style={styles.emptyTitle}>Couldn&apos;t load comments</Text>
                  <Text style={styles.emptyBody}>Check your connection and try again.</Text>
                  <Pressable
                    onPress={reloadComments}
                    accessibilityRole="button"
                    accessibilityLabel="Try loading comments again">
                    <Text style={[styles.emptyBody, { color: '#0095F6', fontWeight: '700' }]}>
                      Try again
                    </Text>
                  </Pressable>
                </View>
              ) : knownTotal > 0 ? (
                <View style={styles.empty}>
                  <Text style={styles.emptyTitle}>Comments could not be shown</Text>
                  <Text style={styles.emptyBody}>
                    {knownTotal} {knownTotal === 1 ? 'comment exists' : 'comments exist'} on this reel.
                  </Text>
                  <Pressable
                    onPress={reloadComments}
                    accessibilityRole="button"
                    accessibilityLabel="Refresh comments">
                    <Text style={[styles.emptyBody, { color: '#0095F6', fontWeight: '700' }]}>
                      Refresh
                    </Text>
                  </Pressable>
                </View>
              ) : (
                <View style={styles.empty}>
                  <Text style={styles.emptyTitle}>No comments yet</Text>
                  <Text style={styles.emptyBody}>Start the conversation.</Text>
                </View>
              )
            }
            renderItem={({ item }) => (
              <View style={[styles.comment, item.depth ? styles.replyRow : null]}>
                <Pressable
                  onPress={() => openCommentProfile(item)}
                  onPressIn={() => prefetchProfile(profileForComment(item))}
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${item.username}`}>
                  <EsogramAvatar
                    imageUrl={item.avatarUrl ?? users[item.username]?.avatar}
                    username={item.username}
                    size={item.depth ? 26 : 32}
                  />
                </Pressable>
                <View style={styles.body}>
                  {item.pinned || item.username === author ? (
                    <View style={styles.badges}>
                      {item.pinned ? (
                        <View style={styles.badge}>
                          <Ionicons name="pin" size={9} color="#FFFFFF" />
                          <Text style={styles.badgeText}>Pinned</Text>
                        </View>
                      ) : null}
                      {item.username === author ? (
                        <View style={styles.badge}>
                          <Text style={styles.badgeText}>Author</Text>
                        </View>
                      ) : null}
                    </View>
                  ) : null}
                  <Text style={styles.text}>
                    <Text
                      style={styles.bold}
                      suppressHighlighting
                      onPress={() => openCommentProfile(item)}
                      onPressIn={() => prefetchProfile(profileForComment(item))}>
                      {item.username}
                    </Text>
                    <VerifiedInline
                      username={item.username}
                      isVerified={Boolean(users[item.username]?.isVerified || item.isVerified)}
                      size={12}
                    />{' '}
                    {item.text}
                  </Text>
                  <View style={styles.metaRow}>
                    <Text style={styles.meta}>{reelTimeAgo(item.createdAt)}</Text>
                    <Pressable
                      onPress={() => {
                        setReplyTo(item.username);
                        setReplyToId(item.id);
                        showToast(`Replying to ${item.username}`);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Reply to ${item.username}`}>
                      <Text style={styles.meta}>Reply</Text>
                    </Pressable>
                  </View>
                </View>
                <Pressable
                  onPress={() => toggleCommentLike(item.id)}
                  style={styles.heart}
                  accessibilityRole="button"
                  accessibilityLabel={commentLikes[item.id] ? 'Unlike comment' : 'Like comment'}>
                  <Ionicons
                    name={commentLikes[item.id] ? 'heart' : 'heart-outline'}
                    size={16}
                    color={commentLikes[item.id] ? '#FF3040' : '#D3D3D3'}
                  />
                </Pressable>
              </View>
            )}
          />

          {replyTo ? (
            <View style={styles.replyBar}>
              <Text style={styles.replyText} numberOfLines={1}>
                Replying to @{replyTo}
              </Text>
              <Pressable
                onPress={() => {
                  setReplyTo(null);
                  setReplyToId(null);
                }}
                accessibilityRole="button"
                accessibilityLabel="Cancel reply">
                <Ionicons name="close" size={16} color="#D3D3D3" />
              </Pressable>
            </View>
          ) : null}

          <View style={styles.composer}>
            <EsogramAvatar imageUrl={users[me]?.avatar} username={me} size={32} />
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder={PLACEHOLDERS[placeholderIndex]}
              placeholderTextColor="#737373"
              style={styles.input}
              onSubmitEditing={send}
              returnKeyType="send"
              accessibilityLabel="Comment text"
            />
            <Pressable
              onPress={send}
              disabled={!text.trim()}
              accessibilityRole="button"
              accessibilityLabel="Post comment">
              <Text style={[styles.send, { color: text.trim() ? '#0095F6' : '#737373' }]}>
                Post
              </Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: {
    height: '74%',
    backgroundColor: '#121212',
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: '#262626',
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#3C3C3C',
    marginTop: 8,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    paddingHorizontal: 4,
  },
  title: { flex: 1, color: '#FFFFFF', fontFamily: fonts2026.sansBold, fontSize: 15, textAlign: 'center' },
  headerButton: {
    minWidth: 48,
    minHeight: 44,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 4,
  },
  sortText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
  list: { flex: 1, minHeight: 0 },
  comment: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingVertical: 9 },
  replyRow: { marginLeft: 34, paddingLeft: 12, borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: '#2A2A2A' },
  avatar: { width: 32, height: 32, borderRadius: 16, backgroundColor: '#262626' },
  body: { flex: 1 },
  badges: { flexDirection: 'row', gap: 6, marginBottom: 3 },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderRadius: 9,
    backgroundColor: '#262626',
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  badgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '700' },
  text: { color: '#FFFFFF', fontSize: 13, lineHeight: 18 },
  bold: { fontWeight: '700' },
  metaRow: { flexDirection: 'row', gap: 14, marginTop: 4 },
  meta: { color: '#D3D3D3', fontSize: 12 },
  heart: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  footer: { color: '#737373', fontSize: 12, textAlign: 'center', paddingVertical: 14 },
  empty: { alignItems: 'center', paddingVertical: 48, gap: 6 },
  emptyTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  emptyBody: { color: '#D3D3D3', fontSize: 13 },
  replyBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#262626',
  },
  replyText: { flex: 1, color: '#D3D3D3', fontSize: 12 },
  composer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#262626',
  },
  input: { flex: 1, minHeight: 40, color: '#FFFFFF', fontSize: 14 },
  send: { fontSize: 14, fontWeight: '700' },
});
