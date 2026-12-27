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
  ScrollView,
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
import { guardRestrictedAction } from '@/lib/restrictedActions';
import { translateText } from '@/lib/api';
import {
  fetchHiddenComments,
  restoreCommentRequest,
  type HiddenCommentRow,
} from '@/lib/commentApi';
import { deviceLanguage } from '@/lib/liveTranslationApi';
import { guessLanguage } from '@/lib/languageGuess';
import { useLanguage } from '@/lib/i18n';
import { EsogramAvatar } from '@/components/EsogramAvatar';
import { confirm } from '@/utils/confirm';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { ModerationDeleteDialog } from '@/components/posts/ModerationDeleteDialog';
import { useStaffStore } from '@/store/staffStore';

/** Replies show this many at first, then load more in batches of this size. */
const REPLY_FIRST_BATCH = 2;
const REPLY_NEXT_BATCH = 5;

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

  const submitComment = useCommentStore((state) => state.submitComment);
  const likeComment = useCommentStore((state) => state.likeComment);
  const deleteComment = useCommentStore((state) => state.deleteComment);
  const pinComment = useCommentStore((state) => state.pinComment);
  const appLanguage = String(useLanguage().language ?? '');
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
    loadMore,
    loadingMore,
    hasMore,
    reload: reloadComments,
  } = useCommentThread(postId, { enabled: Boolean(visible && postId), fallbackComments, paged: true });
  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<Comment | null>(null);
  const [menuFor, setMenuFor] = useState<Comment | null>(null);
  // Threads opened in place: a tap on "View replies" expands the replies under
  // the comment, inside this sheet, instead of opening another screen.
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  // Translations shown under a comment; `original` flips back to the text.
  const [translations, setTranslations] = useState<Record<string, { text: string; original: boolean }>>({});
  // How many replies each comment has revealed so far, in batches.
  const [replyLimit, setReplyLimit] = useState<Record<string, number>>({});
  // The comment whose likes are listed in place of the comment list.
  const [likesOf, setLikesOf] = useState<string | null>(null);
  // The long-press quick actions for one comment.
  const [quickFor, setQuickFor] = useState<Comment | null>(null);
  const [sortOpen, setSortOpen] = useState(false);
  const [giftOpen, setGiftOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [blockTarget, setBlockTarget] = useState<string | null>(null);
  const [moderationComment, setModerationComment] = useState<Comment | null>(null);
  const [expandedSheet, setExpandedSheet] = useState(false);
  const canModerate = useStaffStore((state) => state.hasAccess === true);
  const [hiddenOpen, setHiddenOpen] = useState(false);
  const [hiddenRows, setHiddenRows] = useState<HiddenCommentRow[]>([]);
  const [hiddenLoading, setHiddenLoading] = useState(false);
  const [hiddenError, setHiddenError] = useState('');

  useEffect(() => {
    if (visible) void useStaffStore.getState().check();
  }, [visible]);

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

  const loadHidden = async () => {
    setHiddenLoading(true);
    setHiddenError('');
    try {
      setHiddenRows(await fetchHiddenComments(postId));
    } catch (error) {
      setHiddenError(error instanceof Error ? error.message : 'Could not load hidden comments');
    } finally {
      setHiddenLoading(false);
    }
  };

  const openHiddenComments = () => {
    setHiddenOpen(true);
    void loadHidden();
  };

  const restoreHidden = async (row: HiddenCommentRow) => {
    const result = await restoreCommentRequest(row.id);
    if (!result.ok) {
      show(result.message || 'Could not restore comment');
      return;
    }
    show('Comment restored');
    await loadHidden();
    void reloadComments();
  };

  const removeHidden = async (row: HiddenCommentRow) => {
    await deleteComment(row.id);
    show('Comment removed');
    await loadHidden();
    void reloadComments();
  };

  /**
   * Posts the comment. A picked picture goes to R2 first, and the comment text
   * keeps only the public address, so every device shows the same photo.
   * The Worker screens every comment before it can become public; warnings
   * keep the draft so the author can edit it.
   */
  const send = async (text: string = draft, photo?: PickedMedia | null) => {
    if (!guardRestrictedAction('comment')) return;
    if (sending) return;
    const body = text.trim();
    if (!body && !photo) return;
    setSending(true);
    try {
      let pictureUrl: string | null = null;
      if (photo) {
        const uploaded = await uploadCommentPicture(photo);
        if (!uploaded.ok) {
          show(uploaded.message);
          return;
        }
        pictureUrl = uploaded.url;
      }
      // Replies always attach to the top-level comment, so the thread stays one level deep.
      const parentId = replyTo ? replyTo.parentId ?? replyTo.id : null;
      // Like Instagram, a reply starts with the @username it answers, which notifies them.
      const mention = replyTo && !body.startsWith(`@${replyTo.username}`) ? `@${replyTo.username} ` : '';
      const result = await submitComment(postId, withPictureToken(mention + body, pictureUrl), parentId);
      if (!result.ok) {
        const message = result.code === 'comment_restricted'
          ? `${result.message || 'Commenting is temporarily restricted.'} Open Settings > Comments to appeal.`
          : result.message || 'Could not post comment. Try again.';
        show(message);
        return;
      }
      setDraft('');
      setReplyTo(null);
      if (result.hidden || result.held) {
        show(result.message || 'Your comment is pending review.');
        void reloadComments();
      } else {
        show(replyTo ? 'Reply posted' : 'Comment posted');
      }
    } finally {
      setSending(false);
    }
  };

  /** Copy closes the menu and copies only the comment text. */
  const copy = async (comment: Comment) => {
    setMenuFor(null);
    await Clipboard.setStringAsync(comment.text);
    show('Comment copied');
  };

  /**
   * True when the language is known and differs from the app's language
   * setting. The phone's language is used only when the app has none.
   */
  const needsTranslation = (text: string) => {
    const language = guessLanguage(text);
    const target = appLanguage || deviceLanguage();
    return language !== null && language !== target;
  };

  /** Long press: the quick actions. Reply, pin, report and delete follow the rules. */
  const askDelete = async (comment: Comment) => {
    setQuickFor(null);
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

  /** Translate closes the menu, then shows the translation under the comment. */
  const translate = async (comment: Comment) => {
    setMenuFor(null);
    const target = deviceLanguage();
    // Already in the phone's language: nothing to translate, no request.
    if (guessLanguage(comment.text) === target) {
      show('This comment is already in your language');
      return;
    }
    try {
      const result = await translateText({ text: comment.text, targetLanguage: target });
      setTranslations((current) => ({ ...current, [comment.id]: { text: result.translatedText, original: false } }));
    } catch {
      show('Could not translate this comment');
    }
  };

  const openMenu = (comment: Comment) => setMenuFor(comment);

  const list = (
    <FlatList
      ref={listRef}
      data={rows}
      keyExtractor={(item) => item.id}
      style={styles.list}
      contentContainerStyle={styles.listContent}
      onScrollToIndexFailed={() => {}}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      nestedScrollEnabled
      onEndReached={() => {
        if (hasMore) void loadMore();
      }}
      onEndReachedThreshold={0.4}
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
        loadingMore ? (
          <View style={styles.pageLoader}>
            <ActivityIndicator size="small" color={theme.textMuted} />
          </View>
        ) : hiddenByFilter > 0 ? (
          <Text style={[styles.filterNote, { color: theme.textMuted }]}>
            {hiddenByFilter} {hiddenByFilter === 1 ? 'comment is' : 'comments are'} hidden by your
            filters.
          </Text>
        ) : null
      }
      renderItem={({ item }) => {
        const showReply = Boolean(highlightReply && item.id === highlightRootId);
        const visibleReplies = repliesFor(allComments, item.id).filter(
          (reply) =>
            !goneAccounts[reply.username] &&
            publicStatuses[reply.username]?.status !== 'suspended'
        );
        const isExpanded = Boolean(expanded[item.id]);
        const translation = translations[item.id];
        const limit = replyLimit[item.id] ?? REPLY_FIRST_BATCH;
        const shownReplies = visibleReplies.slice(0, limit);
        const remainingReplies = visibleReplies.length - shownReplies.length;
        return (
          <View>
            <CommentRow
              comment={item}
              avatar={item.avatarUrl ?? users[item.username]?.avatar}
              myAvatar={users[me]?.avatar}
              liked={item.likedBy.includes(me)}
              highlighted={item.id === highlightRootId}
              replies={isExpanded ? [] : visibleReplies}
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
              onLongPress={() => setQuickFor(item)}
              onOpenLikes={() => setLikesOf(item.id)}
              onOpenReplies={() => {
                setExpanded((current) => ({ ...current, [item.id]: !current[item.id] }));
                setReplyLimit((current) => ({ ...current, [item.id]: REPLY_FIRST_BATCH }));
              }}
            />
            {/* Like Instagram: the link appears only when the comment is in another language. */}
            {!translation && needsTranslation(item.text) ? (
              <Pressable
                onPress={() => void translate(item)}
                style={styles.translation}
                accessibilityRole="button"
                accessibilityLabel="See translation">
                <Text style={[styles.translationLink, { color: theme.accent }]}>See translation</Text>
              </Pressable>
            ) : null}
            {translation ? (
              <View style={styles.translation}>
                <Text style={[styles.translationLabel, { color: theme.textMuted }]}>
                  {translation.original ? 'Original' : 'Translated'}
                </Text>
                <CommentText text={translation.original ? item.text : translation.text} size={14} />
                <Pressable
                  onPress={() =>
                    setTranslations((current) => ({
                      ...current,
                      [item.id]: { ...translation, original: !translation.original },
                    }))
                  }
                  accessibilityRole="button"
                  accessibilityLabel={translation.original ? 'Show translation' : 'See original'}>
                  <Text style={[styles.translationLink, { color: theme.accent }]}>
                    {translation.original ? 'Show translation' : 'See original'}
                  </Text>
                </Pressable>
              </View>
            ) : null}
            {isExpanded && visibleReplies.length > 0 ? (
              <View style={styles.repliesBlock}>
                {shownReplies.map((reply) => (
                  <CommentRow
                    key={reply.id}
                    dense
                    comment={reply}
                    avatar={reply.avatarUrl ?? users[reply.username]?.avatar}
                    myAvatar={users[me]?.avatar}
                    liked={reply.likedBy.includes(me)}
                    replies={[]}
                    replyAvatars={{}}
                    onLike={() => likeComment(reply.id)}
                    onReply={() => {
                      setReplyTo(reply);
                      setDraft('');
                    }}
                    onMenu={() => openMenu(reply)}
                    onLongPress={() => setQuickFor(reply)}
                    onOpenLikes={() => setLikesOf(reply.id)}
                    onOpenReplies={() => {}}
                  />
                ))}
                {remainingReplies > 0 ? (
                  <Pressable
                    onPress={() => setReplyLimit((current) => ({ ...current, [item.id]: limit + REPLY_NEXT_BATCH }))}
                    hitSlop={4}
                    style={styles.hideReplies}
                    accessibilityRole="button"
                    accessibilityLabel={`View ${remainingReplies} more replies`}>
                    <Text style={[styles.viewReplies, { color: theme.textMuted }]}>
                      View {remainingReplies} more {remainingReplies === 1 ? 'reply' : 'replies'}
                    </Text>
                  </Pressable>
                ) : null}
                <Pressable
                  onPress={() => {
                    setExpanded((current) => ({ ...current, [item.id]: false }));
                    setReplyLimit((current) => ({ ...current, [item.id]: REPLY_FIRST_BATCH }));
                  }}
                  hitSlop={4}
                  style={styles.hideReplies}
                  accessibilityRole="button"
                  accessibilityLabel={`Hide ${visibleReplies.length} replies`}>
                  <Text style={[styles.viewReplies, { color: theme.textMuted }]}>
                    Hide {visibleReplies.length} {visibleReplies.length === 1 ? 'reply' : 'replies'}
                  </Text>
                </Pressable>
              </View>
            ) : null}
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

  // Only the handle and header carry the pan gesture, so the list scrolls freely.
  // Drag up to expand the sheet; drag down to collapse or close it.
  const dismissGesture = Gesture.Pan()
    .runOnJS(true)
    .activeOffsetY([-10, 10])
    .failOffsetX([-14, 14])
    .onEnd((event) => {
      if (event.translationY > 80 || event.velocityY > 800) {
        if (!inline && expandedSheet) {
          setExpandedSheet(false);
        } else if (onClose) {
          onClose();
        }
      } else if (!inline && (event.translationY < -60 || event.velocityY < -800)) {
        setExpandedSheet(true);
      }
    });

  // The likes of one comment, shown in place of the comment list.
  const likesComment = likesOf ? commentById(allComments, likesOf) : undefined;
  const likers = (likesComment?.likedBy ?? []).filter(
    (username) => !goneAccounts[username] && publicStatuses[username]?.status !== 'suspended'
  );
  const likesPanel = (
    <View style={styles.likesPanel}>
      <View style={[styles.likesHeader, { borderBottomColor: theme.border }]}>
        <Pressable
          onPress={() => setLikesOf(null)}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Back to comments">
          <Ionicons name="chevron-back" size={22} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>
          {likers.length} {likers.length === 1 ? 'like' : 'likes'}
        </Text>
      </View>
      <FlatList
        data={likers}
        keyExtractor={(username) => username}
        style={styles.list}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={[styles.emptyBody, { color: theme.textMuted }]}>No likes yet.</Text>
          </View>
        }
        renderItem={({ item: username }) => (
          <Pressable
            onPress={() => go(`/profile/${username}`)}
            style={styles.likerRow}
            accessibilityRole="button"
            accessibilityLabel={`Open ${username}`}>
            <EsogramAvatar imageUrl={users[username]?.avatar} username={username} size={36} />
            <View style={styles.likerBody}>
              <Text style={[styles.likerName, { color: theme.text }]} numberOfLines={1}>
                {username}
              </Text>
              {users[username]?.displayName ? (
                <Text style={[styles.sheetSubtitle, { color: theme.textMuted }]} numberOfLines={1}>
                  {users[username]?.displayName}
                </Text>
              ) : null}
            </View>
          </Pressable>
        )}
      />
    </View>
  );

  const content = (
    <View
      style={[
        styles.sheet,
        inline ? styles.sheetInline : styles.sheetModal,
        !inline && expandedSheet ? styles.sheetExpanded : null,
        {
          backgroundColor: theme.background,
          borderColor: theme.border,
          // Inline: the sheet fills the screen, so its own padding lifts the composer.
          // Modal: the padding goes on the container instead (see below), because
          // the capped sheet would otherwise stay on the screen's bottom edge.
          paddingBottom: bottomPad + (inline ? keyboardPad : 0),
        },
      ]}>
      {/* Drag the handle or the header to expand or dismiss; the list keeps its own scroll. */}
      <GestureDetector gesture={dismissGesture}>
        <View>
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
            {isPostOwner || canModerate ? (
              <Pressable
                onPress={openHiddenComments}
                style={styles.iconButton}
                accessibilityRole="button"
                accessibilityLabel="Hidden comments">
                <Ionicons name="eye-off-outline" size={19} color={theme.textMuted} />
              </Pressable>
            ) : null}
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
        </View>
      </GestureDetector>

      {likesOf ? likesPanel : list}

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

      {/* The 3-dot menu: Copy and Translate, plus Pin for the post owner. */}
      <Sheet visible={menuFor !== null} onClose={() => setMenuFor(null)} title="Comment options">
        {menuFor ? (
          <>
            {isPostOwner && !menuFor.parentId ? (
              <MenuRow
                icon="pin-outline"
                label={menuFor.pinned ? 'Unpin comment' : 'Pin comment'}
                onPress={() => {
                  const target = menuFor;
                  setMenuFor(null);
                  pinComment(target.id);
                  show(target.pinned ? 'Comment unpinned' : 'Comment pinned');
                }}
              />
            ) : null}
            <MenuRow
              icon="copy-outline"
              label="Copy"
              onPress={() => void copy(menuFor)}
            />
            <MenuRow
              icon="language-outline"
              label="Translate"
              onPress={() => void translate(menuFor)}
            />
          </>
        ) : null}
      </Sheet>

      {/* Long press: quick actions. Reply, pin, report and delete, as the rules allow. */}
      <Sheet visible={quickFor !== null} onClose={() => setQuickFor(null)} title="Comment actions">
        {quickFor ? (
          <>
            <MenuRow
              icon="return-down-back-outline"
              label="Reply"
              onPress={() => {
                const target = quickFor;
                setQuickFor(null);
                setReplyTo(target);
                setDraft('');
              }}
            />
            {isPostOwner && !quickFor.parentId ? (
              <MenuRow
                icon="pin-outline"
                label={quickFor.pinned ? 'Unpin comment' : 'Pin to the top'}
                onPress={() => {
                  pinComment(quickFor.id);
                  setQuickFor(null);
                  show(quickFor.pinned ? 'Comment unpinned' : 'Comment pinned');
                }}
              />
            ) : null}
            {quickFor.username !== me ? (
              <MenuRow
                icon="flag-outline"
                label="Report"
                destructive
                onPress={() => {
                  const id = quickFor.id;
                  setQuickFor(null);
                  go(`/comments/${id}/report`);
                }}
              />
            ) : null}
            {quickFor.username === me || isPostOwner ? (
              <MenuRow
                icon="trash-outline"
                label="Delete"
                destructive
                onPress={() => void askDelete(quickFor)}
              />
            ) : canModerate ? (
              <MenuRow
                icon="trash-outline"
                label="Delete comment as moderator"
                destructive
                onPress={() => {
                  const target = quickFor;
                  setQuickFor(null);
                  setModerationComment(target);
                }}
              />
            ) : null}
          </>
        ) : null}
      </Sheet>

      {moderationComment ? (
        <ModerationDeleteDialog
          visible
          kind="comment"
          username={moderationComment.username}
          onClose={() => setModerationComment(null)}
          onDelete={async (reason, note) => {
            const deleted = await useCommentStore.getState().deleteComment(moderationComment.id, reason, note);
            if (!deleted) { show('Could not delete comment. Try again.'); return false; }
            show('Comment deleted by moderator');
            return true;
          }}
        />
      ) : null}

      <Sheet visible={hiddenOpen} onClose={() => setHiddenOpen(false)} title="Hidden comments">
        {hiddenLoading ? (
          <View style={{ padding: 20, alignItems: 'center' }}>
            <ActivityIndicator color={theme.textMuted} />
          </View>
        ) : hiddenError ? (
          <View style={{ padding: 16, gap: 10 }}>
            <Text style={{ color: theme.danger }}>{hiddenError}</Text>
            <Pressable onPress={() => void loadHidden()} accessibilityRole="button">
              <Text style={{ color: theme.accent, fontWeight: '700' }}>Try again</Text>
            </Pressable>
          </View>
        ) : hiddenRows.length === 0 ? (
          <Text style={{ color: theme.textMuted, padding: 16 }}>
            No comments are hidden on this post.
          </Text>
        ) : (
          <ScrollView style={{ maxHeight: 380 }} contentContainerStyle={{ paddingBottom: 12 }}>
            {hiddenRows.map((row) => (
              <View key={row.id} style={[styles.hiddenRow, { borderBottomColor: theme.border }]}>
                <Text style={[styles.hiddenAuthor, { color: theme.text }]} numberOfLines={1}>
                  {row.username}
                </Text>
                <Text style={[styles.hiddenBody, { color: theme.text }]}>{row.body}</Text>
                <Text style={[styles.hiddenReason, { color: theme.textMuted }]}>{row.reason}</Text>
                <View style={styles.hiddenActions}>
                  {row.can_restore ? (
                    <Pressable
                      onPress={() => void restoreHidden(row)}
                      accessibilityRole="button"
                      accessibilityLabel={`Restore comment by ${row.username}`}>
                      <Text style={[styles.hiddenAction, { color: theme.accent }]}>Restore</Text>
                    </Pressable>
                  ) : null}
                  <Pressable
                    onPress={() => void removeHidden(row)}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove comment by ${row.username}`}>
                    <Text style={[styles.hiddenAction, { color: theme.danger }]}>Remove</Text>
                  </Pressable>
                </View>
              </View>
            ))}
          </ScrollView>
        )}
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
      {/* Gestures inside a Modal need their own root on Android. */}
      <GestureHandlerRootView style={styles.flex}>
      <KeyboardAvoidingView
        style={[styles.modalRoot, { paddingBottom: keyboardPad }]}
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
      </GestureHandlerRootView>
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
  hiddenRow: { paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, gap: 4 },
  hiddenAuthor: { fontSize: 13, fontWeight: '700' },
  hiddenBody: { fontSize: 14, lineHeight: 19 },
  hiddenReason: { fontSize: 11 },
  hiddenActions: { flexDirection: 'row', gap: 18, paddingTop: 4 },
  hiddenAction: { fontSize: 13, fontWeight: '700' },
  flex: { flex: 1 },
  modalRoot: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: { overflow: 'hidden' },
  sheetModal: {
    height: '56%',
    maxHeight: '56%',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    minHeight: 360,
  },
  sheetExpanded: {
    height: '88%',
    maxHeight: '88%',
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
  list: { flex: 1, minHeight: 0 },
  listContent: { paddingVertical: 6, paddingBottom: 12 },
  pageLoader: { paddingVertical: 14, alignItems: 'center' },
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
  translation: { marginLeft: 52, marginRight: 16, marginBottom: 8, gap: 4 },
  translationLabel: { fontSize: 11, fontWeight: '600' },
  translationLink: { fontSize: 12, fontWeight: '600', marginTop: 2 },
  repliesBlock: { marginLeft: 52, paddingRight: 8, borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: '#2A2A2A', paddingLeft: 8 },
  viewReplies: { fontSize: 12, fontWeight: '600' },
  hideReplies: { minHeight: 36, justifyContent: 'center', paddingVertical: 4 },
  likesPanel: { flex: 1, minHeight: 120 },
  likesHeader: { flexDirection: 'row', alignItems: 'center', minHeight: 50, paddingHorizontal: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  likerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10, minHeight: 56 },
  likerBody: { flex: 1, minWidth: 0 },
  likerName: { fontSize: 14, fontWeight: '700' },
});
