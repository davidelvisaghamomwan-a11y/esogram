/**
 * Reel comments.
 *
 * The same comments the post sheet shows, in the Reels colours. A name opens a
 * profile, the heart likes a comment, and Send writes through
 * `POST /api/reels/:id/comments` (through the store, so it is optimistic).
 */
import { Ionicons } from '@expo/vector-icons';
import {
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
import { useReelComments, useReelsStore } from '@/store/reelsStore';
import { formatCount, reelTimeAgo } from '@/lib/reels';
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
};

/** The input placeholder cycles, as the Reels spec asks. */
const PLACEHOLDERS = [
  'Add a comment…',
  'Start the conversation…',
  'What do you think of this?',
];

export function ReelCommentsSheet({ visible, reelId, totalComments, author, onClose }: Props) {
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
    onClose();
    go(profileRoute(profileForComment(item)));
  };
  const comments = useReelComments(reelId);
  const goneAccounts = useAccountDeleteStore((state) => state.gone);
  const publicStatuses = useSuspendedStore((state) => state.publicStatuses);
  const visibleComments = comments.filter(
    (comment) =>
      !goneAccounts[comment.username] &&
      publicStatuses[comment.username]?.status !== 'suspended'
  );
  const addComment = useReelsStore((state) => state.addComment);
  const commentLikes = useReelsStore((state) => state.commentLikes);
  const toggleCommentLike = useReelsStore((state) => state.toggleCommentLike);
  const showToast = useReelsStore((state) => state.showToast);

  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<string | null>(null);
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
    const items = [...visibleComments];
    if (sort === 'newest') {
      items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    } else {
      items.sort(
        (a, b) =>
          b.likes + (commentLikes[b.id] ? 1 : 0) - (a.likes + (commentLikes[a.id] ? 1 : 0))
      );
    }
    return items;
  }, [commentLikes, sort, visibleComments]);

  const send = () => {
    const body = text.trim();
    if (!body) return;
    if (!guardRestrictedAction('comment')) return;
    addComment(reelId, replyTo ? `@${replyTo} ${body}` : body);
    setText('');
    setReplyTo(null);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.root}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable
          style={styles.backdrop}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close comments"
        />
        <View
          style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 8) + keyboardPad }]}>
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
              {visibleComments.length
                ? `${formatCount(visibleComments.length)} ${visibleComments.length === 1 ? 'comment' : 'comments'}`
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
              <View style={styles.empty}>
                <Text style={styles.emptyTitle}>No comments yet</Text>
                <Text style={styles.emptyBody}>Start the conversation.</Text>
              </View>
            }
            renderItem={({ item }) => (
              <View style={styles.comment}>
                <Pressable
                  onPress={() => openCommentProfile(item)}
                  onPressIn={() => prefetchProfile(profileForComment(item))}
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${item.username}`}>
                  <EsogramAvatar
                    imageUrl={users[item.username]?.avatar}
                    username={item.username}
                    size={32}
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
            ListFooterComponent={
              comments.length > 0 && totalComments > comments.length ? (
                <Text style={styles.footer}>
                  {formatCount(totalComments - comments.length)} more comments on this reel
                </Text>
              ) : null
            }
          />

          {replyTo ? (
            <View style={styles.replyBar}>
              <Text style={styles.replyText} numberOfLines={1}>
                Replying to @{replyTo}
              </Text>
              <Pressable
                onPress={() => setReplyTo(null)}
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
    maxHeight: '56%',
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
  // Content-sized: a short thread keeps a short sheet.
  list: { flex: 1, minHeight: 120, maxHeight: 380 },
  comment: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingVertical: 9 },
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
