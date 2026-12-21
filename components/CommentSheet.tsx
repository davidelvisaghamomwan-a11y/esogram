/**
 * The comments sheet for a post or a reel.
 *
 * Why a sheet: the post stays visible behind it, and the list can scroll
 * without leaving the photo. The same component is used three ways:
 *
 *   1. as a modal sheet on a feed post (`visible` + `onClose`);
 *   2. inline on `/post/:postId/comments`, under the post;
 *   3. inline on a reel through the reel screen's own sheet.
 *
 * Every row is `CommentRow`: avatar, name, text, time, Reply, heart. Pinned
 * comments are first, replies are indented with a "View all N replies" link,
 * and the 3-dot menu offers Report, Delete, Pin, Copy and Hide as the rules
 * allow. Blocked words from Settings are filtered before the list renders.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import {
  commentById,
  countFor,
  repliesFor,
  topLevelFor,
  useCommentStore,
} from '@/store/commentStore';
import { useProfileStore } from '@/store/profileStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useAccountDeleteStore } from '@/store/accountDeleteStore';
import { useSuspendedStore } from '@/store/suspendedStore';
import type { Comment, CommentSort } from '@/lib/mockComments';
import { hasBlockedWord } from '@/lib/mockComments';
import { CommentRow } from '@/components/comments/CommentRow';
import { CommentText } from '@/components/comments/CommentText';
import { CommentComposer } from '@/components/comments/CommentComposer';
import { Sheet, Notice, useNotice } from '@/components/profile/ui';
import { BlockConfirmSheet } from '@/components/BlockConfirmSheet';
import { GiftSheet } from '@/components/gift/GiftSheet';
import { uploadCommentPicture, withPictureToken } from '@/lib/commentMedia';
import { useKeyboardPadding } from '@/lib/hooks/useKeyboardPadding';
import type { FeedComment } from '@/lib/feed';
import { useCommentThread } from '@/lib/useCommentThread';
import type { PickedMedia } from '@/lib/uploads';
import { go } from '@/utils/navigation';
import { confirm } from '@/utils/confirm';
import { guardRestrictedAction } from '@/lib/restrictedActions';

export function CommentSheet({
  postId,
  postAuthor,
  visible = true,
  onClose,
  inline = false,
  commentCount,
  fallbackComments,
  highlightCommentId,
}: {
  postId: string;
  /** Owner of the post: only they can pin and open the comment settings. */
  postAuthor?: string;
  visible?: boolean;
  onClose?: () => void;
  inline?: boolean;
  /** Total already shown on the feed/post; never show an empty sheet under it. */
  commentCount?: number;
  /** Feed rows shown while the canonical comment fetch is in flight. */
  fallbackComments?: FeedComment[];
  /** Triggering comment from a notification; its reply and root stay highlighted. */
  highlightCommentId?: string;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const blockedWords = useSettingsStore((state) => state.commentKeywords);
  const blockedUsers = useProfileStore((state) => state.blocked);
  const goneAccounts = useAccountDeleteStore((state) => state.gone);
  const publicStatuses = useSuspendedStore((state) => state.publicStatuses);
  const globalHideOffensive = useSettingsStore((state) => state.hideOffensiveComments);

  const addComment = useCommentStore((state) => state.addComment);
  const likeComment = useCommentStore((state) => state.likeComment);
  const deleteComment = useCommentStore((state) => state.deleteComment);
  const pinComment = useCommentStore((state) => state.pinComment);
  const hideComment = useCommentStore((state) => state.hideComment);
  const settingsMap = useCommentStore((state) => state.settings);
  const settings = settingsMap[postId] ?? {
    disabled: false,
    allowFrom: 'everyone' as const,
    hideOffensive: globalHideOffensive,
    filterReported: true,
  };

  /*
   * The app draws edge to edge, so the window does not shrink for the keyboard.
   * `KeyboardAvoidingView` below lifts the whole sheet by the keyboard height,
   * which keeps the field above the keys in the sheet and on the screen.
   */
  const bottomPad = Math.max(insets.bottom, 8);
  // Android adds the keyboard height itself; iOS uses KeyboardAvoidingView.
  const keyboardPad = useKeyboardPadding();
  const { notice, show } = useNotice();
  const [sort, setSort] = useState<CommentSort>('top');
  // The canonical Worker comments (AI and human together), hydrated with
  // profile rows and synced back to the feed preview.
  const {
    comments: allComments,
    loading: commentsLoading,
    error: commentsError,
    loaded: commentsLoaded,
    total: threadTotal,
    reload: reloadComments,
  } = useCommentThread(postId, { enabled: Boolean(visible && postId), fallbackComments });
  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<Comment | null>(null);
  const [menuFor, setMenuFor] = useState<Comment | null>(null);
  const [sortOpen, setSortOpen] = useState(false);
  const [giftOpen, setGiftOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [blockTarget, setBlockTarget] = useState<string | null>(null);

  const isPostOwner = postAuthor === me;
  const total = Math.max(countFor(allComments, postId), threadTotal, commentCount ?? 0);
  const knownCount = total;

  const { rows, hiddenByFilter } = useMemo(() => {
    const top = topLevelFor(allComments, postId, sort);
    const hideOffensive = settings.hideOffensive || globalHideOffensive;
    const kept: Comment[] = [];
    let hidden = 0;
    for (const row of top) {
      // A blocked author disappears from the thread, old comment or new.
      if (blockedUsers.includes(row.username)) {
        hidden += 1;
        continue;
      }
      // A deactivated/deleted author's comments are hidden too. Reactivation
      // puts them back because the rows were never removed.
      if (goneAccounts[row.username] || publicStatuses[row.username]?.status === 'suspended') {
        hidden += 1;
        continue;
      }
      if (settings.filterReported && row.reported) {
        hidden += 1;
        continue;
      }
      if (hideOffensive && hasBlockedWord(row.text, blockedWords)) {
        hidden += 1;
        continue;
      }
      kept.push(row);
    }
    return { rows: kept, hiddenByFilter: hidden };
  }, [allComments, blockedUsers, blockedWords, globalHideOffensive, goneAccounts, postId, publicStatuses, settings.filterReported, settings.hideOffensive, sort]);

  const highlightTarget = useMemo(
    () => (highlightCommentId ? commentById(allComments, highlightCommentId) : undefined),
    [allComments, highlightCommentId]
  );
  const highlightRootId = highlightTarget ? highlightTarget.parentId ?? highlightTarget.id : undefined;
  const highlightReply = highlightTarget?.parentId ? highlightTarget : undefined;
  const highlightIndex = useMemo(
    () => (highlightRootId ? rows.findIndex((row) => row.id === highlightRootId) : -1),
    [rows, highlightRootId]
  );
  const listRef = useRef<FlatList<Comment>>(null);

  useEffect(() => {
    if (!highlightRootId || highlightIndex < 0) return;
    const timer = setTimeout(() => {
      try {
        listRef.current?.scrollToIndex({ index: highlightIndex, animated: true, viewPosition: 0.25 });
      } catch {
        // The list uses scrollToIndex when the target row is measured.
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [commentsLoaded, highlightIndex, highlightRootId]);

  /**
   * Posts the comment. A picked picture goes to R2 first, and the comment text
   * keeps only the public address, so every device shows the same photo.
   */
  const send = async (text: string = draft, photo?: PickedMedia | null) => {
    if (!guardRestrictedAction('comment')) return;
    if (sending) return;
    const body = text.trim();
    if (!body && !photo) return;
    let pictureUrl: string | null = null;
    if (photo) {
      setSending(true);
      const uploaded = await uploadCommentPicture(photo);
      setSending(false);
      if (!uploaded.ok) {
        show(uploaded.message);
        return;
      }
      pictureUrl = uploaded.url;
    }
    const created = addComment(postId, withPictureToken(body, pictureUrl), replyTo?.id ?? null);
    if (!created) return;
    setDraft('');
    setReplyTo(null);
    show(replyTo ? 'Reply posted' : 'Comment posted');
  };

  const copy = async (comment: Comment) => {
    setMenuFor(null);
    await Clipboard.setStringAsync(`${comment.username}: ${comment.text}`);
    show('Comment copied');
  };

  const askDelete = async (comment: Comment) => {
    setMenuFor(null);
    const ok = await confirm({
      title: 'Delete this comment?',
      message: 'Your comment and its replies are removed.',
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    deleteComment(comment.id);
    show('Comment deleted');
  };

  const openMenu = (comment: Comment) => setMenuFor(comment);

  const list = (
    <FlatList
      ref={listRef}
      data={rows}
      keyExtractor={(item) => item.id}
      onScrollToIndexFailed={() => {}}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.list}
      ListEmptyComponent={
        commentsLoading || (!commentsLoaded && !commentsError) ? (
          <View style={styles.empty}>
            <ActivityIndicator color={theme.textMuted} />
            <Text style={[styles.emptyBody, { color: theme.textMuted }]}>Loading comments…</Text>
          </View>
        ) : commentsError ? (
          <View style={styles.empty}>
            <Text style={[styles.emptyTitle, { color: theme.text }]}>Couldn&apos;t load comments</Text>
            <Text style={[styles.emptyBody, { color: theme.textMuted }]}>
              Check your connection and try again.
            </Text>
            <Pressable onPress={reloadComments} accessibilityRole="button" style={styles.retryButton}>
              <Text style={[styles.retryLabel, { color: theme.accent }]}>Try again</Text>
            </Pressable>
          </View>
        ) : knownCount > 0 || hiddenByFilter > 0 ? (
          <View style={styles.empty}>
            <Text style={[styles.emptyTitle, { color: theme.text }]}>
              {hiddenByFilter > 0 ? 'Comments are hidden by your filters' : 'Comments could not be shown'}
            </Text>
            <Text style={[styles.emptyBody, { color: theme.textMuted }]}>
              {knownCount > 0
                ? `${knownCount} ${knownCount === 1 ? 'comment exists' : 'comments exist'} on this post.`
                : 'Your filters hide the comments on this post.'}
            </Text>
            <Pressable onPress={reloadComments} accessibilityRole="button" style={styles.retryButton}>
              <Text style={[styles.retryLabel, { color: theme.accent }]}>Refresh</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.empty}>
            <Text style={[styles.emptyTitle, { color: theme.text }]}>No comments yet</Text>
            <Text style={[styles.emptyBody, { color: theme.textMuted }]}>
              Be the first to comment.
            </Text>
          </View>
        )
      }
      ListFooterComponent={
        hiddenByFilter > 0 ? (
          <Text style={[styles.filterNote, { color: theme.textMuted }]}>
            {hiddenByFilter} {hiddenByFilter === 1 ? 'comment is' : 'comments are'} hidden by your
            filters.
          </Text>
        ) : null
      }
      renderItem={({ item }) => {
        const showReply = Boolean(highlightReply && item.id === highlightRootId);
        return (
          <View>
            <CommentRow
              comment={item}
              avatar={item.avatarUrl ?? users[item.username]?.avatar}
              myAvatar={users[me]?.avatar}
              liked={item.likedBy.includes(me)}
              highlighted={item.id === highlightRootId}
              replies={repliesFor(allComments, item.id).filter(
                (reply) =>
                  !goneAccounts[reply.username] &&
                  publicStatuses[reply.username]?.status !== 'suspended'
              )}
              replyAvatars={{
                ...Object.fromEntries(
                  Object.keys(users).map((username) => [username, users[username]?.avatar])
                ),
                ...Object.fromEntries(
                  allComments
                    .filter((comment) => Boolean(comment.avatarUrl))
                    .map((comment) => [comment.username, comment.avatarUrl])
                ),
              }}
              onLike={() => likeComment(item.id)}
              onReply={() => {
                setReplyTo(item);
                setDraft('');
              }}
              onMenu={() => openMenu(item)}
              onLongPress={() => openMenu(item)}
              onOpenReplies={() => go(`/post/${postId}/comments/${item.id}/replies`)}
              onOpenLikes={() => go(`/comments/${item.id}/likes`)}
            />
            {showReply && highlightReply ? (
              <View
                testID="notification-highlight-reply"
                accessibilityLabel="Highlighted reply"
                style={[
                  styles.highlightReply,
                  { backgroundColor: theme.accent + '22', borderLeftColor: theme.accent },
                ]}>
                <Text style={[styles.highlightReplyName, { color: theme.text }]}>
                  {highlightReply.username}
                </Text>
                <CommentText text={highlightReply.text} size={14} />
              </View>
            ) : null}
          </View>
        );
      }}
    />
  );

  const content = (
    <View
      style={[
        styles.sheet,
        inline ? styles.sheetInline : styles.sheetModal,
        {
          backgroundColor: theme.background,
          borderColor: theme.border,
          paddingBottom: bottomPad + keyboardPad,
        },
      ]}>
      <View style={styles.handleWrap}>
        <View style={[styles.handle, { backgroundColor: theme.border }]} />
      </View>

      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <View style={styles.headerLeft}>
          <Pressable
            onPress={() => setSortOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={`Sort comments, ${sort}. ${total} comments`}
            style={styles.sortButton}>
            <Text style={[styles.title, { color: theme.text }]}>Comments</Text>
            <Ionicons name="chevron-down" size={15} color={theme.text} />
          </Pressable>
        </View>
        {isPostOwner ? (
          <Pressable
            onPress={() => go(`/post/${postId}/comment-settings`)}
            style={styles.iconButton}
            accessibilityRole="button"
            accessibilityLabel="Comment settings">
            <Ionicons name="settings-outline" size={19} color={theme.textMuted} />
          </Pressable>
        ) : null}
        {onClose ? (
          <Pressable
            onPress={onClose}
            style={styles.iconButton}
            accessibilityRole="button"
            accessibilityLabel="Close comments">
            <Ionicons name="close" size={22} color={theme.text} />
          </Pressable>
        ) : null}
      </View>

      {list}

      <CommentComposer
        draft={draft}
        onChange={setDraft}
        onSend={send}
        onOpenGift={postAuthor ? () => setGiftOpen(true) : undefined}
        replyTo={replyTo?.username ?? null}
        onCancelReply={() => setReplyTo(null)}
        postAuthor={postAuthor}
        disabled={settings.disabled || settings.allowFrom === 'nobody'}
        disabledReason={
          settings.disabled
            ? 'Commenting is turned off for this post.'
            : 'The author has limited who can comment.'
        }
      />

      {/* Sort: Top = most liked, Newest = latest first. */}
      <Sheet visible={sortOpen} onClose={() => setSortOpen(false)} title="Sort comments">
        {[
          { value: 'top' as CommentSort, label: 'Top comments', body: 'Most liked first, pinned on top.' },
          { value: 'newest' as CommentSort, label: 'Newest first', body: 'Newest comments first.' },
        ].map((option) => (
          <Pressable
            key={option.value}
            onPress={() => {
              setSort(option.value);
              setSortOpen(false);
            }}
            style={[styles.sheetRow, { borderBottomColor: theme.border }]}
            accessibilityRole="radio"
            accessibilityState={{ selected: sort === option.value }}
            accessibilityLabel={option.label}>
            <View style={styles.sheetBody}>
              <Text style={[styles.sheetTitle, { color: theme.text }]}>{option.label}</Text>
              <Text style={[styles.sheetSubtitle, { color: theme.textMuted }]}>{option.body}</Text>
            </View>
            {sort === option.value ? (
              <Ionicons name="checkmark" size={20} color={theme.accent} />
            ) : null}
          </Pressable>
        ))}
      </Sheet>

      {/* The 3-dot menu. Actions follow the rules, never a dead row. */}
      <Sheet visible={menuFor !== null} onClose={() => setMenuFor(null)} title="Comment options">
        {menuFor ? (
          <>
            <MenuRow
              icon="return-down-back-outline"
              label="Reply"
              onPress={() => {
                const target = menuFor;
                setMenuFor(null);
                setReplyTo(target);
                setDraft('');
              }}
            />
            {menuFor.username !== me ? (
              <>
                <MenuRow
                  icon="flag-outline"
                  label="Report this comment"
                  onPress={() => {
                    const id = menuFor.id;
                    setMenuFor(null);
                    go(`/comments/${id}/report`);
                  }}
                />
                {/* Block hides this comment at once (the render filter reads the
                    blocked list) and keeps the account out of the feed. */}
                <MenuRow
                  icon="ban-outline"
                  label={`Block @${menuFor.username}`}
                  destructive
                  onPress={() => {
                    const username = menuFor.username;
                    setMenuFor(null);
                    setBlockTarget(username);
                  }}
                />
              </>
            ) : null}
            {isPostOwner ? (
              <MenuRow
                icon="pin-outline"
                label={menuFor.pinned ? 'Unpin comment' : 'Pin to the top'}
                onPress={() => {
                  pinComment(menuFor.id);
                  setMenuFor(null);
                  show(menuFor.pinned ? 'Comment unpinned' : 'Comment pinned');
                }}
              />
            ) : null}
            <MenuRow
              icon="copy-outline"
              label="Copy text"
              onPress={() => void copy(menuFor)}
            />
            <MenuRow
              icon="eye-off-outline"
              label="Hide for me"
              onPress={() => {
                hideComment(menuFor.id);
                setMenuFor(null);
                show('Comment hidden');
              }}
            />
            {menuFor.username === me || isPostOwner ? (
              <MenuRow
                icon="trash-outline"
                label="Delete comment"
                destructive
                onPress={() => void askDelete(menuFor)}
              />
            ) : null}
          </>
        ) : null}
      </Sheet>

      <Notice message={notice} />
      {postAuthor ? (
        <GiftSheet
          visible={giftOpen}
          onClose={() => setGiftOpen(false)}
          receiver={postAuthor}
          postId={postId}
          postType="photo"
        />
      ) : null}
      <BlockConfirmSheet
        visible={blockTarget !== null}
        username={blockTarget ?? ''}
        onClose={() => setBlockTarget(null)}
        onBlocked={() => {
          if (blockTarget) show(`@${blockTarget} blocked`);
        }}
      />
    </View>
  );

  // Keyboard: padding both platforms. Android is edge to edge, so the window
  // never resizes; the padding lifts the sheet above the keys.
  if (inline) {
    return (
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {content}
      </KeyboardAvoidingView>
    );
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.modalRoot}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? insets.top : 0}>
        <Pressable
          style={styles.backdrop}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close comments"
        />
        {content}
      </KeyboardAvoidingView>
    </Modal>
  );
}

function MenuRow({
  icon,
  label,
  onPress,
  destructive = false,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  destructive?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={[styles.menuRow, { borderBottomColor: theme.border }]}
      accessibilityRole="button"
      accessibilityLabel={label}>
      <Ionicons name={icon} size={20} color={destructive ? theme.danger : theme.text} />
      <Text style={[styles.menuLabel, { color: destructive ? theme.danger : theme.text }]}>
        {label}
      </Text>
    </Pressable>
  );
}

/** A hook helper for the reply screen: one comment by id. */
export function useComment(id: string | undefined) {
  const comments = useCommentStore((state) => state.comments);
  return id ? commentById(comments, id) : undefined;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  modalRoot: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: { overflow: 'hidden' },
  sheetModal: {
    maxHeight: '56%',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    minHeight: 360,
  },
  sheetInline: {
    flex: 1,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  handleWrap: { alignItems: 'center', paddingTop: 8, paddingBottom: 2 },
  handle: { width: 36, height: 4, borderRadius: 2 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    minHeight: 50,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerLeft: { flex: 1, alignItems: 'center' },
  sortButton: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44 },
  title: { fontSize: 15, fontWeight: '700' },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  list: { flex: 1, minHeight: 120, paddingVertical: 6, paddingBottom: 12 },
  empty: { alignItems: 'center', paddingVertical: 48, gap: 6 },
  emptyTitle: { fontSize: 17, fontWeight: '700' },
  emptyBody: { fontSize: 13 },
  retryButton: { minHeight: 40, paddingHorizontal: 16, justifyContent: 'center' },
  retryLabel: { fontSize: 14, fontWeight: '700' },
  filterNote: { fontSize: 11, textAlign: 'center', paddingVertical: 14, paddingHorizontal: 24 },
  highlightReply: {
    borderLeftWidth: 3,
    borderRadius: 10,
    marginHorizontal: 18,
    marginTop: 2,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 3,
  },
  highlightReplyName: { fontSize: 13, fontWeight: '700' },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: 48,
  },
  sheetBody: { flex: 1 },
  sheetTitle: { fontSize: 16 },
  sheetSubtitle: { fontSize: 12, marginTop: 2 },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: 48,
  },
  menuLabel: { fontSize: 15 },
});
