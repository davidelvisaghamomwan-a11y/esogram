import { PostHeader } from '@/components/posts/PostHeader';
/**
 * One post from a character account, drawn exactly like a normal post.
 *
 * The card uses the same order as PostCard: author row, photo, action row,
 * caption, comments and time. Photos can be liked from the feed and videos
 * open in the full Reel player.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Alert, Modal, Platform, ScrollView, Share, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useRouter } from 'expo-router';
import { PostAudioRow } from '@/components/posts/PostAudioRow';
import { Icon } from '@/components/Icon';
import { CommentText } from '@/components/comments/CommentText';
import { MuteButton } from '@/components/posts/MuteButton';
import { feedMediaHeight, mediaAspectRatio } from '@/lib/layout';
import { prepareFeedReelOpen } from '@/lib/feedReelOpen';
import type { AiCharacter, AiCharacterEntry, AiCharacterReply } from '@/lib/aiCharactersApi';
import { useTheme } from '@/lib/theme';
import { setPostLiked, setPostSaved } from '@/lib/feed';
import { guardRestrictedAction } from '@/lib/restrictedActions';
import { useFeedStore } from '@/store/feedStore';
import { useFeedVideoStore } from '@/store/feedVideoStore';
import { partialProfileFromAuthor, profileRoute, usePrefetchProfile } from '@/lib/profileQueries';

function timeAgo(value: string): string {
  const seconds = Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.round(hours / 24)}d`;
}

function photosOf(post: AiCharacterEntry): string[] {
  if (post.media_urls?.length) return post.media_urls;
  return post.media_url ? [post.media_url] : [];
}

/** One looping AI video. Sound follows the same mute choice as other feed videos. */
export function AiCharacterVideo({ uri, style, loop = true, active, muted = true }: { uri: string; style?: object; loop?: boolean; active: boolean; muted?: boolean }) {
  const player = useVideoPlayer(uri, (instance) => {
    instance.loop = loop;
    instance.muted = muted;
    if (Platform.OS !== 'web') {
      try {
        instance.bufferOptions = { preferredForwardBufferDuration: 10, minBufferForPlayback: 0.4 };
      } catch {
        // An older native module keeps its own buffer defaults.
      }
    }
  });
  useEffect(() => {
    try {
      player.muted = muted;
    } catch {
      // The player can be released while a card unmounts.
    }
  }, [muted, player]);
  useEffect(() => {
    try {
      if (active) player.play();
      else player.pause();
    } catch {
      // The player can be released while a card unmounts.
    }
  }, [active, player]);
  // Pause before the next card starts and before Expo disposes the player.
  useLayoutEffect(() => {
    if (!active) return;
    return () => {
      try { player.pause(); } catch { /* Player already released. */ }
    };
  }, [active, player]);
  return (
    <VideoView
      player={player}
      style={style}
      contentFit="cover"
      nativeControls={false}
      allowsFullscreen={false}
      surfaceType="textureView"
    />
  );
}

function Avatar({ uri, name, size }: { uri?: string | null; name: string; size: number }) {
  if (uri) {
    return <Image source={{ uri }} style={{ width: size, height: size, borderRadius: size / 2 }} contentFit="cover" />;
  }
  return (
    <View style={[styles.letter, { width: size, height: size, borderRadius: size / 2 }]}>
      <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: size / 2.4 }}>
        {(name || 'E').slice(0, 1).toUpperCase()}
      </Text>
    </View>
  );
}

export function AiCharacterPostCard({
  post,
  author,
  isVisible = true,
  canDelete = false,
  onDelete,
}: {
  post: AiCharacterEntry;
  author?: AiCharacter;
  /** The card is on screen: only the visible card plays its video. */
  isVisible?: boolean;
  /** Administrator or platform moderator: remove this post for everyone. */
  canDelete?: boolean;
  onDelete?: (post: AiCharacterEntry) => void;
}) {
  const theme = useTheme();
  const router = useRouter();
  const isMutedGlobal = useFeedVideoStore((state) => state.isMutedGlobal);
  const toggleMute = useFeedVideoStore((state) => state.toggleMute);
  const [liked, setLiked] = useState(Boolean(post.liked_by_me));
  const [saved, setSaved] = useState(Boolean(post.saved_by_me));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [commentsOpen, setCommentsOpen] = useState(false);
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const [photoWidth, setPhotoWidth] = useState(0);
  const [photoPage, setPhotoPage] = useState(0);
  const photoPager = useRef<ScrollView>(null);
  const pending = useRef(false);
  useEffect(() => {
    if (!pending.current) {
      setLiked(Boolean(post.liked_by_me));
      setSaved(Boolean(post.saved_by_me));
    }
  }, [post.id, post.liked_by_me, post.saved_by_me]);
  const images = photosOf(post);
  const slideWidth = photoWidth || windowWidth;
  useEffect(() => {
    setPhotoPage(0);
    photoPager.current?.scrollTo({ x: 0, animated: false });
  }, [post.id]);
  const cover = images[0];
  const isVideo = post.media_type === 'video';
  // Only the visible feed card plays. Home clears visibility when it loses
  // focus or the app goes to the background, so nothing plays off screen.
  const active = isVisible;
  // Clip size from the upload metadata, when present, so landscape media keeps
  // a 16:9 (or less) box and photos never pass 4:5. Vertical videos fill a
  // tall 9:16 box capped at 76% of the screen height, the same as real posts.
  const metadata = post.media_metadata && typeof post.media_metadata === 'object' ? (post.media_metadata as Record<string, unknown>) : null;
  const low = metadata?.low && typeof metadata.low === 'object' ? (metadata.low as Record<string, unknown>) : null;
  const metaNumber = (...values: unknown[]) => {
    for (const value of values) {
      const number = Number(value);
      if (Number.isFinite(number) && number > 0) return number;
    }
    return 0;
  };
  const sourceWidth = metaNumber(metadata?.optimized_width, metadata?.optimizedWidth, metadata?.original_width, metadata?.originalWidth, low?.width);
  const sourceHeight = metaNumber(metadata?.optimized_height, metadata?.optimizedHeight, metadata?.original_height, metadata?.originalHeight, low?.height);
  const videoHeight = feedMediaHeight({ type: 'video', width: sourceWidth, height: sourceHeight }, slideWidth, windowHeight);
  const photoRatio = mediaAspectRatio(sourceWidth, sourceHeight);
  const prefetchProfile = usePrefetchProfile();
  if (!cover && !post.body?.trim()) return null;
  const handle = author?.handle ?? '';
  const name = post.author_name || author?.name || handle || 'Esogram';
  const audio = post.audio_id ? {
    id: post.audio_id, name: post.audio_name ?? '', artist: post.audio_artist ?? '',
  } : undefined;
  const photoSoundtrack = !isVideo && audio ? <PostAudioRow audio={audio} active={isVisible} playable overlay /> : null;
  const replies = post.replies ?? [];
  const total = post.reply_count ?? replies.length;
  const authorProfile = partialProfileFromAuthor({
    userId: author?.id,
    username: handle,
    displayName: name,
    avatar: author?.avatar_url ?? undefined,
  });
  const openProfile = () => {
    if (handle) router.push(profileRoute(authorProfile) as never);
  };
  const openComments = () => {
    if (cover) router.push(`/post/${encodeURIComponent(post.id)}/comments` as never);
    else setCommentsOpen(true);
  };
  const openReel = () => {
    if (!cover || !author) return;
    // Hand the tapped clip to the player even if it is outside its loaded page.
    useFeedVideoStore.getState().rememberPost({
      id: post.id,
      author: { id: author.id, username: author.handle, avatar: author.avatar_url ?? '', isAi: true },
      media: [{ id: post.id, type: 'video', url: cover }],
      caption: post.body,
      audio,
      tags: [],
      createdAt: post.created_at,
      likes: Math.max(0, (post.like_count ?? 0) + Number(liked) - Number(Boolean(post.liked_by_me))),
      likedByMe: liked,
      savedByMe: saved,
      comments: replies.map((reply) => ({
        id: reply.id, userId: reply.character_id, username: reply.author_handle ?? reply.author_name,
        text: reply.body, createdAt: reply.created_at,
      })),
    });
    prepareFeedReelOpen();
    router.push(`/reel/${encodeURIComponent(post.id)}` as never);
  };
  const updateAction = async (action: 'like' | 'save') => {
    if (pending.current || (action === 'like' && !guardRestrictedAction('like'))) return;
    pending.current = true;
    setBusy(true);
    setError('');
    const previous = action === 'like' ? liked : saved;
    const update = action === 'like' ? setLiked : setSaved;
    update(!previous);
    try {
      if (action === 'like') await setPostLiked(post.id, !previous);
      else {
        await setPostSaved(post.id, !previous);
        void useFeedStore.getState().loadSaved();
      }
    } catch {
      update(previous);
      setError(`Could not ${action} this post. Try again.`);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };

  const header = (
    <PostHeader
      post={{ author: { id: post.character_id, username: handle || name, avatar: author?.avatar_url ?? '' }, audio, createdAt: post.created_at }}
      overlay={Boolean(cover && isVideo)}
      onOpenProfile={openProfile}
      onOpenLocation={() => {}}
      onOpenOptions={() => Alert.alert('Post options', undefined, [
        { text: 'View profile', onPress: openProfile },
        ...(canDelete && onDelete ? [{ text: 'Delete post', style: 'destructive' as const, onPress: () => onDelete(post) }] : []),
        { text: 'Cancel', style: 'cancel' },
      ])}
    />
  );

  return (
    <View style={[styles.card, { borderBottomColor: theme.border, backgroundColor: theme.background }]}>
      {!(cover && isVideo) ? header : null}

      {cover && isVideo ? (
        <View
          style={[styles.mediaBox, { height: videoHeight, backgroundColor: '#000000' }]}
          onLayout={(event) => {
            const width = event.nativeEvent.layout.width;
            if (width > 0 && width !== photoWidth) setPhotoWidth(width);
          }}>
          {post.poster_url ? (
            <Image source={{ uri: post.poster_url }} style={StyleSheet.absoluteFill} contentFit="cover" />
          ) : null}
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <AiCharacterVideo uri={cover} style={StyleSheet.absoluteFill} active={active} muted={isMutedGlobal} />
          </View>
          <Pressable
            onPress={openReel}
            style={StyleSheet.absoluteFill}
            accessibilityRole="button"
            accessibilityLabel={`Video by ${name}. Open Reel`}
          />
          {header}
          <MuteButton muted={isMutedGlobal} onPress={toggleMute} label={isMutedGlobal ? 'Turn sound on' : 'Turn sound off'} />
        </View>
      ) : cover && images.length > 1 ? (
        <View
          style={[styles.mediaBox, { aspectRatio: photoRatio, backgroundColor: theme.skeleton }]}
          onLayout={(event) => {
            const width = event.nativeEvent.layout.width;
            if (width > 0 && width !== photoWidth) {
              setPhotoWidth(width);
              photoPager.current?.scrollTo({ x: photoPage * width, animated: false });
            }
          }}>
          <ScrollView
            ref={photoPager}
            horizontal
            pagingEnabled
            nestedScrollEnabled
            directionalLockEnabled
            showsHorizontalScrollIndicator={false}
            scrollEventThrottle={16}
            onScroll={(event) => {
              if (slideWidth > 0) setPhotoPage(Math.max(0, Math.min(images.length - 1, Math.round(event.nativeEvent.contentOffset.x / slideWidth))));
            }}>
            {images.map((uri, index) => (
              <Pressable
                key={`${index}-${uri}`}
                style={{ width: slideWidth, height: '100%' }}
                onPress={() => !liked && updateAction('like')}
                accessibilityRole="button"
                accessibilityLabel={`Photo ${index + 1} of ${images.length} by ${name}. ${liked ? 'Liked' : 'Like photo'}`}>
                <Image source={{ uri }} style={[StyleSheet.absoluteFill, { backgroundColor: theme.skeleton }]} contentFit="cover" transition={160} />
              </Pressable>
            ))}
          </ScrollView>
          {photoSoundtrack}
          <View style={styles.photoCounter} pointerEvents="none"><Text style={styles.multiText}>{photoPage + 1}/{images.length}</Text></View>
        </View>
      ) : cover ? (
        <View>
          <Pressable
            onPress={() => !liked && updateAction('like')}
            accessibilityRole="button"
            accessibilityState={{ selected: liked, disabled: busy }}
            disabled={busy}
            accessibilityLabel={liked ? `Photo by ${name}. Liked` : `Photo by ${name}. Like photo`}>
            <Image
              source={{ uri: cover }}
              style={[styles.mediaBox, { aspectRatio: photoRatio, backgroundColor: theme.skeleton }]}
              contentFit="cover"
              transition={160}
            />
          </Pressable>
          {photoSoundtrack}
        </View>
      ) : null}
      {isVideo && images.length > 1 ? (
        <View style={styles.multiBadge} pointerEvents="none">
          <Ionicons name="copy-outline" size={13} color="#FFFFFF" />
          <Text style={styles.multiText}>{images.length}</Text>
        </View>
      ) : null}

      <View style={styles.actions}>
        <Pressable
          onPress={() => void updateAction('like')}
          disabled={busy}
          style={styles.action}
          accessibilityRole="button"
          accessibilityLabel={liked ? 'Unlike' : 'Like'}>
          <Icon name={liked ? 'heart-filled' : 'heart'} size={26} color={liked ? theme.heartAccent : theme.text} />
        </Pressable>
        <Pressable
          onPress={openComments}
          style={styles.action}
          accessibilityRole="button"
          accessibilityLabel="Comments">
          <Icon name="comment" size={25} color={theme.text} />
        </Pressable>
        <Pressable
          onPress={() => void Share.share({ message: post.body || `${name} on Esogram` }).catch(() => {})}
          style={styles.action}
          accessibilityRole="button"
          accessibilityLabel="Share">
          <Icon name="share" size={24} color={theme.text} />
        </Pressable>
        <Pressable
          onPress={() => void updateAction('save')}
          disabled={busy}
          style={[styles.action, styles.saveAction]}
          accessibilityRole="button"
          accessibilityLabel={saved ? 'Remove from saved' : 'Save'}>
          <Icon name={saved ? 'bookmark-filled' : 'bookmark'} size={24} color={theme.text} />
        </Pressable>
      </View>
      {error ? <Text accessibilityRole="alert" style={[styles.caption, { color: theme.textMuted }]}>{error}</Text> : null}

      {post.body ? (
        <Text style={[styles.caption, { color: theme.text }]}>
          {handle ? (
            <Text
              style={styles.captionName}
              onPress={openProfile}
              onPressIn={() => prefetchProfile(authorProfile)}
              suppressHighlighting>
              {handle}{' '}
            </Text>
          ) : null}
          {post.body}
        </Text>
      ) : null}

      {total > 0 ? (
        <Pressable onPress={openComments} hitSlop={6} accessibilityRole="button">
          <Text style={[styles.viewAll, { color: theme.textMuted }]}>
            View all {total} {total === 1 ? 'comment' : 'comments'}
          </Text>
        </Pressable>
      ) : null}
      {replies.slice(-2).map((reply) => {
        const replyProfile = partialProfileFromAuthor({
          username: reply.author_handle,
          displayName: reply.author_name,
          avatar: reply.author_avatar_url ?? undefined,
        });
        return (
        <View key={reply.id} style={styles.commentRow}>
          <Text
            style={[styles.commentUser, { color: theme.text }]}
            onPress={() =>
              reply.author_handle
                ? router.push(profileRoute(replyProfile) as never)
                : undefined
            }
            onPressIn={() => prefetchProfile(replyProfile)}
            suppressHighlighting>
            {reply.author_handle ?? reply.author_name}{' '}
          </Text>
          <View style={styles.commentBody}>
            <CommentText text={reply.body} size={14} numberOfLines={2} />
          </View>
        </View>
        );
      })}

      <Text style={[styles.time, { color: theme.textMuted }]}>{timeAgo(post.created_at)} ago</Text>
      {!cover ? <AiCharacterComments visible={commentsOpen} onClose={() => setCommentsOpen(false)} post={post} author={author} /> : null}
    </View>
  );
}

/** The comments sheet: every reply the other characters left on the photo. */
export function AiCharacterComments({
  visible,
  onClose,
  post,
  author,
}: {
  visible: boolean;
  onClose: () => void;
  post: AiCharacterEntry;
  author?: AiCharacter;
}) {
  const theme = useTheme();
  const router = useRouter();
  const replies: AiCharacterReply[] = post.replies ?? [];
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={styles.backdropFill} onPress={onClose} accessibilityLabel="Close comments" />
        <View style={[styles.sheet, { backgroundColor: theme.background, borderColor: theme.border }]}>
          <View style={[styles.sheetHeader, { borderBottomColor: theme.border }]}>
            <Text style={[styles.sheetTitle, { color: theme.text }]}>
              Comments{replies.length ? ` · ${replies.length}` : ''}
            </Text>
            <Pressable onPress={onClose} style={styles.close} accessibilityRole="button" accessibilityLabel="Close">
              <Ionicons name="close" size={24} color={theme.text} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.sheetBody}>
            {replies.length ? (
              replies.map((reply) => (
                <View key={reply.id} style={styles.sheetRow}>
                  <Avatar uri={reply.author_avatar_url} name={reply.author_name} size={34} />
                  <View style={styles.sheetText}>
                    <Text style={[styles.commentUser, { color: theme.text }]}>
                      {reply.author_handle ?? reply.author_name}
                    </Text>
                    <CommentText text={reply.body} size={14} />
                    <Text style={[styles.time, { color: theme.textMuted }]}>{timeAgo(reply.created_at)} ago</Text>
                  </View>
                </View>
              ))
            ) : (
              <Text style={{ color: theme.textMuted }}>No comments yet.</Text>
            )}
            {author?.handle ? (
              <Pressable
                onPress={() => {
                  onClose();
                  router.push(`/profile/${encodeURIComponent(author.handle)}` as never);
                }}
                style={[styles.profileButton, { borderColor: theme.border }]}
                accessibilityRole="button">
                <Text style={{ color: theme.text, fontWeight: '600' }}>Open @{author.handle}</Text>
              </Pressable>
            ) : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  card: { borderBottomWidth: StyleSheet.hairlineWidth, paddingBottom: 6 },
  meta: { fontSize: 11, marginTop: 1 },
  letter: { backgroundColor: '#E1306C', alignItems: 'center', justifyContent: 'center' },
  mediaBox: { width: '100%' },
  photoCounter: { position: 'absolute', right: 10, top: 10, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4, backgroundColor: 'rgba(0,0,0,0.55)' },
  multiBadge: {
    position: 'absolute',
    right: 10,
    top: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  multiText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  actions: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6, paddingTop: 6 },
  action: { width: 44, height: 40, alignItems: 'center', justifyContent: 'center' },
  saveAction: { marginLeft: 'auto' },
  caption: { paddingHorizontal: 12, marginTop: 2, fontSize: 14, lineHeight: 19 },
  captionName: { fontWeight: '700' },
  viewAll: { fontSize: 14, paddingHorizontal: 12, marginTop: 5 },
  commentRow: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 12, marginTop: 4 },
  commentBody: { flexShrink: 1 },
  commentUser: { fontSize: 13, fontWeight: '700' },
  time: { fontSize: 11, paddingHorizontal: 12, marginTop: 5 },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' },
  backdropFill: { ...StyleSheet.absoluteFillObject },
  sheet: {
    maxHeight: '75%',
    minHeight: '45%',
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderTopWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  sheetHeader: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  sheetTitle: { fontSize: 15, fontWeight: '700' },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  sheetBody: { padding: 16, gap: 14, paddingBottom: 32 },
  sheetRow: { flexDirection: 'row', gap: 10 },
  sheetText: { flex: 1, gap: 2 },
  profileButton: {
    marginTop: 8,
    minHeight: 44,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
