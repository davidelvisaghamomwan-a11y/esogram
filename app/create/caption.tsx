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
import { usePreventRemove } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useCreateStore, type CreateAudience } from '@/store/createStore';
import { useMediaPickerStore } from '@/store/mediaPickerStore';
import { useTagStore } from '@/store/tagStore';
import { createPost, updatePostCaption } from '@/lib/api';
import { MentionSuggestions } from '@/components/MentionSuggestions';
import { HashtagSuggestions } from '@/components/HashtagSuggestions';
import { MentionText } from '@/components/MentionText';
import { EsogramAvatar } from '@/components/EsogramAvatar';
import { useCaptionTokens } from '@/lib/hooks/useCaptionTokens';
import { parseHashtags } from '@/utils/parseHashtags';
import { attachPostLocation } from '@/lib/locationApi';
import { toImageSource } from '@/lib/feed';
import { isUploadApiConfigured, uploadMedia, validateMedia } from '@/lib/uploads';
import { preparePostMedia } from '@/lib/media/postPhoto';
import { DEFAULT_QUALITY, optimizeMedia } from '@/lib/media';
import { publishVideoReel } from '@/lib/media/publishReel';
import { reelFromPostRow } from '@/lib/reels';
import { useFeedStore } from '@/store/feedStore';
import { feedPostFromRow, type PostRow } from '@/lib/feed';
import { useLocationStore } from '@/store/locationStore';
import { useProfileStore } from '@/store/profileStore';
import { useReelsStore } from '@/store/reelsStore';
import { guardRestrictedAction } from '@/lib/restrictedActions';
import { CreateMediaView } from '@/components/create/CreateMediaView';
import { CreateHeader, ProgressBar } from '@/components/create/ui';
import { ListRow, Notice, PrimaryButton, Sheet, useNotice } from '@/components/profile/ui';
import { generatePostLink } from '@/utils/deepLink';
import { go, goBack, goProfileAfterCreate, goReplace } from '@/utils/navigation';

const AUDIENCES: CreateAudience[] = ['Everyone', 'Followers only', 'Close friends'];
const REMINDERS = ['In 1 hour', 'Tonight', 'Tomorrow morning', 'Next week'];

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
  }>();
  const editPostId = typeof params.postId === 'string' ? params.postId : '';
  // Edit mode: no picker, no draft, no new post. Only the caption changes.
  const editing = Boolean(editPostId);
  const effectId = typeof params.effectId === 'string' ? params.effectId : undefined;
  const audioId = typeof params.audioId === 'string' ? params.audioId : undefined;
  const audioName = typeof params.audioName === 'string' ? params.audioName : undefined;
  const theme = useTheme();
  const { gutter, mediaWidth } = useLayout();
  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const addPost = useProfileStore((state) => state.addPost);
  const addReel = useProfileStore((state) => state.addReel);

  const kind = useCreateStore((state) => state.kind);
  const media = useCreateStore((state) => state.media);
  const caption = useCreateStore((state) => state.caption);
  const tags = useCreateStore((state) => state.tags);
  const location = useCreateStore((state) => state.location);
  const addLocationByDefault = useLocationStore((state) => state.addByDefault);
  const recentLocationIds = useLocationStore((state) => state.recentIds);
  const knownLocations = useLocationStore((state) => state.locations);
  const suggestedLocation =
    addLocationByDefault && !location && recentLocationIds[0]
      ? knownLocations[recentLocationIds[0]]
      : null;
  const music = useCreateStore((state) => state.music);
  const reminder = useCreateStore((state) => state.reminder);
  const settings = useCreateStore((state) => state.settings);
  const reelCover = useCreateStore((state) => state.reelCover);
  const shareTo = useCreateStore((state) => state.shareTo);
  const audience = useCreateStore((state) => state.audience);
  const progress = useCreateStore((state) => state.progress);
  const setCaption = useCreateStore((state) => state.setCaption);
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
  const [canCancel, setCanCancel] = useState(false);
  const [published, setPublished] = useState<{ id: string; serverId?: string; sensitive: boolean; shareLink: boolean } | null>(null);
  // The Smart Media Engine runs at its default quality; there is no picker.
  const [publishError, setPublishError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const captionInput = useCaptionTokens(caption, setCaption, (next) => {
    const count = parseHashtags(next).hashtags.length;
    if (count > 30 && count > parseHashtags(caption).hashtags.length) { show('You can add up to 30 hashtags'); return false; }
    return true;
  });

  const flow = typeof params.kind === 'string' ? params.kind : kind;
  const isReel = kind === 'reel' || flow === 'reel';
  const isStory = kind === 'story' || flow === 'story';
  const newPost = !editing && !isReel && !isStory;
  const reviewWidth = (mediaWidth - 2 * gutter) * (media.length === 1 ? 1 : 0.36);
  usePreventRemove(!editing && !isStory && publishing, () => {});

  useEffect(() => {
    if (!publishing && publishedReelId) goReplace(`/reel/${encodeURIComponent(publishedReelId)}`);
  }, [publishedReelId, publishing]);

  // Edit mode opens with the words the post has now.
  useEffect(() => {
    if (!editing) return;
    setCaption(typeof params.caption === 'string' ? params.caption : '');
    // The link carries the text; it does not change while the page is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, editPostId]);

  /** PATCH /api/posts/:id with the new caption, then open the post. */
  const saveEdit = async () => {
    if (!editPostId || saving) return;
    if (parseHashtags(caption).hashtags.length > 30) { show('You can add up to 30 hashtags'); return; }
    setSaving(true);
    const text = caption.trim();
    try {
      await updatePostCaption(editPostId, text);
      // Keep the device copy in step, so the feed shows the new words.
      useFeedStore.getState().updateCaption(editPostId, text);
      show('Your caption was saved');
      goReplace(`/post/${editPostId}`);
    } catch {
      show('Could not save the caption. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const publish = async () => {
    if (publishInFlight.current || published) return;
    if (parseHashtags(caption).hashtags.length > 30) { show('You can add up to 30 hashtags'); return; }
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
          const result = await publishVideoReel({
            media: media[0], cover: reelCover, caption, music, audioId, audioName,
            taggedUsers: tags.map(({ username, x, y }) => ({ username, x, y })),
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
          useFeedStore.getState().prependPost(feedPostFromRow(row));
          useMediaPickerStore.getState().clear();
          clearCreate();
          setPublishedReelId(row.id);
          return;
        }
        // The cover chosen in the reel editor becomes the still the grid shows.
        const reelId = addReel(reelCover ?? media[0].uri, caption, {
          // A recorded video plays in the player; a photo stays a poster frame.
          video: media[0].type === 'video' ? media[0].uri : undefined,
          effectId,
          audioId,
          audioName: audioName ?? (audioId ? `Track · ${audioId}` : undefined),
        });
        setProgress(100);
        clearCreate();
        show('Your reel was saved on this device');
        // The Reels player reads its own store: load it with the new reel.
        await useReelsStore.getState().load();
        // Open the reel page on the new video, so it plays at once.
        if (reelId) setPublishedReelId(reelId);
        return;
      }
      if (isStory) {
        goReplace(`/story/editor?uri=${encodeURIComponent(media[0].uri)}&kind=${media[0].type === 'video' ? 'video' : 'photo'}`);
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
          caption: caption.trim(),
          tags: (caption.match(/#[\w.]+/g) ?? []).map((tag) => tag.slice(1)),
          taggedUsers: tags.map(({ username, x, y }) => ({ username, x, y })),
          // The Add Music screen stores the selected track in createStore.
          // Use that selection for photo posts and reels instead of relying only
          // on optional deep-link parameters (which are absent in the normal flow).
          audio: music
            ? { id: music.id, name: music.title, artist: music.artist, artworkUrl: null }
            : audioId
              ? { id: audioId, name: audioName ?? audioId, artist: '', artworkUrl: null }
              : null,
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
      if (!createdRow) useTagStore.getState().savePostTags(id, tags);
      if (location) void attachPostLocation(id, location.id).catch(() => {});
      useMediaPickerStore.getState().clear();
      clearCreate();
      setPublished({ id, serverId: createdRow?.id, sensitive, shareLink: shareTo.whatsapp && Boolean(createdRow) });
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

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={[styles.screen, { width: mediaWidth, alignSelf: 'center' }]}
        enabled
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}>
      <CreateHeader
        title={
          editing ? 'Edit post' : isReel ? 'New Reel' : isStory ? 'New Story' : 'New Post'
        }
        onBack={() => !publishing && (editing ? goBack(`/post/${editPostId}`) : goBack('/create/edit'))}
        right={(
          <Pressable
            onPress={() => void (editing ? saveEdit() : publish())}
            disabled={editing ? saving : publishing}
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
        )}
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

        {newPost ? <View style={styles.previewAuthor}><EsogramAvatar imageUrl={users[me]?.avatar} username={me} size={40} /><View><Text style={[styles.previewName, { color: theme.text }]}>{me || 'you'}</Text><Text style={{ color: theme.textMuted }}>Posting to your feed</Text></View></View> : null}
        {newPost && media.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.reviewStrip} accessibilityLabel="Media in post order">
            {media.map((asset, index) => (
              <View key={asset.uri + index} style={[styles.reviewTile, { width: reviewWidth, aspectRatio: media.length === 1 ? 16 / 9 : 4 / 5, backgroundColor: theme.mediaBackground }]}>
                <CreateMediaView asset={asset} frame={{ width: reviewWidth, height: reviewWidth * (media.length === 1 ? 9 / 16 : 1.25) }} />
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
        <View style={styles.topRow}>
          {editing || newPost ? null : media[0] ? (
            <Image source={{ uri: media[0].uri }} style={styles.thumb} />
          ) : (
            <View style={[styles.thumb, { backgroundColor: theme.skeleton }]} />
          )}
          <TextInput
            ref={captionInput.inputRef}
            value={caption}
            onChangeText={captionInput.onChangeText}
            onSelectionChange={captionInput.onSelectionChange}
            placeholder="Write a caption…"
            editable={!publishing}
            placeholderTextColor={theme.textMuted}
            multiline
            maxLength={2200}
            style={[styles.captionInput, { color: theme.text, borderColor: theme.border }]}
          />
        </View>

        {publishError ? (
          <Text accessibilityRole="alert" style={[styles.qualityNote, { color: theme.danger }]}>{publishError}</Text>
        ) : null}

        <MentionSuggestions mentionQuery={captionInput.token?.query ?? ''} visible={captionInput.token?.symbol === '@'} onSelectUser={captionInput.insert} />
        <HashtagSuggestions query={captionInput.token?.query ?? ''} visible={captionInput.token?.symbol === '#'} onSelect={captionInput.insert} />
        {caption ? <View style={styles.captionPreview}><Text style={[styles.previewName, { color: theme.text }]}>Preview in Feed</Text><MentionText text={caption} /></View> : null}

        {/* Sub-links belong to a new post, not to a caption edit. */}
        {editing ? null : (
        <>
        <View style={styles.rows}>
          <ListRow
            title="Tag people"
            subtitle={tags.length ? tags.map((tag) => `@${tag.username}`).join(', ') : undefined}
            icon="person-add-outline"
            onPress={() => go('/create/tag-people')}
          />
          <ListRow
            title="Add location"
            subtitle={
              location
                ? location.name
                : suggestedLocation
                  ? `Suggested: ${suggestedLocation.name}`
                  : undefined
            }
            icon="location-outline"
            onPress={() => go('/create/add-location')}
          />
          <ListRow
            title="Add music"
            subtitle={music ? `${music.title} · ${music.artist}` : undefined}
            icon="musical-notes-outline"
            onPress={() => go('/create/add-music')}
          />
          <ListRow
            title="Add reminder"
            subtitle={reminder ?? 'Get a reminder to check this post'}
            icon="alarm-outline"
            onPress={() => setReminderSheet(true)}
          />
          <ListRow
            title="Advanced settings"
            subtitle={
              settings.disableComments
                ? 'Comments off · likes hidden'
                : settings.hideLikes
                  ? 'Like counts hidden'
                  : 'Comments, likes, remixing'
            }
            icon="options-outline"
            onPress={() => go('/create/advanced-settings')}
          />
          <ListRow
            title="Audience"
            subtitle={audience}
            icon="people-outline"
            onPress={() => setAudienceSheet(true)}
          />
        </View>

        {/* Share to other apps */}
        <Text style={[styles.section, { color: theme.textMuted }]}>Also share to</Text>
        {(
          [['whatsapp', 'WhatsApp']] as const
        ).map(([key, label]) => (
          <View key={key} style={[styles.switchRow, { borderBottomColor: theme.border }]}>
            <Text style={[styles.switchLabel, { color: theme.text }]}>{label}</Text>
            <Switch
              value={shareTo[key]}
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
            disabled={saving}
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
      {newPost ? (
        <View style={[styles.shareFooter, { paddingHorizontal: gutter, borderColor: theme.border }]}>
          <PrimaryButton label={publishError ? 'Try sharing again' : 'Share'}
            disabled={publishing || !media.length} onPress={() => void publish()} />
        </View>
      ) : null}

      <Sheet visible={(newPost || isReel) && publishing} onClose={() => {}} title={isReel ? 'Sharing reel' : 'Sharing post'}>
        <View style={styles.uploadStatus}>
          <Text accessibilityLiveRegion="polite" style={{ color: theme.text }}>{uploadLabel || 'Preparing media'}</Text>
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

const styles = StyleSheet.create({
  screen: { flex: 1 },
  reviewStrip: { gap: 8 },
  previewAuthor: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  previewName: { fontFamily: 'Poppins-Bold', fontSize: 18 },
  captionPreview: { gap: 8, marginTop: 16 },
  reviewTile: { aspectRatio: 4 / 5, borderRadius: 10, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  reviewNumber: { position: 'absolute', right: 8, top: 8, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4, fontSize: 11, fontWeight: '700' },
  shareFooter: { paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth },
  uploadStatus: { gap: 8, paddingBottom: 8 },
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
  thumb: { width: 84, height: 84, borderRadius: 6 },
  captionInput: { flex: 1, minHeight: 84, fontSize: 15, textAlignVertical: 'top' },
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
});
