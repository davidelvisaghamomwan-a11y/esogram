/**
 * Esogram REEL — SHARE REEL Page (Caption + rows, same style as Post Caption).
 * The LAST page before Post. Comes from ReelEditor > Next.
 *
 *   ┌──────────────────────────────────┐
 *   │ <        Share Reel         Share│  white top bar, blue Share pill
 *   ├──────────────────────────────────┤
 *   │   ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐   │
 *   │   │      (camera) / video    │   │  EMPTY user video placeholder
 *   │   │ USER VIDEO WILL GO HERE  │   │  #F3F4F6 dashed, no stock media.
 *   │   │        - EMPTY           │   │  Tap = back to ReelEditor.
 *   │   └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘   │
 *   │ Write a caption...               │  EMPTY, user types own caption.
 *   │ [img][GIF][😊][@][📍]            │  colored caption icons
 *   ├──────────────────────────────────┤
 *   │ 👤+ Tag people                  >│  BLUE icon
 *   │ 📍 Add location                 >│  GREEN icon
 *   │ ♫  Add music                    >│  PINK icon
 *   │ 👥 Audience        Everyone     >│  BLUE icon
 *   │ ⚙  Advanced settings            >│  dark icon
 *   │ 🖼 Add cover                     >│  dark icon
 *   ├──────────────────────────────────┤
 *   │ [             Share           ]  │  BLUE button
 *   └──────────────────────────────────┘
 *
 * No demo caption: caption starts empty (createStore caption, shared with the
 * former Post Caption page).
 *
 * Back -> ReelEditor (caption + edits kept). Video box -> ReelEditor.
 * GIF icon / image icon -> GIPHY picker sheet. Smiley -> emoji strip + keyboard.
 * @ -> mention picker sheet. Location pin / Add location -> /create/add-location.
 * Tag people -> /create/tag-people. Add music -> /reel/audio.
 * Audience -> /create/audience. Advanced settings -> /create/advanced-settings.
 * Add cover -> /reel/cover.
 * Share (top and bottom) -> burns text + stickers, publishes through
 * publishVideoReel, then opens /home (Feed + Profile > Reels).
 */
import { CAPTION_LIMIT, captionIssue, limitTextEdit } from '@/lib/textLimits';
import { Ionicons } from '@expo/vector-icons';
import { ResizeMode, Video } from 'expo-av';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useKeyboardHeight } from '@/lib/hooks/useKeyboardHeight';
import { useKeyboardPadding } from '@/lib/hooks/useKeyboardPadding';
import { useLayout } from '@/lib/layout';
import { GiphyPickerSheet } from '@/components/giphy/GiphyPickerSheet';
import { fetchSearchSuggestions, searchAll, type PostAudience } from '@/lib/api';
import { gifPreview, gifUrl, type GiphyGif } from '@/lib/giphy';
import ReelOverlayCapture, {
  type CapturedReelOverlay,
  type ReelOverlayCaptureHandle,
} from '../components/reel/ReelOverlayCapture';
import { exportReelVideo, getReelExportSegments, needsReelExport } from '@/lib/media/reelExport';
import { publishVideoReel } from '@/lib/media/publishReel';
import { requestHomePostFocus } from '@/lib/postFocus';
import { feedPostFromRow, type FeedPost } from '@/lib/feed';
import { reelFromPostRow } from '@/lib/reels';
import { isUploadApiConfigured } from '@/lib/uploads';
import { useCreateStore, type CreateMedia, type CreateMusic } from '@/store/createStore';
import { useFeedStore } from '@/store/feedStore';
import { useExploreStore } from '@/store/exploreStore';
import { useNotificationStore } from '@/store/notificationStore';
import { useProfileStore } from '@/store/profileStore';
import { useReelsStore } from '@/store/reelsStore';
import { peekPostDraft, type AudienceChoice } from '../navigation/PostFlow';
import { clearReelDraft, DEFAULT_REEL_ADVANCED, peekReelDraft, type ReelAdvanced } from '../navigation/reelDraft';
import { fonts2026 } from '../theme/fonts2026';

const WHITE = '#FFFFFF';
const TEXT = '#111111';
const MUTED = '#8E8E8E';
const LINE = '#E5E5E5';
const BLUE = '#0095F6';
const BOX_BG = '#F3F4F6';
const BOX_BORDER = '#D1D5DB';
const ICON_TAG = '#2196F3';
const ICON_LOCATION = '#22C55E';
const ICON_MUSIC = '#EC4899';
const ICON_AUDIENCE = '#2196F3';
const ICON_ADVANCED = '#111111';
const ICON_COVER = '#111111';
const ICON_IMAGE = '#E1306C';

const EMOJIS = ['😀', '❤️', '🔥', '✨', '😍', '😂', '🥳', '🙌', '🌊', '🍕'];

function flash(message: string) {
  useNotificationStore.getState().flash(message);
}

const AUDIENCE_LABEL: Record<AudienceChoice, string> = {
  everyone: 'Everyone',
  close_friends: 'Close Friends',
  only_me: 'Only Me',
};

const AUDIENCE_VALUE: Record<AudienceChoice, PostAudience> = {
  everyone: 'EVERYONE',
  close_friends: 'CLOSE_FRIENDS',
  only_me: 'CLOSE_FRIENDS',
};

export default function ReelShare() {
  const insets = useSafeAreaInsets();
  const keyboardPad = useKeyboardPadding();
  const keyboardHeight = useKeyboardHeight();
  const keyboardOpen = keyboardHeight > 0;
  const { width: winW, height: winH, gutter, contentMax, tablet, landscape, touchTarget } = useLayout();
  const twoColumn = tablet && landscape;
  const videoHeight = tablet
    ? Math.min(460, Math.max(260, winH * 0.48))
    : Math.min(280, Math.max(170, winH * 0.3));
  const pageMax = tablet ? Math.min(winW, contentMax) : contentMax;

  // Same caption as the former Post Caption page.
  const caption = useCreateStore((state) => state.caption);
  const invalidCaption = captionIssue(caption);
  const setCaption = useCreateStore((state) => state.setCaption);
  const tags = useCreateStore((state) => state.tags);
  const location = useCreateStore((state) => state.location);
  const settings = useCreateStore((state) => state.settings);

  const [cover, setCover] = useState<string | null>(peekReelDraft().cover);
  const [audioTitle, setAudioTitle] = useState(
    (() => {
      const a = peekReelDraft().audio;
      return a ? `${a.title}${a.artist ? ` · ${a.artist}` : ''}` : '';
    })(),
  );
  const [audience, setAudience] = useState<AudienceChoice>(() => peekPostDraft().audience ?? 'everyone');
  const [reelAdvanced, setReelAdvanced] = useState<ReelAdvanced>(() => ({
    ...DEFAULT_REEL_ADVANCED,
    ...peekReelDraft().advanced,
  }));
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [gifOpen, setGifOpen] = useState(false);
  const [mentionOpen, setMentionOpen] = useState(false);
  const [mentionQuery, setMentionQuery] = useState('');
  const [mentionUsers, setMentionUsers] = useState<{ username: string; displayName: string }[]>([]);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const inputRef = useRef<TextInput>(null);
  const overlayCaptureRef = useRef<ReelOverlayCaptureHandle>(null);
  const [overlaySize, setOverlaySize] = useState({ width: 360, height: 640 });

  const draft = peekReelDraft();
  const video = draft.video;

  // Refresh rows that live on other pages when coming back here.
  useFocusEffect(
    useCallback(() => {
      const current = peekReelDraft();
      setCover(current.cover);
      setAudioTitle(
        current.audio ? `${current.audio.title}${current.audio.artist ? ` · ${current.audio.artist}` : ''}` : '',
      );
      setAudience(peekPostDraft().audience ?? 'everyone');
      setReelAdvanced({ ...DEFAULT_REEL_ADVANCED, ...current.advanced });
    }, []),
  );

  /* ---------------- Mention picker (real accounts, same as Tag People) ---------------- */
  useEffect(() => {
    if (!mentionOpen) return;
    let alive = true;
    const timer = setTimeout(() => {
      const query = mentionQuery.trim();
      const request = query ? searchAll(query).then((r) => r.users) : fetchSearchSuggestions().then((r) => r.users);
      request
        .then((users) => {
          if (alive) setMentionUsers(users.slice(0, 12).map((u) => ({ username: u.username, displayName: u.displayName })));
        })
        .catch(() => {
          if (alive) setMentionUsers([]);
        });
    }, 250);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [mentionOpen, mentionQuery]);

  const appendText = (value: string) => {
    const current = useCreateStore.getState().caption;
    const needsSpace = current.length > 0 && !/\s$/.test(current);
    setCaption(limitTextEdit(current, `${current}${needsSpace ? ' ' : ''}${value}`, CAPTION_LIMIT));
  };

  const onPickGif = (gif: GiphyGif) => {
    appendText(gifUrl(gif));
    setGifOpen(false);
    flash('GIF added to caption');
  };

  const onPickMention = (username: string) => {
    appendText(`@${username} `);
    setMentionOpen(false);
    setMentionQuery('');
    inputRef.current?.focus();
  };

  const onSmiley = () => {
    // Opens the keyboard and shows a quick emoji strip for the caption.
    setEmojiOpen((open) => !open);
    inputRef.current?.focus();
  };

  const onImageIcon = () => setGifOpen(true);

  /* ---------------- Navigation ---------------- */
  const goEditor = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/create/reel/edit' as never);
  };

  const open = (path: string) => {
    if (publishing) return;
    router.push(path as never);
  };

  /* ---------------- Share (top and bottom) ---------------- */
  const onShare = async () => {
    if (invalidCaption) return;
    if (inFlight.current) return;
    const current = peekReelDraft();
    const store = useCreateStore.getState();
    const fallback = store.media[0];
    const sourceVideo = current.video ?? fallback?.uri ?? null;
    if (!sourceVideo) {
      setError('Pick a video first.');
      return;
    }
    const mix = current.mix ?? { originalVolume: 20, musicVolume: 90 };
    const videoVolume = Math.max(0, Math.min(1, mix.originalVolume / 100));
    const musicVolume = Math.max(0, Math.min(1, mix.musicVolume / 100));
    const trimLength = current.trim.end > current.trim.start ? current.trim.end - current.trim.start : 0;
    const duration = trimLength > 0 ? trimLength : current.duration || 15;
    const media: CreateMedia = {
      uri: sourceVideo,
      type: 'video',
      width: 1080,
      height: 1920,
      duration,
    };
    const music: CreateMusic | null = current.audio
      ? {
          id: current.audio.id,
          title: current.audio.title,
          artist: current.audio.artist,
          previewUrl: current.audio.url,
          duration: current.audio.duration ?? duration,
          trackDuration: current.audio.duration,
        }
      : null;

    inFlight.current = true;
    setPublishing(true);
    setError(null);
    try {
      let finalMedia = media;
      const overlayCount = current.texts.length + current.stickers.length;
      const segments = getReelExportSegments(current);
      const shouldExport = Platform.OS !== 'web' && needsReelExport(segments, overlayCount, current.duration || duration);
      if (shouldExport) {
        // The native editor SDK is not part of Esogram. Preserve export using
        // dimensions from the selected media when available, otherwise 9:16.
        const videoInfo = (null as unknown) as { width: number; height: number } | null;
        let captured: CapturedReelOverlay[] = [];
        if (overlayCount > 0) {
          if (!overlayCaptureRef.current) {
            throw new Error('Could not render the text and sticker edits. Try again.');
          }
          const aspect = videoInfo?.width && videoInfo?.height
            ? videoInfo.width / videoInfo.height
            : fallback?.width && fallback?.height
              ? fallback.width / fallback.height
              : 9 / 16;
          const renderWidth = 360;
          const renderHeight = Math.max(160, Math.round(renderWidth / aspect));
          setOverlaySize({ width: renderWidth, height: renderHeight });
          await Promise.all(
            current.stickers
              .filter((item) => item.type === 'gif' && item.data.giphyUrl)
              .map((item) => Image.prefetch(item.data.giphyUrl as string)),
          ).catch(() => {});
          await new Promise<void>((resolve) => {
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
          });
          captured = await overlayCaptureRef.current.captureAll();
          if (captured.length !== overlayCount) {
            throw new Error('Could not render all text and sticker edits. Try again.');
          }
        }
        const exported = await exportReelVideo(sourceVideo, segments, captured);
        finalMedia = {
          ...finalMedia,
          uri: exported.uri,
          duration: exported.durationSec,
          width: videoInfo?.width || finalMedia.width,
          height: videoInfo?.height || finalMedia.height,
          editedExport: true,
        };
      }
      // Without a server, save the reel on this device so it still appears in
      // Profile > Reels and opens in the Reels player.
      if (!isUploadApiConfigured) {
        const profile = useProfileStore.getState();
        const reelId = profile.addReel(current.cover ?? finalMedia.uri, store.caption, {
          video: finalMedia.uri,
          audioId: current.audio?.id,
          audioName: current.audio ? `${current.audio.title}${current.audio.artist ? ` · ${current.audio.artist}` : ''}` : undefined,
          videoVolume,
          musicVolume,
          tagged: store.tags.map((tag) => tag.username),
          tagPins: store.tags.map((tag) => ({
            username: tag.username,
            x: tag.x,
            y: tag.y,
            time: tag.time ?? 0,
            track: tag.track ?? [],
          })),
          location: store.location?.name,
          allowDownloads: reelAdvanced.allowDownloads,
        });
        // Add the same video to the Feed so every surface shows the new reel.
        if (reelId && !store.settings.hideFromFeed) {
          const localPost: FeedPost = {
            id: reelId,
            author: {
              id: profile.me,
              username: profile.me,
              avatar: profile.users[profile.me]?.avatar ?? '',
              isVerified: profile.users[profile.me]?.isVerified,
            },
            media: [{ id: `${reelId}-video`, type: 'video', url: finalMedia.uri, thumbnail: current.cover ?? finalMedia.uri }],
            image: current.cover ?? finalMedia.uri,
            caption: store.caption,
            tags: (store.caption.match(/#[\w]+/g) ?? []).map((tag) => tag.slice(1)),
            taggedUsers: store.tags.map((tag) => tag.username),
            location: store.location?.name,
            locationId: store.location?.id,
            createdAt: new Date().toISOString(),
            likes: 0,
            likedByMe: false,
            savedByMe: false,
            comments: [],
            audio: current.audio
              ? {
                  id: current.audio.id,
                  name: current.audio.title,
                  artist: current.audio.artist,
                  videoVolume,
                  musicVolume,
                }
              : undefined,
            allowDownloads: reelAdvanced.allowDownloads,
          };
          useFeedStore.getState().prependPost(localPost);
        }
        await useReelsStore.getState().load();
        useReelsStore.getState().setCurrentIndex(0);
        void useExploreStore.getState().refresh();
        store.clearCreate();
        clearReelDraft();
        // Open Home on the new reel at once.
        requestHomePostFocus(reelId);
        router.replace('/home' as never);
        return;
      }
      const abort = new AbortController();
      const result = await publishVideoReel({
        media: finalMedia,
        cover: current.cover,
        caption: store.caption,
        music,
        videoVolume,
        musicVolume,
        audioId: current.audio?.id,
        audioName: current.audio?.title,
        taggedUsers: store.tags.map((tag) => ({
          username: tag.username,
          x: tag.x,
          y: tag.y,
          time: tag.time ?? 0,
          track: tag.track ?? [],
        })),
        locationId: store.location?.id,
        audience: AUDIENCE_VALUE[audience],
        allowComments: !reelAdvanced.commentsOff,
        hideFromFeed: store.settings.hideFromFeed,
        allowDownloads: reelAdvanced.allowDownloads,
        signal: abort.signal,
        onProgress: () => {},
        onPublish: () => {},
      });
      if (result.moderation?.status === 'blocked') {
        setError('This media cannot be shared. Choose a different video.');
        return;
      }
      const row = result.row;
      if (!row?.id || row.media_type !== 'video') {
        throw new Error('The server did not confirm the reel.');
      }
      // Show the new reel in Feed + Profile > Reels right away.
      const reelsStore = useReelsStore.getState();
      await reelsStore.load();
      reelsStore.addPublished(reelFromPostRow({
        ...row,
        sensitive: result.moderation?.status === 'sensitive' || row.sensitive,
      }));
      if (!store.settings.hideFromFeed) useFeedStore.getState().prependPost(feedPostFromRow(row));
      void useExploreStore.getState().refresh();
      store.clearCreate();
      clearReelDraft();
      // Open Home on the new reel at once.
      requestHomePostFocus(row.id);
      router.replace('/home' as never);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not share the reel. Try again.');
    } finally {
      inFlight.current = false;
      setPublishing(false);
    }
  };

  const tagValue = tags.length ? `Tagged ${tags.length} ${tags.length === 1 ? 'person' : 'people'}` : undefined;
  const locationValue = location ? `${location.name}${location.country ? `, ${location.country}` : ''}` : undefined;
  const scheduled = Boolean(reelAdvanced.scheduleEnabled && reelAdvanced.scheduledAt);
  const advancedValue = scheduled
    ? `Scheduled · ${reelAdvanced.scheduledAt?.date} ${reelAdvanced.scheduledAt?.time}`
    : reelAdvanced.hideLikesThisPost || reelAdvanced.commentsOff || reelAdvanced.hideLikesAll || !reelAdvanced.allowDownloads
      ? 'Custom'
      : undefined;
  const shareLabel = scheduled ? 'Schedule' : 'Share';

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <ReelOverlayCapture
        ref={overlayCaptureRef}
        texts={draft.texts}
        stickers={draft.stickers}
        width={overlaySize.width}
        height={overlaySize.height}
      />
      {/* Top bar: Back, Share Reel, Share pill */}
      <View style={[styles.topBar, { paddingHorizontal: gutter }]}>
        <Pressable
          style={styles.backBtn}
          onPress={goEditor}
          disabled={publishing || !!invalidCaption}
          accessibilityRole="button"
          accessibilityLabel="Back to Reel Editor">
          <Ionicons name="chevron-back" size={30} color={TEXT} />
        </Pressable>
        <Text style={styles.topTitle}>Share Reel</Text>
        <Pressable
          style={[styles.topShare, publishing ? styles.disabled : null]}
          onPress={() => void onShare()}
          disabled={publishing || !!invalidCaption}
          accessibilityRole="button"
          accessibilityLabel="Share reel">
          <Text style={styles.topShareText}>{publishing ? 'Sharing…' : shareLabel}</Text>
        </Pressable>
      </View>

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          style={styles.flex}
          contentContainerStyle={{ paddingBottom: insets.bottom + 24 + keyboardPad }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
          showsVerticalScrollIndicator={false}>
          <View style={[styles.shareBody, { maxWidth: pageMax, paddingHorizontal: gutter }, twoColumn ? styles.shareBodyRow : null]}>
            {/* Video box: empty placeholder for the user's own video, or their video */}
            <Pressable
              style={[styles.videoBox, { height: videoHeight }, twoColumn ? styles.videoBoxWide : null]}
              onPress={goEditor}
              accessibilityRole="button"
              accessibilityLabel="Open Reel Editor full screen">
              {video ? (
                <Video
                  key={video}
                  source={{ uri: video }}
                  style={styles.userVideo}
                  resizeMode={ResizeMode.CONTAIN}
                  isMuted
                  isLooping
                  shouldPlay
                  useNativeControls={false}
                />
              ) : (
                <View style={styles.emptyVideo} pointerEvents="none">
                  <Ionicons name="camera-outline" size={tablet ? 68 : 56} color={BOX_BORDER} />
                  <Text style={[styles.emptyText, { fontSize: tablet ? 18 : 16 }]}>{'USER VIDEO WILL GO HERE\n- EMPTY'}</Text>
                </View>
              )}
            </Pressable>

            <View style={[styles.fieldsCol, twoColumn ? styles.fieldsColWide : null]}>
          {/* Caption: EMPTY by default; user types their own */}
          <View style={[styles.captionSection, { paddingHorizontal: twoColumn ? 0 : 16 }]}>
            <TextInput
              ref={inputRef}
              style={styles.captionInput}
              value={caption}
              onChangeText={(value) => setCaption(limitTextEdit(caption, value, CAPTION_LIMIT))}
              placeholder="Write a caption..."
              placeholderTextColor={MUTED}
              multiline
              textAlignVertical="top"
              accessibilityLabel="Write a caption"
            />
            {invalidCaption ? <Text accessibilityLiveRegion="polite">{invalidCaption}</Text> : null}

            {/* Colored caption icons: image, GIF, smiley, @ mention, location pin */}
            <View style={styles.captionIcons}>
              <Pressable style={styles.captionIcon} onPress={onImageIcon} accessibilityRole="button" accessibilityLabel="Add image or GIF to caption">
                <Ionicons name="image-outline" size={26} color={ICON_IMAGE} />
              </Pressable>
              <Pressable style={styles.captionIcon} onPress={() => setGifOpen(true)} accessibilityRole="button" accessibilityLabel="Add GIF to caption">
                <View style={styles.gifBadge}>
                  <Text style={styles.gifBadgeText}>GIF</Text>
                </View>
              </Pressable>
              <Pressable style={styles.captionIcon} onPress={onSmiley} accessibilityRole="button" accessibilityLabel="Add emoji to caption">
                <Ionicons name="happy-outline" size={27} color={TEXT} />
              </Pressable>
              <Pressable style={styles.captionIcon} onPress={() => setMentionOpen(true)} accessibilityRole="button" accessibilityLabel="Mention someone">
                <Ionicons name="at-circle-outline" size={27} color={TEXT} />
              </Pressable>
              <Pressable style={styles.captionIcon} onPress={() => open('/create/add-location')} accessibilityRole="button" accessibilityLabel="Add location">
                <Ionicons name="location-outline" size={27} color={TEXT} />
              </Pressable>
            </View>

            {emojiOpen ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.emojiRow}>
                {EMOJIS.map((emoji) => (
                  <Pressable
                    key={emoji}
                    style={styles.emojiBtn}
                    onPress={() => setCaption(limitTextEdit(caption, `${caption}${emoji}`, CAPTION_LIMIT))}
                    accessibilityRole="button"
                    accessibilityLabel={`Add ${emoji}`}>
                    <Text style={styles.emojiText}>{emoji}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            ) : null}
          </View>

          {/* Rows: same style as Post Caption, colored icons */}
          <View style={styles.rows}>
            <Row
              ionicon="person-add-outline"
              iconColor={ICON_TAG}
              label="Tag people"
              value={tagValue}
              onPress={() => open('/create/tag-people?reel=1')}
            />
            <Row
              ionicon="location-outline"
              iconColor={ICON_LOCATION}
              label="Add location"
              value={locationValue}
              onPress={() => open('/create/add-location')}
            />
            <Row
              ionicon="musical-notes"
              iconColor={ICON_MUSIC}
              label="Add music"
              value={audioTitle || undefined}
              onPress={() => open('/reel/audio?from=share')}
            />
            <Row
              ionicon="people-outline"
              iconColor={ICON_AUDIENCE}
              label="Audience"
              value={AUDIENCE_LABEL[audience]}
              onPress={() => open('/create/audience')}
            />
            <Row
              ionicon="options-outline"
              iconColor={ICON_ADVANCED}
              label="Advanced settings"
              value={advancedValue}
              onPress={() => open('/reel/advanced-settings')}
            />
            <Row
              ionicon="image-outline"
              iconColor={ICON_COVER}
              label="Add cover"
              thumbnail={cover}
              onPress={() => open('/reel/cover')}
              last
            />
          </View>

          {error ? <Text style={styles.errorText}>{error}</Text> : null}
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Bottom Share: hidden while typing so the caption sits on the keyboard */}
      {!keyboardOpen ? (
      <View style={[styles.bottomBar, { paddingBottom: insets.bottom + 12, paddingHorizontal: gutter }]}>
        <Pressable
          style={[styles.shareBtn, { minHeight: touchTarget === 48 ? 52 : 50, maxWidth: pageMax, alignSelf: 'center', width: '100%' }, publishing ? styles.disabled : null]}
          onPress={() => void onShare()}
          disabled={publishing || !!invalidCaption}
          accessibilityRole="button"
          accessibilityLabel="Share reel"
          accessibilityState={{ disabled: publishing }}>
          {publishing ? (
            <ActivityIndicator color={WHITE} />
          ) : (
            <Text style={styles.shareText}>{shareLabel}</Text>
          )}
        </Pressable>
      </View>
      ) : null}

      {/* GIF picker (former GIPHY sheet) */}
      <GiphyPickerSheet
        visible={gifOpen}
        mode="reel"
        initialTab="gifs"
        onClose={() => setGifOpen(false)}
        onPick={onPickGif}
      />

      {/* Mention picker sheet */}
      <Modal visible={mentionOpen} transparent animationType="slide" onRequestClose={() => setMentionOpen(false)}>
        <KeyboardAvoidingView
          style={[styles.sheetRoot, { paddingBottom: keyboardPad }]}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Pressable style={styles.sheetBackdrop} onPress={() => setMentionOpen(false)} accessibilityLabel="Close mention picker" />
          <View style={[styles.sheetPanel, { paddingBottom: insets.bottom + keyboardPad + 12 }]}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Mention someone</Text>
            <View style={styles.mentionSearch}>
              <Ionicons name="search" size={19} color={MUTED} />
              <TextInput
                value={mentionQuery}
                onChangeText={setMentionQuery}
                placeholder="Search people"
                placeholderTextColor={MUTED}
                style={styles.mentionInput}
                autoCapitalize="none"
                autoCorrect={false}
                accessibilityLabel="Search people to mention"
              />
            </View>
            <ScrollView style={styles.mentionList} keyboardShouldPersistTaps="handled">
              {mentionUsers.length === 0 ? (
                <Text style={styles.mentionEmpty}>No people found.</Text>
              ) : (
                mentionUsers.map((user) => (
                  <Pressable
                    key={user.username}
                    style={styles.mentionRow}
                    onPress={() => onPickMention(user.username)}
                    accessibilityRole="button"
                    accessibilityLabel={`Mention ${user.username}`}>
                    <View style={styles.mentionAvatar}>
                      <Ionicons name="person" size={18} color={MUTED} />
                    </View>
                    <View style={styles.mentionInfo}>
                      <Text style={styles.mentionUsername}>@{user.username}</Text>
                      <Text style={styles.mentionName} numberOfLines={1}>{user.displayName}</Text>
                    </View>
                  </Pressable>
                ))
              )}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

function Row({
  ionicon,
  iconColor,
  label,
  value,
  thumbnail,
  onPress,
  last,
}: {
  ionicon: keyof typeof Ionicons.glyphMap;
  iconColor: string;
  label: string;
  value?: string;
  thumbnail?: string | null;
  onPress: () => void;
  last?: boolean;
}) {
  return (
    <Pressable
      style={[styles.row, last ? styles.rowLast : null]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={value ? `${label}, ${value}` : label}>
      <Ionicons name={ionicon} size={25} color={iconColor} />
      <Text style={styles.rowLabel} numberOfLines={1}>
        {label}
      </Text>
      {thumbnail ? <Image source={{ uri: thumbnail }} style={styles.rowThumb} resizeMode="cover" /> : null}
      {value ? (
        <Text style={styles.rowValue} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      <Ionicons name="chevron-forward" size={20} color={MUTED} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: WHITE },
  flex: { flex: 1 },
  topBar: {
    height: 58,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: LINE,
  },
  backBtn: { width: 44, height: 48, alignItems: 'center', justifyContent: 'center' },
  topTitle: { flex: 1, textAlign: 'center', color: TEXT, fontSize: 21, fontFamily: fonts2026.sansBold },
  topShare: {
    minWidth: 82,
    height: 44,
    borderRadius: 20,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    marginRight: 4,
  },
  topShareText: { color: WHITE, fontSize: 16, fontFamily: fonts2026.sansSemiBold },
  disabled: { opacity: 0.6 },
  shareBody: {
    width: '100%',
    alignSelf: 'center',
  },
  shareBodyRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 24,
    paddingTop: 8,
  },
  videoBoxWide: { flex: 1.05, marginTop: 6 },
  fieldsCol: { width: '100%' },
  fieldsColWide: { flex: 1.1, minWidth: 300 },
  videoBox: {
    marginTop: 14,
    marginHorizontal: 0,
    borderRadius: 16,
    backgroundColor: BOX_BG,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: BOX_BORDER,
    overflow: 'hidden',
  },
  userVideo: { width: '100%', height: '100%' },
  emptyVideo: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 16 },
  emptyText: {
    color: MUTED,
    fontSize: 16,
    lineHeight: 22,
    letterSpacing: 0.4,
    textAlign: 'center',
    fontFamily: fonts2026.sansMedium,
  },
  captionSection: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: LINE,
  },
  captionInput: {
    minHeight: 64,
    fontSize: 17,
    color: TEXT,
    fontFamily: fonts2026.sans,
    paddingTop: 0,
    paddingBottom: 0,
  },
  captionIcons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 20,
    marginTop: 10,
  },
  captionIcon: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  gifBadge: {
    width: 28,
    height: 24,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: TEXT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gifBadgeText: { color: TEXT, fontSize: 10, fontFamily: fonts2026.sansBold },
  emojiRow: { gap: 8, paddingTop: 10, paddingBottom: 2 },
  emojiBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: BOX_BG,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emojiText: { fontSize: 21 },
  rows: { backgroundColor: WHITE },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 56,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: LINE,
  },
  rowLast: { borderBottomWidth: 0 },
  rowLabel: { flex: 1, color: TEXT, fontSize: 17, fontFamily: fonts2026.sans },
  rowValue: { color: MUTED, fontSize: 15, fontFamily: fonts2026.sans, maxWidth: 150 },
  rowThumb: { width: 34, height: 44, borderRadius: 6, backgroundColor: BOX_BG },
  errorText: {
    color: '#EF4444',
    fontSize: 14,
    textAlign: 'center',
    marginTop: 12,
    paddingHorizontal: 18,
    fontFamily: fonts2026.sansMedium,
  },
  bottomBar: {
    paddingHorizontal: 18,
    paddingTop: 8,
    backgroundColor: WHITE,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: LINE,
  },
  shareBtn: {
    height: 52,
    borderRadius: 14,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shareText: { color: WHITE, fontSize: 18, fontFamily: fonts2026.sansSemiBold },
  sheetRoot: { flex: 1, justifyContent: 'flex-end' },
  sheetBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.4)' },
  sheetPanel: {
    maxHeight: '72%',
    backgroundColor: WHITE,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 24,
  },
  sheetHandle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#D0D0D0', marginBottom: 10 },
  sheetTitle: { color: TEXT, fontSize: 18, fontFamily: fonts2026.sansBold, marginBottom: 8 },
  mentionSearch: {
    height: 44,
    borderRadius: 12,
    backgroundColor: BOX_BG,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
  },
  mentionInput: { flex: 1, color: TEXT, fontSize: 16, paddingVertical: 0, fontFamily: fonts2026.sans },
  mentionList: { marginTop: 8 },
  mentionEmpty: { color: MUTED, fontSize: 14, textAlign: 'center', paddingVertical: 20, fontFamily: fonts2026.sans },
  mentionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: LINE,
  },
  mentionAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: BOX_BG,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mentionInfo: { flex: 1 },
  mentionUsername: { color: TEXT, fontSize: 15, fontFamily: fonts2026.sansSemiBold },
  mentionName: { color: MUTED, fontSize: 13, fontFamily: fonts2026.sans },
});
