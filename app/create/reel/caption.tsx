/**
 * Caption step — /create/caption (esogram://create/caption)
 *
 * The last stop of the flow. Share publishes:
 *   POST /api/uploads -> POST /api/posts -> the device store -> /post/:newPostId
 * A post reaches the feed only when the Worker has the row, because the home
 * screen reads GET /api/home. Without an API the post stays on the device.
 *
 * Sub-links, all functional:
 *   Tag People        -> /create/tag-people
 *   Add Location      -> /create/add-location
 *   Add Music         -> /create/add-music
 *   Add Reminder      -> sheet with quick choices
 *   Advanced Settings -> /create/advanced-settings
 */
import { CAPTION_LIMIT, captionIssue, characterCount, limitTextEdit } from '@/lib/textLimits';
import { useIsFocused, usePreventRemove } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useEvent } from 'expo';
import { useLocalSearchParams } from 'expo-router';
import { useVideoPlayer, VideoView, type VideoSource } from 'expo-video';
import * as VideoThumbnails from 'expo-video-thumbnails';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useCreateStore, type CreateAudience } from '@/store/createStore';
import { useMediaPickerStore } from '@/store/mediaPickerStore';
import { useTagStore } from '@/store/tagStore';
import { createPost, updatePostCaption } from '@/lib/api';
import { attachPostLocation } from '@/lib/locationApi';
import { toImageSource } from '@/lib/feed';
import { isUploadApiConfigured, uploadMedia, validateMedia } from '@/lib/uploads';
import { preparePostMedia } from '@/lib/media/postPhoto';
import { DEFAULT_QUALITY, optimizeMedia } from '@/lib/media';
import { publishVideoReel } from '@/lib/media/publishReel';
import { clampVolume, getTrackStreamUrl } from '@/lib/audioPlayback';
import { reelFromPostRow } from '@/lib/reels';
import { useFeedStore } from '@/store/feedStore';
import { feedPostFromRow, type PostRow } from '@/lib/feed';
import { useLocationStore } from '@/store/locationStore';
import { useProfileStore } from '@/store/profileStore';
import { useReelsStore } from '@/store/reelsStore';
import { useExploreStore } from '@/store/exploreStore';
import { guardRestrictedAction } from '@/lib/restrictedActions';
import { CreateMediaView } from '@/components/create/CreateMediaView';
import { MentionSuggestions } from '@/components/MentionSuggestions';
import { applyMention, findActiveMention } from '@/utils/parseMentions';
import { placeCursorAt } from '@/utils/textCursor';
import { CreateHeader, ProgressBar } from '@/components/create/ui';
import { ListRow, Notice, PrimaryButton, Sheet, useNotice } from '@/components/profile/ui';
import { generatePostLink } from '@/utils/deepLink';
import { openCreateStoryFlow } from '@/src/navigation/createFlow';
import { go, goBack, goProfileAfterCreate, goReplace } from '@/utils/navigation';

const AUDIENCES: CreateAudience[] = ['Everyone', 'Followers only', 'Close friends'];
// The label on the Audience row and the value the Worker stores.
const AUDIENCE_VALUE: Record<CreateAudience, 'EVERYONE' | 'FRIENDS' | 'SUBSCRIBERS' | 'ONLY_ME' | 'FOLLOWERS_ONLY' | 'CLOSE_FRIENDS'> = {
  Everyone: 'EVERYONE',
  Friends: 'FRIENDS',
  Subscribers: 'SUBSCRIBERS',
  'Only you': 'ONLY_ME',
  'Followers only': 'FOLLOWERS_ONLY',
  'Close friends': 'CLOSE_FRIENDS',
};
// The reel caption page is dark, as in the brief, whatever the app theme is.
const REEL = { background: '#0B0B0B', card: '#1C1C1E', text: '#FFFFFF', muted: '#9A9A9E', blue: '#0A84FF' };
const REMINDERS = ['In 1 hour', 'Tonight', 'Tomorrow morning', 'Next week'];
// The placeholder changes on every visit, as the brief asks.
const CAPTION_PLACEHOLDERS = [
  'Add a caption for your post',
  'Start the conversation…',
  'What do you think of this?',
];
// The count appears near the end of the limit, not on every keystroke.
const CAPTION_COUNT_FROM = 2000;
// The apps a post can also go to. The switches record the choice only.
const SHARE_TARGETS = [
  ['facebook', 'Facebook'],
  ['threads', 'Threads'],
  ['whatsapp', 'WhatsApp'],
] as const;

export default function CreateCaptionScreen() {
  const params = useLocalSearchParams<{
    kind?: string;
    effectId?: string;
    audioId?: string;
    audioName?: string;
    /** Present when the page edits a post that already exists. */
    postId?: string;
    /** The current words of that post, so the page opens with them. */
    caption?: string;
    /** The post's first picture, so the editor shows what it edits. */
    thumb?: string;
    /** The current place of that post, so the editor can change or remove it. */
    location?: string;
    locationId?: string;
  }>();
  const editPostId = typeof params.postId === 'string' ? params.postId : '';
  const editLocation = typeof params.location === 'string' ? params.location : '';
  const editLocationId = typeof params.locationId === 'string' ? params.locationId : '';
  // Edit mode: no picker, no draft, no new post. Only the caption and location change.
  const editing = Boolean(editPostId);
  const effectId = typeof params.effectId === 'string' ? params.effectId : undefined;
  const audioId = typeof params.audioId === 'string' ? params.audioId : undefined;
  const audioName = typeof params.audioName === 'string' ? params.audioName : undefined;
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { gutter, mediaWidth } = useLayout();
  const me = useProfileStore((state) => state.me);
  const addPost = useProfileStore((state) => state.addPost);
  const addReel = useProfileStore((state) => state.addReel);

  const kind = useCreateStore((state) => state.kind);
  const media = useCreateStore((state) => state.media);
  const caption = useCreateStore((state) => state.caption);
  const tags = useCreateStore((state) => state.tags);
  const location = useCreateStore((state) => state.location);
  const setSelectedLocation = useLocationStore((state) => state.setSelectedLocation);
  const clearLocation = () => {
    useCreateStore.getState().setLocation(null);
    setSelectedLocation(null);
  };
  const music = useCreateStore((state) => state.music);
  const videoVolume = useCreateStore((state) => state.videoVolume);
  const musicVolume = useCreateStore((state) => state.musicVolume);
  const reminder = useCreateStore((state) => state.reminder);
  const settings = useCreateStore((state) => state.settings);
  const reelCover = useCreateStore((state) => state.reelCover);
  const setReelCover = useCreateStore((state) => state.setReelCover);
  const shareTo = useCreateStore((state) => state.shareTo);
  const audience = useCreateStore((state) => state.audience);
  const progress = useCreateStore((state) => state.progress);
  const invalidCaption = captionIssue(caption);
  const setCaption = useCreateStore((state) => state.setCaption);
  const setSetting = useCreateStore((state) => state.setSetting);
  const setShareTo = useCreateStore((state) => state.setShareTo);
  const setAudience = useCreateStore((state) => state.setAudience);
  const setReminder = useCreateStore((state) => state.setReminder);
  const setProgress = useCreateStore((state) => state.setProgress);
  const saveDraft = useCreateStore((state) => state.saveDraft);
  const clearCreate = useCreateStore((state) => state.clearCreate);
  const { notice, show } = useNotice();

  const [audienceSheet, setAudienceSheet] = useState(false);
  const [reminderSheet, setReminderSheet] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishedReelId, setPublishedReelId] = useState<string | null>(null);
  const publishInFlight = useRef(false);
  const uploadController = useRef<AbortController | null>(null);
  const [uploadLabel, setUploadLabel] = useState('');
  const [captionPlaceholder] = useState(
    () => CAPTION_PLACEHOLDERS[Math.floor(Math.random() * CAPTION_PLACEHOLDERS.length)]
  );
  const [canCancel, setCanCancel] = useState(false);
  const [published, setPublished] = useState<{ id: string; serverId?: string; sensitive: boolean; shareLink: boolean } | null>(null);
  // The Smart Media Engine runs at its default quality; there is no picker.
  const [publishError, setPublishError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<TextInput>(null);
  // The reel page plays the clip in place, with a play/pause button and a mute
  // switch over it, and a row of frames the cover can be picked from.
  const [reelPlaying, setReelPlaying] = useState(false);
  const [reelMuted, setReelMuted] = useState(true);
  const [coverFrames, setCoverFrames] = useState<string[]>([]);

  const flow = typeof params.kind === 'string' ? params.kind : kind;
  const isReel = kind === 'reel' || flow === 'reel';
  const isStory = kind === 'story' || flow === 'story';
  const newPost = !editing && !isReel && !isStory;
  // A video post shows one wide card above the caption rows.
  const isVideoPost = newPost && media[0]?.type === 'video';
  const reviewWidth = (mediaWidth - 2 * gutter) * (media.length === 1 ? 0.52 : 0.36);
  const reelClip = isReel ? media[0] : undefined;
  const reelVideoUri = reelClip?.type === 'video' ? reelClip.uri : null;
  const reelPlayer = useVideoPlayer((reelVideoUri ?? null) as VideoSource, (instance) => {
    instance.loop = true;
    instance.muted = true;
  });
  const musicPlayer = useVideoPlayer(null, (instance) => {
    instance.loop = true;
    instance.volume = musicVolume;
  });
  const { status: musicStatus } = useEvent(musicPlayer, 'statusChange', {
    status: musicPlayer.status,
  });
  const focused = useIsFocused();
  const musicUrl = music ? getTrackStreamUrl(music) : null;
  usePreventRemove(!editing && !isStory && publishing, () => {});

  // The reel loops while the page is on top; the button in the middle pauses it.
  // Do not pause in the cleanup: useVideoPlayer releases the native player when
  // the screen closes, and pausing a released object crashes Android.
  useEffect(() => {
    if (!isReel || !reelClip) return;
    setReelPlaying(true);
  }, [isReel, reelClip]);

  useEffect(() => {
    reelPlayer.muted = reelMuted || clampVolume(videoVolume) <= 0;
    reelPlayer.volume = clampVolume(videoVolume);
  }, [reelMuted, reelPlayer, videoVolume]);

  useEffect(() => {
    if (!reelVideoUri) return;
    try {
      if (focused && reelPlaying) reelPlayer.play();
      else reelPlayer.pause();
    } catch {
      // A closing screen may already own the release; nothing to stop.
    }
  }, [focused, reelPlaying, reelPlayer, reelVideoUri]);

  useEffect(() => {
    if (!musicUrl) {
      try {
        musicPlayer.pause();
      } catch {
        // The track was removed while the caption page was closing.
      }
      return;
    }
    try {
      musicPlayer.replace({ uri: musicUrl });
    } catch {
      // A missing preview must not stop the caption page.
    }
  }, [musicPlayer, musicUrl]);

  useEffect(() => {
    musicPlayer.muted = reelMuted || clampVolume(musicVolume) <= 0;
    musicPlayer.volume = clampVolume(musicVolume);
  }, [musicPlayer, musicVolume, reelMuted]);

  useEffect(() => {
    if (!musicUrl) return;
    try {
      if (isReel && focused && reelPlaying) musicPlayer.play();
      else musicPlayer.pause();
    } catch {
      // Nothing to stop after the screen has gone.
    }
  }, [focused, isReel, musicPlayer, musicStatus, musicUrl, reelPlaying]);

  // Cover stills: six real frames of the clip on a phone, the poster on web.
  useEffect(() => {
    let alive = true;
    if (!reelClip || reelClip.type !== 'video' || !reelVideoUri) {
      setCoverFrames([]);
      return () => {
        alive = false;
      };
    }
    const poster = reelClip.thumbnail;
    if (Platform.OS === 'web') {
      setCoverFrames(Array.from({ length: 6 }, () => poster ?? reelVideoUri));
      return () => {
        alive = false;
      };
    }
    void (async () => {
      const seconds = Math.max(1, Number(reelClip.duration) || 15);
      const list: string[] = [];
      for (let index = 0; index < 6; index += 1) {
        try {
          const frame = await VideoThumbnails.getThumbnailAsync(reelVideoUri, {
            time: Math.round(((seconds * index) / 5) * 1000),
            quality: 0.6,
          });
          list.push(frame.uri);
        } catch {
          // A frame the phone cannot decode keeps the frames already made.
        }
      }
      if (!alive) return;
      setCoverFrames(list.length ? list : poster ? [poster] : []);
    })();
    return () => {
      alive = false;
    };
  }, [reelClip, reelVideoUri]);

  const chooseCover = (uri: string) => {
    setReelCover(uri);
    show('Cover updated');
  };

  /** The frame on screen right now becomes the reel cover. */
  const applyCurrentFrameAsCover = async () => {
    if (!reelClip || !reelVideoUri) return;
    if (Platform.OS === 'web') {
      chooseCover(reelClip.thumbnail ?? reelVideoUri);
      return;
    }
    try {
      const frame = await VideoThumbnails.getThumbnailAsync(reelVideoUri, {
        time: Math.max(0, Math.round(reelPlayer.currentTime * 1000)),
        quality: 0.7,
      });
      chooseCover(frame.uri);
    } catch {
      show('Could not use that frame. Pick one below.');
    }
  };

  useEffect(() => {
    // `from=create` tells the player to go to the profile on Back, because the
    // editor behind it has nothing left to show.
    if (!publishing && publishedReelId) {
      // After Share, open the Reels tab on the new reel (it is first).
      useReelsStore.getState().setCurrentIndex(0);
      goReplace('/reels');
    }
  }, [publishedReelId, publishing]);

  // "#travel" at the end of the caption keeps its own short list. The @ sheet is
  // the shared MentionSuggestions, the same one the comment field opens.
  const token = useMemo(() => {
    const match = /(^|\s)#(\w*)$/.exec(caption);
    if (!match) return null;
    return { query: match[2].toLowerCase(), start: caption.length - match[2].length - 1 };
  }, [caption]);

  const hashtagMatches = useMemo(() => {
    if (!token) return [];
    const pool = ['travel', 'food', 'gym', 'lagos', 'vibes', 'photography', 'reels', 'story'];
    const needle = token.query || '';
    return pool.filter((tag) => tag.includes(needle)).slice(0, 5);
  }, [token]);

  const insert = (value: string) => {
    if (!token) return;
    const before = caption.slice(0, token.start);
    setCaption(limitTextEdit(caption, `${before}#${value} `, CAPTION_LIMIT));
    inputRef.current?.focus();
  };

  /** The @ handle at the cursor, or null when the caption has none open. */
  const [suggestion, setSuggestion] = useState<{
    query: string;
    startIndex: number;
    endIndex: number;
  } | null>(null);
  const caretRef = useRef(0);
  const previousRef = useRef('');

  const handleCaptionChange = (value: string) => {
    value = limitTextEdit(caption, value, CAPTION_LIMIT);
    setCaption(value);
    // Native reports the cursor on every keystroke; the web field may not, so a
    // longer value means the letters went in at the end.
    let at = Math.min(caretRef.current, value.length);
    if (value.length > previousRef.current.length) {
      const added = value.length - previousRef.current.length;
      at = at === 0 ? value.length : Math.min(value.length, at + added);
    }
    previousRef.current = value;
    caretRef.current = at;
    setSuggestion(findActiveMention(value, at));
  };

  const selectMention = (username: string) => {
    if (!suggestion) return;
    const next = applyMention(caption, suggestion.startIndex, suggestion.endIndex, username);
    const accepted = limitTextEdit(caption, next, CAPTION_LIMIT);
    setCaption(accepted);
    const nextCaret = suggestion.startIndex + username.length + 2;
    caretRef.current = nextCaret;
    setSuggestion(null);
    inputRef.current?.focus();
    placeCursorAt(inputRef.current, Math.min(accepted.length, nextCaret));
  };

  // Edit mode opens with the words the post has now.
  useEffect(() => {
    if (!editing) return;
    setCaption(typeof params.caption === 'string' ? params.caption : '');
    const store = useCreateStore.getState();
    if (editLocation) {
      const [namePart, ...restParts] = editLocation.split(',');
      const name = namePart.trim() || editLocation;
      const country = restParts.join(',').trim();
      store.setLocation({
        id: editLocationId || editLocation.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
        name,
        subtitle: country,
        address: editLocation,
        city: name,
        country,
      });
    } else {
      store.setLocation(null);
    }
    // The link carries the text and place; they do not change while the page is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, editPostId]);

  /** PATCH /api/posts/:id with the new caption, then open the post. */
  const saveEdit = async () => {
    if (!editPostId || saving || invalidCaption) return;
    setSaving(true);
    const text = caption;
    const nextLocation = location ? { name: location.name, id: location.id } : null;
    const locationName = location
      ? [location.name, location.country].filter(Boolean).join(', ')
      : undefined;
    const locationChanged =
      (nextLocation?.name ?? null) !== (editLocation ? editLocation.split(',')[0].trim() : null) ||
      (nextLocation?.id ?? null) !== (editLocationId || null);
    try {
      await updatePostCaption(editPostId, text, {
        ...(locationChanged ? { locationId: nextLocation ? nextLocation.id : null } : {}),
      });
      // Keep every page that shows this post or reel in step with the new words and place.
      const patch = {
        caption: text,
        ...(locationChanged
          ? { location: locationName, locationId: nextLocation?.id }
          : {}),
      };
      useFeedStore.getState().updatePostEdits(editPostId, patch);
      useReelsStore.getState().updateReelEdits(editPostId, patch);
      useProfileStore.getState().updatePostEdits(editPostId, {
        caption: text,
        ...(locationChanged
          ? { locationName: locationName ?? '', locationId: nextLocation?.id ?? '' }
          : {}),
      });
      useProfileStore.getState().updateReelEdits(editPostId, {
        caption: text,
        ...(locationChanged ? { location: locationName ?? '', locationId: nextLocation?.id } : {}),
      });
      void useExploreStore.getState().refresh();
      show('Your location was saved');
      goReplace(`/post/${editPostId}`);
    } catch {
      show('Could not save the caption. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const publish = async () => {
    if (publishInFlight.current || published || invalidCaption) return;
    if (!guardRestrictedAction('post')) return;
    if (!media.length) {
      show('Add a photo first.');
      return;
    }
    publishInFlight.current = true;
    setPublishing(true);
    setPublishError(null);
    setProgress(3);

    try {
      if (isReel) {
        if (isUploadApiConfigured && media[0].type === 'video') {
          const abort = new AbortController();
          uploadController.current = abort;
          setCanCancel(true);
          const profileUsers = useProfileStore.getState().users;
          const result = await publishVideoReel({
            media: media[0], cover: reelCover, caption, music, audioId, audioName,
            videoVolume, musicVolume, locationId: location?.id,
            taggedUsers: tags.map((tag) => ({
              username: tag.username,
              ...(profileUsers[tag.username]?.id ? { user_id: profileUsers[tag.username].id } : {}),
              x: tag.x,
              y: tag.y,
              time: tag.time ?? 0,
              track: tag.track ?? [],
            })),
            audience: AUDIENCE_VALUE[audience],
            hideFromFeed: settings.hideFromFeed,
            effectId: effectId ?? null,
            signal: abort.signal,
            onProgress: (value, label) => { setProgress(value); setUploadLabel(label); },
            onPublish: () => setCanCancel(false),
          });
          if (result.moderation?.status === 'blocked') {
            setPublishError('This media can’t be shared. Go back to choose a different video.');
            return;
          }
          if (!result.row?.id || result.row.media_type !== 'video') {
            throw new Error('The server did not confirm the reel.');
          }
          const row = result.row;
          // Keep the just-published reel available even if the next feed refresh fails.
          await useReelsStore.getState().load();
          useReelsStore.getState().addPublished(reelFromPostRow({
            ...row,
            sensitive: result.moderation?.status === 'sensitive' || row.sensitive,
          }));
          // The same rule the Worker applies: a reel without "Also share to
          // Feed" does not sit in the feed on this device either.
          if (!settings.hideFromFeed) useFeedStore.getState().prependPost(feedPostFromRow(row));
          void useExploreStore.getState().refresh();
          useMediaPickerStore.getState().clear();
          clearCreate();
          setPublishedReelId(row.id);
          return;
        }
        // The cover chosen in the reel editor becomes the still the grid shows.
        const localAudioId = music?.id ?? audioId;
        const localAudioName = music
          ? `${music.title}${music.artist ? ` · ${music.artist}` : ''}`
          : audioName ?? (audioId ? `Track · ${audioId}` : undefined);
        const reelId = addReel(reelCover ?? media[0].uri, caption, {
          // A recorded video plays in the player; a photo stays a poster frame.
          video: media[0].type === 'video' ? media[0].uri : undefined,
          effectId,
          audioId: localAudioId,
          audioName: localAudioName,
          videoVolume,
          musicVolume,
          tagged: tags.map((tag) => tag.username),
          tagPins: tags.map((tag) => ({
            username: tag.username,
            x: tag.x,
            y: tag.y,
            time: tag.time ?? 0,
            track: tag.track ?? [],
          })),
          location: location?.name,
        });
        setProgress(100);
        clearCreate();
        // The Reels player reads its own store: load it with the new reel.
        await useReelsStore.getState().load();
        useReelsStore.getState().setCurrentIndex(0);
        void useExploreStore.getState().refresh();
        // Open the reel page on the new video, so it plays at once.
        if (reelId) setPublishedReelId(reelId);
        return;
      }
      if (isStory) {
        const item = media[0];
        if (!item) throw new Error('Choose a photo or video for your story.');
        openCreateStoryFlow(
          [
            {
              id: `story-${Date.now()}`,
              uri: item.uri,
              type: item.type === 'video' ? 'video' : 'photo',
              width: item.width || 1080,
              height: item.height || 1920,
              duration: item.type === 'video' ? Math.max(1, item.duration ?? 15) : 0,
              filename: item.fileName,
              creationTime: Date.now(),
            },
          ],
          { audience: audience === 'Close friends' ? 'CLOSE_FRIENDS' : 'EVERYONE', replace: true }
        );
        return;
      }

      // Every picked photo belongs to ONE post: the first file is the cover and
      // the rest become the carousel slides, so the profile grid shows one
      // album tile with the stacked-squares mark.
      const abort = new AbortController();
      uploadController.current = abort;
      setCanCancel(true);
      setUploadLabel('Preparing media');
      const assets = [];
      for (const [index, asset] of media.entries()) {
        if (abort.signal.aborted) throw new Error('cancelled');
        const picked = await preparePostMedia(asset);
        const invalid = validateMedia(picked);
        if (invalid) throw new Error(invalid === 'tooLong' ? 'Videos must be 60 seconds or shorter.'
          : invalid === 'tooLarge' ? 'Choose photos under 8 MB and videos under 60 MB.'
          : 'One of these files is not a supported photo or video.');
        assets.push(picked);
        setProgress(3 + Math.round(((index + 1) / media.length) * 7));
      }
      if (abort.signal.aborted) throw new Error('cancelled');
      // Publish to the Worker first: the R2 object and the D1 row are what
      // GET /api/home returns. A device-only post never shows in the feed.
      let createdRow: PostRow | null = null;
      let sensitive = false;
      if (isUploadApiConfigured) {
        type UploadedFile = {
          key: string;
          url: string;
          mediaType: 'image' | 'video';
          posterKey: string | null;
          thumbKey: string | null;
          thumbUrl: string | null;
          previewKey: string | null;
          previewUrl: string | null;
          metadata: Awaited<ReturnType<typeof optimizeMedia>>['metadata'];
        };
        const uploadedFiles: UploadedFile[] = [];
        for (let index = 0; index < assets.length; index += 1) {
          const picked = assets[index];
          setUploadLabel(`Preparing ${index + 1} of ${assets.length}`);
          const baseProgress = 10 + (index / assets.length) * 83;
          const step = 83 / assets.length;
          const result = await optimizeMedia(picked, DEFAULT_QUALITY, {
            signal: abort.signal,
            onProgress: (stage, value) =>
              setProgress(Math.round(baseProgress + step * (stage === 'reading' ? 0 : stage === 'compressing' ? value * 0.25 : stage === 'thumbnails' ? 0.25 + value * 0.15 : 0.4))),
          });
          setUploadLabel(`Uploading ${index + 1} of ${assets.length}`);
          const uploaded = await uploadMedia(result.media, {
            signal: abort.signal,
            onProgress: (fraction) => setProgress(Math.round(baseProgress + step * (0.4 + fraction * 0.55))),
          });
          const thumbUpload = result.thumbnail
            ? await uploadMedia(result.thumbnail, { signal: abort.signal }).catch(() => null)
            : null;
          const previewUpload = result.preview
            ? await uploadMedia(result.preview, { signal: abort.signal }).catch(() => null)
            : null;
          // A poster frame is a nicety. When the browser cannot draw one, the
          // video still publishes and the player shows its own first frame.
          let posterKey: string | null = null;
          if (picked.kind === 'video' && result.poster) {
            posterKey = (await uploadMedia(result.poster, { signal: abort.signal }).catch(() => null))?.key ?? null;
          }
          uploadedFiles.push({
            key: uploaded.key,
            url: uploaded.url,
            mediaType: picked.kind,
            posterKey,
            thumbKey: thumbUpload?.key ?? null,
            thumbUrl: thumbUpload?.url ?? null,
            previewKey: previewUpload?.key ?? null,
            previewUrl: previewUpload?.url ?? null,
            metadata: result.metadata,
          });
        }
        if (abort.signal.aborted) throw new Error('cancelled');
        // The request may already have committed once it starts; cancellation
        // is offered while transferring files, before publishing the post.
        setCanCancel(false);
        setUploadLabel('Publishing post');
        setProgress(95);
        const cover = uploadedFiles[0];
        const slides = uploadedFiles.slice(1);
        const { moderation, row } = await createPost({
          imageKey: cover.key,
          mediaUrl: cover.url,
          mediaType: cover.mediaType,
          posterKey: cover.posterKey,
          posterUrl: null,
          thumbKey: cover.thumbKey,
          thumbUrl: cover.thumbUrl,
          previewKey: cover.previewKey,
          previewUrl: cover.previewUrl,
          mediaMetadata: cover.metadata,
          // One Carousel post: every other photo rides on the same row.
          carousel: slides.map((slide) => ({
            imageKey: slide.key,
            mediaType: slide.mediaType,
            posterKey: slide.posterKey,
            thumbKey: slide.thumbKey,
            previewKey: slide.previewKey,
          })),
          caption,
          tags: (caption.match(/#[\w.]+/g) ?? []).map((tag) => tag.slice(1)),
          locationId: location?.id,
          videoVolume,
          musicVolume,
          audience: AUDIENCE_VALUE[audience],
          // The Add Music screen stores the selected track in createStore.
          // Use that selection for photo posts and reels instead of relying only
          // on optional deep-link parameters (which are absent in the normal flow).
          audio: music
            ? { id: music.id, name: music.title, artist: music.artist, artworkUrl: null }
            : audioId
              ? { id: audioId, name: audioName ?? audioId, artist: '', artworkUrl: null }
              : null,
          effectId: effectId ?? null,
        });
        createdRow = row ?? null;
        // Only a blocked photo stops the flow. A sensitive post is live, but
        // other people see a warning and must tap to view it.
        if (moderation?.status === 'blocked') {
          setPublishError('This media can’t be shared. Go back to choose different files.');
          return;
        }
        if (!createdRow?.id || (createdRow.carousel?.length ?? 0) !== slides.length) {
          throw new Error('The server did not confirm the complete post.');
        }
        if (moderation?.status === 'sensitive') {
          sensitive = true;
        }
        setProgress(96);
      }
      // Show the stored post at the top of the feed at once, with the same id
      // and media URL the Worker returned, so a photo or video is not missing
      // until the next refresh.
      if (createdRow) {
        useFeedStore.getState().prependPost(feedPostFromRow(createdRow));
      }
      // With a Worker row, the feed and the profile already hold this post. A
      // second device copy would draw a stray single tile next to the album.
      const id =
        createdRow?.id ??
        addPost(assets[0].uri, caption, {
          media: assets.map(({ uri, kind: type, width, height }) => ({ url: uri, type, width, height })),
          locationId: location?.id,
          locationName: location?.name,
          tagged: tags.map((tag) => tag.username),
          // The audience sheet wrote “Close friends”; the post carries the rule.
          audience: audience === 'Close friends' ? 'close_friends' : 'everyone',
        });
      if (!id) throw new Error('Could not save the post.');
      // Keep x/y points for the feed chips and the Tagged tab.
      useTagStore.getState().savePostTags(id, tags);
      if (location) void attachPostLocation(id, location.id).catch(() => {});
      useMediaPickerStore.getState().clear();
      clearCreate();
                setPublished({
            id,
            serverId: createdRow?.id,
            sensitive,
            shareLink: Boolean(createdRow) && SHARE_TARGETS.some(([key]) => shareTo[key]),
          });
    } catch (error) {
      setProgress(0);
      const message = error instanceof Error ? error.message : String(error);
      setPublishError(
        message === 'cancelled'
          ? 'The upload was cancelled.'
          : `Could not share: ${message.slice(0, 120)}`
      );
      if (message !== 'cancelled') saveDraft();
    } finally {
      publishInFlight.current = false;
      uploadController.current = null;
      setCanCancel(false);
      setProgress(0);
      setPublishing(false);
    }
  };

  if (published) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top', 'bottom']}>
        <View style={[styles.success, { width: mediaWidth, paddingHorizontal: gutter }]}>
          <Ionicons name="checkmark-circle-outline" size={64} color={theme.accent} />
          <Text accessibilityRole="header" style={[styles.successTitle, { color: theme.text }]}>
            {published.serverId ? 'Post shared' : 'Post saved on this device'}
          </Text>
          {published.sensitive ? <Text style={{ color: theme.textMuted }}>People will see a sensitive media warning before viewing your post.</Text> : null}
          {published.shareLink ? (
            <PrimaryButton label="Share link" variant="secondary" onPress={() =>
              void Share.share({ message: generatePostLink(published.id) }).catch(() => {})
            } />
          ) : null}
          <PrimaryButton label="View profile" onPress={() => {
            goProfileAfterCreate(me, published.serverId);
            void useFeedStore.getState().refresh();
          }} />
        </View>
      </SafeAreaView>
    );
  }

  /*
   * Reel caption: the dark page from the brief. A video card with the caption
   * on it, the four rows in one card, "Also share to Feed" in a second card,
   * and the big blue Share button at the bottom.
   */
  if (isReel && !editing) {
    return (
      <SafeAreaView style={styles.reelScreen} edges={['top', 'bottom']}>
        <View style={styles.reelHeader}>
          <Pressable
            onPress={() => goBack('/create/reel/edit')}
            style={styles.reelBack}
            accessibilityRole="button"
            accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={26} color={REEL.text} />
          </Pressable>
          <Text style={styles.reelTitle}>New reel</Text>
          <Pressable
            onPress={() => void publish()}
            disabled={publishing}
            style={styles.reelShareTop}
            accessibilityRole="button"
            accessibilityLabel="Share">
            <Text style={[styles.reelShareTopText, publishing ? { color: REEL.muted } : null]}>
              {publishing ? 'Sharing…' : 'Share'}
            </Text>
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={{ padding: gutter, paddingBottom: 96, gap: 14, width: mediaWidth, alignSelf: 'center' }}
          keyboardShouldPersistTaps="handled">
          <View style={styles.reelCard}>
            {reelCover || media[0]?.thumbnail ? (
              <Image
                source={{ uri: (reelCover ?? media[0]?.thumbnail) as string }}
                style={StyleSheet.absoluteFill}
                resizeMode="cover"
                accessibilityLabel="Reel cover"
              />
            ) : media[0] ? (
              <CreateMediaView asset={media[0]} />
            ) : null}
            {reelVideoUri ? (
              <VideoView
                player={reelPlayer}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                nativeControls={false}
                accessibilityLabel="Reel preview"
              />
            ) : null}
            {/* A tap anywhere on the reel plays or pauses it. */}
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => setReelPlaying((value) => !value)}
              accessibilityRole="button"
              accessibilityLabel={reelPlaying ? 'Pause the reel' : 'Play the reel'}
            />
            {reelVideoUri ? (
              <>
                <View style={styles.reelPlayButton} pointerEvents="none">
                  <Ionicons name={reelPlaying ? 'pause' : 'play'} size={28} color="#FFFFFF" />
                </View>
                <Pressable
                  onPress={() => setReelMuted((value) => !value)}
                  style={styles.reelMuteButton}
                  accessibilityRole="button"
                  accessibilityLabel={reelMuted ? 'Turn the sound on' : 'Mute the reel'}>
                  <Ionicons name={reelMuted ? 'volume-mute' : 'volume-high'} size={18} color="#FFFFFF" />
                </Pressable>
              </>
            ) : null}
          </View>

          {/* The words live under the reel, not on top of it. */}
          <View style={styles.reelCaptionBox}>
            <Ionicons name="pencil" size={18} color={REEL.text} />
            <TextInput
              value={caption}
              onChangeText={handleCaptionChange}
              placeholder={captionPlaceholder}
              placeholderTextColor={REEL.muted}
              multiline
              editable={!publishing}
              style={styles.reelCaptionInput}
              accessibilityLabel="Write a caption"
            />
            {invalidCaption ? <Text accessibilityLiveRegion="polite" style={{ color: theme.danger }}>{invalidCaption}</Text> : null}
          </View>

          {/* Cover: a frame from the clip becomes the reel's grid picture. */}
          {reelVideoUri ? (
            <View style={styles.reelCoverCard}>
              <View style={styles.reelCoverHead}>
                <Text style={styles.reelCoverTitle}>Cover</Text>
                <Pressable
                  onPress={() => void applyCurrentFrameAsCover()}
                  style={styles.reelCoverCurrent}
                  accessibilityRole="button"
                  accessibilityLabel="Use the frame on screen as cover">
                  <Ionicons name="camera-outline" size={16} color={REEL.blue} />
                  <Text style={styles.reelCoverCurrentText}>Use current frame</Text>
                </Pressable>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.reelCoverStrip}>
                {coverFrames.map((uri, index) => {
                  const active = reelCover ? reelCover === uri : index === 0;
                  return (
                    <Pressable
                      key={`${uri}-${index}`}
                      onPress={() => chooseCover(uri)}
                      style={[styles.reelCoverCell, active ? styles.reelCoverCellActive : null]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={`Cover frame ${index + 1}`}>
                      <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                      {active ? (
                        <View style={styles.reelCoverCheck}>
                          <Ionicons name="checkmark" size={14} color="#FFFFFF" />
                        </View>
                      ) : null}
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          ) : null}

          <View style={styles.reelRows}>
            <ReelRow icon="link-outline" title="Tag people" value={tags.length ? tags.map((tag) => `@${tag.username}`).join(', ') : undefined} onPress={() => go('/create/tag-people?reel=1')} />
            <ReelRow icon="person-outline" title="Add location" value={location?.name} onClear={location ? clearLocation : undefined} onPress={() => go('/create/add-location')} />
            <ReelRow icon="musical-notes-outline" title="Add music" value={music?.title} onPress={() => go('/create/add-music')} />
            <ReelRow icon="globe-outline" title="Audience" value={audience} onPress={() => setAudienceSheet(true)} last />
          </View>

          <View style={styles.reelSwitches}>
            <View style={[styles.reelToggleRow, styles.reelSwitchRow]}>
              <Text style={styles.reelToggleLabel}>Also share to Feed</Text>
              <Switch
                value={!settings.hideFromFeed}
                onValueChange={(value) => setSetting('hideFromFeed', !value)}
                trackColor={{ true: REEL.blue, false: '#3A3A3C' }}
                thumbColor={REEL.text}
                accessibilityLabel="Also share to Feed"
              />
            </View>
            {SHARE_TARGETS.map(([key, label]) => (
              <View key={key} style={[styles.reelToggleRow, styles.reelSwitchRow]}>
                <View style={styles.reelSwitchText}>
                  <Text style={styles.reelToggleLabel}>{label}</Text>
                  <Text style={styles.reelSwitchNote}>Posts at the same time</Text>
                </View>
                <Switch
                  value={Boolean(shareTo[key])}
                  onValueChange={(value) => setShareTo(key, value)}
                  trackColor={{ true: REEL.blue, false: '#3A3A3C' }}
                  thumbColor={REEL.text}
                  accessibilityLabel={`Share to ${label}`}
                />
              </View>
            ))}
          </View>

          {publishError ? <Text style={styles.reelError}>{publishError}</Text> : null}
        </ScrollView>

        <View style={[styles.reelFooter, { paddingBottom: insets.bottom + 10 }]}>
          <Pressable
            onPress={() => void publish()}
            disabled={publishing || !media.length || !!invalidCaption}
            style={[styles.reelShare, publishing || !media.length ? { opacity: 0.6 } : null]}
            accessibilityRole="button"
            accessibilityLabel="Share reel">
            <Text style={styles.reelShareText}>{publishing ? 'Sharing…' : 'Share'}</Text>
          </Pressable>
        </View>

        <Sheet visible={audienceSheet} onClose={() => setAudienceSheet(false)} title="Who can see this">
          {AUDIENCES.map((item) => (
            <ListRow
              key={item}
              title={item}
              onPress={() => {
                setAudience(item);
                setAudienceSheet(false);
              }}
              right={audience === item ? <Ionicons name="checkmark" size={20} color={theme.accent} /> : undefined}
            />
          ))}
        </Sheet>

        <Sheet visible={publishing} onClose={() => {}} title="Sharing reel">
          <View style={styles.uploadStatus}>
            <View style={styles.uploadLine}>
              <Text accessibilityLiveRegion="polite" style={[styles.uploadText, { color: theme.text }]}>
                {uploadLabel || 'Preparing media'}
              </Text>
              <Text style={[styles.uploadPercent, { color: theme.textMuted }]}>
                {Math.round(progress * 100)}%
              </Text>
            </View>
            <ProgressBar value={progress} />
            {canCancel ? <PrimaryButton label="Cancel upload" variant="secondary"
              onPress={() => { uploadController.current?.abort(); setCanCancel(false); }} /> : null}
          </View>
        </Sheet>

        <Notice message={notice} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={[styles.screen, { width: mediaWidth, alignSelf: 'center' }]}
        enabled
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}>
      <CreateHeader
        title={
          editing ? 'Edit post' : isReel ? 'New reel' : isStory ? 'New Story' : 'New post'
        }
        onBack={() => !publishing && (editing ? goBack(`/post/${editPostId}`) : goBack('/create/edit'))}
        right={
          <Pressable
            onPress={() => void (editing ? saveEdit() : publish())}
            disabled={!!invalidCaption || (editing ? saving : publishing)}
            style={styles.headerAction}
            accessibilityRole="button"
            accessibilityLabel={editing ? 'Save caption' : 'Share'}>
            <Text
              style={[
                styles.headerActionText,
                { color: (editing ? saving : publishing) ? theme.textMuted : theme.accent },
              ]}>
              {editing ? (saving ? 'Saving…' : 'Save') : publishing ? 'Sharing…' : 'Share'}
            </Text>
          </Pressable>
        }
      />
      {editing || newPost ? null : <ProgressBar value={progress} />}

      <ScrollView
        contentContainerStyle={{ padding: gutter, paddingBottom: gutter }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
        automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}>
        {editing && typeof params.thumb === 'string' && params.thumb ? (
          <Image
            source={toImageSource(params.thumb)}
            style={styles.editImage}
            resizeMode="cover"
            accessibilityLabel="Post photo"
          />
        ) : null}

        {newPost && media.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.reviewStrip} accessibilityLabel="Media in post order">
            {media.map((asset, index) => (
              <View key={asset.uri + index} style={[styles.reviewTile, { width: reviewWidth, backgroundColor: theme.mediaBackground }]}>
                <CreateMediaView asset={asset} frame={{ width: reviewWidth, height: reviewWidth * 1.25 }} />
                {media.length > 1 ? (
                  <Text accessibilityLabel={`Item ${index + 1} of ${media.length}`}
                    style={[styles.reviewNumber, { color: theme.overlayText, backgroundColor: theme.overlaySurface }]}>
                    {index + 1}/{media.length}
                  </Text>
                ) : null}
              </View>
            ))}
          </ScrollView>
        ) : null}
        {isVideoPost && media[0] ? (
          <View style={styles.videoCard}>
            <Image
              source={{ uri: media[0].thumbnail ?? media[0].uri }}
              style={StyleSheet.absoluteFill}
              resizeMode="cover"
              accessibilityLabel="Your video"
            />
            <View style={styles.videoCardPlay}>
              <Ionicons name="play" size={28} color="#FFFFFF" />
            </View>
          </View>
        ) : null}

        <View style={styles.topRow}>
          {editing || isVideoPost ? null : media[0] ? (
            <Image
              source={{ uri: media[0].thumbnail ?? media[0].uri }}
              style={styles.thumb}
              accessibilityLabel={media[0].type === 'video' ? 'Your video' : 'Your photo'}
            />
          ) : (
            <View style={[styles.thumb, { backgroundColor: theme.skeleton }]} />
          )}
          {media.length > 1 ? (
            <Text
              accessibilityLabel={`${media.length} photos in this post`}
              style={[styles.thumbCount, { backgroundColor: theme.overlaySurface, color: theme.overlayText }]}>
              {media.length}
            </Text>
          ) : null}
          <View style={styles.captionColumn}>
            <TextInput
              ref={inputRef}
              value={caption}
              onChangeText={handleCaptionChange}
              onSelectionChange={(event) => {
                caretRef.current = event.nativeEvent.selection.end;
              }}
              placeholder={captionPlaceholder}
              editable={!publishing}
              placeholderTextColor={theme.textMuted}
              multiline
              style={[styles.captionInput, { color: theme.text, borderColor: theme.border }]}
            />
            {invalidCaption ? <Text accessibilityRole="alert" style={[styles.captionCount, { color: theme.danger }]}>{invalidCaption}</Text> : null}
            {characterCount(caption) >= CAPTION_COUNT_FROM ? (
              <Text
                accessibilityLiveRegion="polite"
                style={[
                  styles.captionCount,
                  { color: characterCount(caption) >= CAPTION_LIMIT - 50 ? theme.danger : theme.textMuted },
                ]}>
                {characterCount(caption)}/{CAPTION_LIMIT}
              </Text>
            ) : null}
          </View>
        </View>

        {publishError ? (
          <Text accessibilityRole="alert" style={[styles.qualityNote, { color: theme.danger }]}>{publishError}</Text>
        ) : null}

        <MentionSuggestions
          visible={suggestion !== null}
          mentionQuery={suggestion?.query ?? ''}
          onSelectUser={selectMention}
        />

        {hashtagMatches.length ? (
          <View style={[styles.suggest, { borderColor: theme.border }]}>
            {hashtagMatches.map((tag) => (
              <ListRow key={tag} title={`#${tag}`} onPress={() => insert(tag)} />
            ))}
          </View>
        ) : null}

        {/* Edit keeps the location row so a place can be added, changed or removed. */}
        {editing ? (
          <View style={[styles.rows, { borderTopColor: theme.border }]}>
            <CaptionRow
              icon="location-outline"
              title="Add location"
              value={location ? [location.name, location.country].filter(Boolean).join(', ') : undefined}
              onClear={location ? clearLocation : undefined}
              onPress={() => go('/create/add-location')}
            />
          </View>
        ) : null}

        {/* Sub-links belong to a new post, not to a caption edit. */}
        {editing ? null : (
        <>
        <View style={[styles.rows, { borderTopColor: theme.border }]}>
          <CaptionRow
            icon="person-outline"
            title="Tag people"
            value={tags.length ? tags.map((tag) => `@${tag.username}`).join(', ') : undefined}
            onPress={() => go('/create/tag-people')}
          />
          <CaptionRow
            icon="location-outline"
            title="Add location"
            value={location ? [location.name, location.country].filter(Boolean).join(', ') : undefined}
            onClear={location ? clearLocation : undefined}
            onPress={() => go('/create/add-location')}
          />
          <CaptionRow
            icon="musical-notes-outline"
            title="Add music"
            value={music ? `${music.title} · ${music.artist}` : undefined}
            onPress={() => go('/create/add-music')}
          />
          <CaptionRow
            icon="globe-outline"
            title="Audience"
            value={audience}
            onPress={() => setAudienceSheet(true)}
          />
          <CaptionRow
            icon="alarm-outline"
            title="Add reminder"
            value={reminder ?? undefined}
            onPress={() => setReminderSheet(true)}
          />
          <CaptionRow
            icon="options-outline"
            title="Advanced settings"
            value={
              settings.disableComments
                ? 'Comments off'
                : settings.hideLikes
                  ? 'Likes hidden'
                  : undefined
            }
            onPress={() => go('/create/advanced-settings')}
          />
        </View>

        {/* Share to other apps */}
        <Text style={[styles.section, { color: theme.textMuted }]}>Also share to</Text>
        {SHARE_TARGETS.map(([key, label]) => (
          <View key={key} style={[styles.switchRow, { borderBottomColor: theme.border }]}>
            <View style={styles.switchText}>
              <Text style={[styles.switchLabel, { color: theme.text }]}>{label}</Text>
              <Text style={[styles.switchNote, { color: theme.textMuted }]}>
                Posts at the same time
              </Text>
            </View>
            <Switch
              value={Boolean(shareTo[key])}
              onValueChange={(value) => setShareTo(key, value)}
              trackColor={{ true: theme.accent }}
              accessibilityLabel={`Share to ${label}`}
            />
          </View>
        ))}
        </>
        )}

        <View style={{ height: 16 }} />
        {editing ? (
          <PrimaryButton
            label={saving ? 'Saving…' : 'Save changes'}
            onPress={() => void saveEdit()}
            disabled={saving || !!invalidCaption}
          />
        ) : (
          <>
            {newPost ? null : <PrimaryButton
              label={publishing ? 'Sharing…' : isReel ? 'Share reel' : 'Share story'}
              onPress={() => void publish()}
              disabled={publishing}
            />}
            <View style={{ height: 8 }} />
            <PrimaryButton
              label="Save as draft"
              variant="secondary"
              disabled={publishing}
              onPress={() => {
                saveDraft();
                show('Saved to Drafts');
                setTimeout(() => goReplace(`/profile/${me}`), 700);
              }}
            />
          </>
        )}
      </ScrollView>

      {/* A video post keeps its Share button at the bottom of the page. */}
      {newPost && media[0]?.type === 'video' ? (
        <View style={[styles.shareFooter, { paddingHorizontal: gutter, borderColor: theme.border }]}>
          <PrimaryButton
            label={publishing ? 'Sharing…' : 'Share'}
            disabled={publishing || !media.length || !!invalidCaption}
            onPress={() => void publish()}
          />
        </View>
      ) : null}

      <Sheet visible={(newPost || isReel) && publishing} onClose={() => {}} title={isReel ? 'Sharing reel' : 'Sharing post'}>
        <View style={styles.uploadStatus}>
          <View style={styles.uploadLine}>
            <Text accessibilityLiveRegion="polite" style={[styles.uploadText, { color: theme.text }]}>
              {uploadLabel || 'Preparing media'}
            </Text>
            <Text style={[styles.uploadPercent, { color: theme.textMuted }]}>
              {Math.round(progress * 100)}%
            </Text>
          </View>
          <ProgressBar value={progress} />
          {canCancel ? <PrimaryButton label="Cancel upload" variant="secondary"
            onPress={() => { uploadController.current?.abort(); setCanCancel(false); }} /> : null}
        </View>
      </Sheet>

      <Sheet visible={audienceSheet} onClose={() => setAudienceSheet(false)} title="Who can see this">
        {AUDIENCES.map((item) => (
          <ListRow
            key={item}
            title={item}
            onPress={() => {
              setAudience(item);
              setAudienceSheet(false);
            }}
            right={audience === item ? <Ionicons name="checkmark" size={20} color={theme.accent} /> : undefined}
          />
        ))}
      </Sheet>

      <Sheet visible={reminderSheet} onClose={() => setReminderSheet(false)} title="Remind me">
        {REMINDERS.map((item) => (
          <ListRow
            key={item}
            title={item}
            onPress={() => {
              setReminder(item);
              setReminderSheet(false);
              show(`Reminder set: ${item}`);
            }}
          />
        ))}
        {reminder ? (
          <ListRow
            title="Remove reminder"
            destructive
            onPress={() => {
              setReminder(null);
              setReminderSheet(false);
            }}
          />
        ) : null}
      </Sheet>

      <Notice message={notice} />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** One row of the dark reel caption card. */
function ReelRow({
  icon,
  title,
  value,
  onPress,
  onClear,
  last,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  value?: string;
  onPress: () => void;
  onClear?: () => void;
  last?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.reelRow, last ? null : styles.reelRowLine]}
      accessibilityRole="button"
      accessibilityLabel={value ? `${title}, ${value}` : title}>
      <Ionicons name={icon} size={22} color={REEL.text} />
      <Text style={styles.reelRowTitle} numberOfLines={1}>
        {title}
      </Text>
      {value ? (
        <Text style={[styles.reelRowValue, onClear ? { flexShrink: 1 } : null]} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      {value && onClear ? (
        <Pressable onPress={onClear} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Remove ${title}`}
          style={{ minWidth: 36, minHeight: 36, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="close-circle" size={20} color={REEL.muted} />
        </Pressable>
      ) : null}
      <Ionicons name="chevron-forward" size={18} color={REEL.muted} />
    </Pressable>
  );
}

/** One row of the caption page: round icon, name, current value, chevron. */
function CaptionRow({
  icon,
  title,
  value,
  onPress,
  onClear,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  value?: string;
  onPress: () => void;
  onClear?: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={[styles.capRow, { borderBottomColor: theme.border }]}
      accessibilityRole="button"
      accessibilityLabel={value ? `${title}, ${value}` : title}>
      <View style={[styles.capIcon, { backgroundColor: theme.surface }]}>
        <Ionicons name={icon} size={20} color={theme.text} />
      </View>
      <Text style={[styles.capTitle, { color: theme.text }]} numberOfLines={1}>
        {title}
      </Text>
      {value ? (
        <Text style={[styles.capValue, { color: theme.textMuted }, onClear ? { flexShrink: 1 } : null]} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      {value && onClear ? (
        <Pressable onPress={onClear} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Remove ${title}`}
          style={{ minWidth: 36, minHeight: 36, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="close-circle" size={20} color={theme.textMuted} />
        </Pressable>
      ) : null}
      <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  reviewStrip: { gap: 8 },
  reviewTile: { aspectRatio: 4 / 5, borderRadius: 10, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  reviewNumber: { position: 'absolute', right: 8, top: 8, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4, fontSize: 11, fontWeight: '700' },
  shareFooter: { paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth },
  uploadStatus: { gap: 8, paddingBottom: 8 },
  uploadLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  uploadText: { flex: 1, fontSize: 14, fontWeight: '600' },
  uploadPercent: { fontSize: 13, fontWeight: '700' },
  success: { flex: 1, alignSelf: 'center', justifyContent: 'center', alignItems: 'stretch', gap: 16 },
  successTitle: { fontSize: 25, fontWeight: '700' },
  headerAction: { paddingHorizontal: 14, paddingVertical: 10 },
  headerActionText: { fontSize: 15, fontWeight: '700' },
  topRow: { flexDirection: 'row', gap: 12, marginTop: 8 },
  qualityNote: { fontSize: 12, lineHeight: 17, marginTop: 8 },
  editImage: {
    width: '100%',
    aspectRatio: 4 / 5,
    borderRadius: 10,
    marginTop: 8,
    backgroundColor: '#EFEFEF',
  },
  thumb: { width: 56, height: 56, borderRadius: 8 },
  thumbCount: {
    position: 'absolute',
    left: 44,
    top: 44,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    fontSize: 11,
    fontWeight: '700',
    textAlign: 'center',
    lineHeight: 18,
    overflow: 'hidden',
  },
  captionColumn: { flex: 1, gap: 4 },
  captionCount: { fontSize: 12, textAlign: 'right' },
  videoCard: { width: '100%', aspectRatio: 16 / 10, borderRadius: 14, overflow: 'hidden', backgroundColor: '#000000' },
  videoCardPlay: {
    position: 'absolute',
    alignSelf: 'center',
    top: '40%',
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(0,0,0,0.5)',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbPlay: {
    position: 'absolute',
    alignSelf: 'center',
    top: 34,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  captionInput: {
    flex: 1,
    minHeight: 96,
    fontSize: 15,
    textAlignVertical: 'top',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  reelScreen: { flex: 1, backgroundColor: REEL.background },
  reelHeader: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: 8 },
  reelBack: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  reelTitle: { flex: 1, color: REEL.text, fontSize: 22, fontWeight: '700', paddingLeft: 4 },
  reelShareTop: { minHeight: 44, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
  reelShareTopText: { color: REEL.blue, fontSize: 17, fontWeight: '700' },
  reelCard: { borderRadius: 18, overflow: 'hidden', aspectRatio: 4 / 5, backgroundColor: '#000000' },
  reelPlayButton: {
    position: 'absolute',
    alignSelf: 'center',
    top: '42%',
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: 'rgba(0,0,0,0.45)',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  reelMuteButton: {
    position: 'absolute',
    right: 12,
    top: 12,
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  reelCaptionBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    minHeight: 72,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 16,
    backgroundColor: REEL.card,
  },
  reelCaptionInput: { flex: 1, color: REEL.text, fontSize: 16, maxHeight: 120, padding: 0 },
  reelCoverCard: { borderRadius: 16, backgroundColor: REEL.card, paddingTop: 12, paddingBottom: 12 },
  reelCoverHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingBottom: 8,
  },
  reelCoverTitle: { color: REEL.text, fontSize: 17, fontWeight: '600' },
  reelCoverCurrent: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 32 },
  reelCoverCurrentText: { color: REEL.blue, fontSize: 13, fontWeight: '600' },
  reelCoverStrip: { gap: 8, paddingHorizontal: 14 },
  reelCoverCell: {
    width: 64,
    height: 84,
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'transparent',
    backgroundColor: '#262626',
  },
  reelCoverCellActive: { borderColor: REEL.blue },
  reelCoverCheck: {
    position: 'absolute',
    right: 4,
    top: 4,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: REEL.blue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reelRows: { borderRadius: 16, backgroundColor: REEL.card, paddingHorizontal: 14 },
  reelRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 62 },
  reelRowLine: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#2C2C2E' },
  reelRowTitle: { flex: 1, color: REEL.text, fontSize: 17 },
  reelRowValue: { maxWidth: '45%', color: REEL.muted, fontSize: 16, textAlign: 'right' },
  reelToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 62,
    paddingHorizontal: 16,
    borderRadius: 16,
    backgroundColor: REEL.card,
  },
  reelToggleLabel: { color: REEL.text, fontSize: 17 },
  reelError: { color: '#FF6B6B', fontSize: 13 },
  reelFooter: { paddingHorizontal: 16, paddingTop: 8 },
  reelShare: {
    minHeight: 54,
    borderRadius: 14,
    backgroundColor: REEL.blue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reelShareText: { color: REEL.text, fontSize: 18, fontWeight: '700' },
  capRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 62,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  capIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  capTitle: { flex: 1, fontSize: 16 },
  capValue: { maxWidth: '45%', fontSize: 15, textAlign: 'right' },
  suggest: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, paddingHorizontal: 10 },
  rows: { marginTop: 12 },
  section: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', marginTop: 18, marginBottom: 4 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  switchLabel: { fontSize: 15 },
  switchText: { flex: 1, gap: 2, paddingVertical: 8 },
  switchNote: { fontSize: 12 },
  reelSwitches: { gap: 8 },
  reelSwitchRow: { paddingHorizontal: 16 },
  reelSwitchText: { flex: 1, gap: 2, paddingVertical: 8 },
  reelSwitchNote: { color: REEL.muted, fontSize: 12 },
});
