/**
 * Publishes a photo post (one photo or a carousel) from the new Post flow.
 *
 * Pipeline: preparePostMedia (crop/rotation) -> validateMedia -> optimizeMedia
 * -> uploadMedia -> createPost -> feed + profile stores. The same Worker upload
 * path the rest of the app uses; nothing is mocked.
 */
import { createPost } from '@/lib/api';
import { feedPostFromRow, type PostRow } from '@/lib/feed';
import { attachPostLocation } from '@/lib/locationApi';
import { DEFAULT_QUALITY, optimizeMedia } from '@/lib/media';
import { preparePostMedia } from '@/lib/media/postPhoto';
import { photoMusicSelection } from '@/lib/media/photoMusic';
import { isUploadApiConfigured, uploadMedia, validateMedia } from '@/lib/uploads';
import {
  useCreateStore,
  type CreateAudience,
  type CreateLocation,
  type CreateMedia,
  type CreateMusic,
  type CreateSettings,
  type CreateTag,
} from '@/store/createStore';
import { useFeedStore } from '@/store/feedStore';
import { useMediaPickerStore } from '@/store/mediaPickerStore';
import { useProfileStore } from '@/store/profileStore';
import { useTagStore } from '@/store/tagStore';
import type { AutoCutPlan } from '@/lib/media/autoCut';

const AUDIENCE_VALUE: Record<CreateAudience, 'EVERYONE' | 'FRIENDS' | 'SUBSCRIBERS' | 'ONLY_ME' | 'FOLLOWERS_ONLY' | 'CLOSE_FRIENDS'> = {
  Everyone: 'EVERYONE',
  Friends: 'FRIENDS',
  Subscribers: 'SUBSCRIBERS',
  'Only you': 'ONLY_ME',
  'Followers only': 'FOLLOWERS_ONLY',
  'Close friends': 'CLOSE_FRIENDS',
};

export type PublishPostInput = {
  /** A photo or video, or several in carousel order. */
  media: CreateMedia | CreateMedia[];
  caption: string;
  title?: string;
  linkUrl?: string | null;
  linkedPostId?: string | null;
  highQualityUpload?: boolean;
  coverUri?: string;
  tags: CreateTag[];
  location: CreateLocation | null;
  music: CreateMusic | null;
  /** An original sound from an audio page, attached by its exact audio_id. */
  audioId?: string;
  audioName?: string;
  audioArtist?: string;
  /** Editor mix levels, 0 to 1. */
  videoVolume?: number;
  musicVolume?: number;
  /** True when the Sound button is off: the post keeps the music label but plays no added music. */
  musicMuted?: boolean;
  audience: CreateAudience;
  allowComments?: boolean;
  allowReuse?: boolean;
  contentDisclosure?: 'none' | 'own_brand' | 'third_party';
  aiGenerated?: boolean;
  subscriberPreviewSeconds?: number;
  settings?: CreateSettings;
  /** Editor settings saved with the post (filter, drawing, cover text). */
  editorData?: Record<string, unknown> | null;
  /** Non-destructive AutoCut plan chosen in the editor. */
  autoCutPlan?: AutoCutPlan | null;
  /** Unified editor draft snapshot (media, timeline, audio, captions, overlays, effects, privacy). */
  editorDraft?: Record<string, unknown> | null;
  /** Server profile kind. Reels keep mixed media in Reels only; posts stay in Grid. */
  postKind?: 'post' | 'reel';
  publishKey?: string;
  /** ISO time in the future to schedule the post instead of publishing now. */
  scheduledAt?: string | null;
  signal?: AbortSignal;
  onProgress?: (value: number, label: string) => void;
};

export type PublishPostResult = {
  id: string;
  serverId?: string;
  sensitive: boolean;
  scheduled?: boolean;
  scheduledAt?: string | null;
};

async function runWithUploadBackground<T>(task: () => Promise<T>): Promise<T> {
  let release: (() => void) | undefined;
  try {
    const mod = await import('@/lib/backgroundWork');
    release = mod.startBackgroundWork('upload', 'Uploading post', 'Your post keeps uploading while you use other apps.');
  } catch {
    // Background keep-alive is optional.
  }
  try {
    return await task();
  } finally {
    release?.();
  }
}

export function publishSinglePhotoPost(input: PublishPostInput): Promise<PublishPostResult> {
  return runWithUploadBackground(() => publishSinglePhotoPostInner(input));
}

async function publishSinglePhotoPostInner(input: PublishPostInput): Promise<PublishPostResult> {
  const { media, caption, tags, location, music, audience, settings, signal, onProgress } = input;
  const mediaList = Array.isArray(media) ? media : [media];
  if (mediaList.length === 0) throw new Error('Choose a photo first.');
  if (!isUploadApiConfigured && mediaList.some((item) => item.type === 'image') && mediaList.some((item) => item.type === 'video')) {
    throw new Error('Connect to the server before publishing a mixed-media post.');
  }
  const report = (value: number, label: string) => onProgress?.(value, label);

  report(3, 'Preparing photo');
  const prepared = [];
  for (let index = 0; index < mediaList.length; index += 1) {
    const picked = await preparePostMedia(mediaList[index]);
    const invalid = validateMedia(picked, { allowLongVideo: true });
    if (invalid) {
      throw new Error(
        invalid === 'tooLong'
          ? 'Videos must be 60 seconds or shorter.'
          : invalid === 'tooLarge'
            ? 'Choose photos under 8 MB and videos under 60 MB.'
            : 'This file is not a supported photo or video.'
      );
    }
    prepared.push(picked);
    report(3 + Math.round(((index + 1) / mediaList.length) * 7), 'Preparing photo');
  }
  const cover = prepared[0];
  report(10, 'Uploading photo');

  let createdRow: PostRow | null = null;
  let sensitive = false;

  if (isUploadApiConfigured) {
    type UploadedFile = {
      key: string;
      url: string;
      mediaType: 'image' | 'video';
      posterKey: string | null;
      posterUrl: string | null;
      thumbKey: string | null;
      thumbUrl: string | null;
      previewKey: string | null;
      previewUrl: string | null;
      metadata: Awaited<ReturnType<typeof optimizeMedia>>['metadata'];
    };
    const uploadedFiles: UploadedFile[] = [];
    const step = 60 / prepared.length;

    for (let index = 0; index < prepared.length; index += 1) {
      const picked = prepared[index];
      const base = 10 + index * step;
      const result = await optimizeMedia(picked, mediaList[index].editedExport || input.highQualityUpload ? 'original' : DEFAULT_QUALITY, {
        signal,
        onProgress: (stage, value) =>
          report(
            Math.round(
              base +
                (stage === 'reading' ? 0 : stage === 'compressing' ? value * 0.25 : stage === 'thumbnails' ? 0.25 + value * 0.15 : 0.4) *
                  step
            ),
            'Uploading photo'
          ),
      });
      const uploaded = await uploadMedia(result.media, {
        signal,
        onProgress: (fraction) => report(Math.round(base + (0.4 + fraction * 0.55) * step), 'Uploading photo'),
      });
      const posterUpload = result.poster
        ? await uploadMedia(result.poster, { signal }).catch(() => null)
        : null;
      const thumbUpload = result.thumbnail
        ? await uploadMedia(result.thumbnail, { signal }).catch(() => null)
        : null;
      const previewUpload = result.preview
        ? await uploadMedia(result.preview, { signal }).catch(() => null)
        : null;
      uploadedFiles.push({
        key: uploaded.key,
        url: uploaded.url,
        mediaType: picked.kind,
        posterKey: posterUpload?.key ?? null,
        posterUrl: posterUpload?.url ?? null,
        thumbKey: thumbUpload?.key ?? null,
        thumbUrl: thumbUpload?.url ?? null,
        previewKey: previewUpload?.key ?? null,
        previewUrl: previewUpload?.url ?? null,
        metadata: result.metadata,
      });
    }

    report(92, 'Publishing post');
    const uploadedCover = uploadedFiles[0];
    const slides = uploadedFiles.slice(1);
    const customCover = input.coverUri
      ? await uploadMedia(await preparePostMedia({ uri: input.coverUri, type: 'image', width: 0, height: 0, mimeType: 'image/png', fileName: 'cover.png' }), { signal })
      : null;
    const { moderation, row, scheduled, scheduledPost } = await createPost({
      imageKey: uploadedCover.key,
      mediaUrl: uploadedCover.url,
      mediaType: uploadedCover.mediaType,
      posterKey: customCover?.key ?? uploadedCover.posterKey,
      posterUrl: customCover?.url ?? uploadedCover.posterUrl,
      thumbKey: customCover?.key ?? uploadedCover.thumbKey,
      thumbUrl: customCover?.url ?? uploadedCover.thumbUrl,
      previewKey: uploadedCover.previewKey,
      previewUrl: uploadedCover.previewUrl,
      mediaMetadata: uploadedCover.metadata,
      carousel: slides.map((slide) => ({
        imageKey: slide.key,
        mediaType: slide.mediaType,
        posterKey: slide.posterKey,
        thumbKey: slide.thumbKey,
        previewKey: slide.previewKey,
      })),
      caption,
      title: input.title,
      linkUrl: input.linkUrl,
      linkedPostId: input.linkedPostId ?? null,
      tags: (caption.match(/#[\w.]+/g) ?? []).map((tag) => tag.slice(1)),
      taggedUsers: tags.map((tag) => ({ username: tag.username, x: tag.x, y: tag.y })),
      locationId: location?.id ?? undefined,
      videoVolume: input.videoVolume ?? 1,
      musicVolume: input.musicVolume ?? 1,
      musicMuted: input.musicMuted ?? false,
      postKind: input.postKind ?? 'post',
      editorData: input.autoCutPlan || input.editorDraft
        ? {
            ...(input.editorData ?? {}),
            ...(input.autoCutPlan ? { auto_cut_plan: input.autoCutPlan } : {}),
            ...(input.editorDraft ? { editor_draft: input.editorDraft } : {}),
          }
        : input.editorData ?? null,
      publishKey: input.publishKey,
      scheduledAt: input.scheduledAt ?? null,
      audience: AUDIENCE_VALUE[audience],
      allowComments: input.allowComments ?? true,
      allowReuse: input.allowReuse ?? false,
      contentDisclosure: input.contentDisclosure ?? 'none',
      aiGenerated: input.aiGenerated ?? false,
      subscriberPreviewSeconds: input.subscriberPreviewSeconds ?? 0,
      hideFromFeed: settings?.hideFromFeed ?? false,
      audio: music
        ? (() => {
            const window = music.trimDuration != null
              ? { startTime: music.trimStart ?? music.startTime, duration: music.trimDuration }
              : music.loopToFit
                ? { startTime: 0, duration: music.duration }
                : photoMusicSelection(music.trackDuration, music.startTime);
            return {
              id: music.id,
              name: music.title,
              artist: music.artist,
              artworkUrl: null,
              startTime: window.startTime,
              duration: window.duration,
              trimStart: window.startTime,
              trimDuration: window.duration,
            };
          })()
        : input.audioId
          ? {
              id: input.audioId,
              name: input.audioName ?? 'Audio',
              artist: input.audioArtist ?? '',
              artworkUrl: null,
              startTime: 0,
              duration: undefined,
            }
          : null,
    });
    if (moderation?.status === 'blocked') {
      throw new Error('This media can’t be shared. Go back and choose a different photo.');
    }
    if (scheduled) {
      useMediaPickerStore.getState().clear();
      report(100, 'Scheduled');
      return {
        id: scheduledPost?.id ?? '',
        serverId: scheduledPost?.id,
        sensitive: false,
        scheduled: true,
        scheduledAt: scheduledPost?.scheduled_at ?? input.scheduledAt ?? null,
      };
    }
    createdRow = row ?? null;
    if (createdRow?.id) {
      if (moderation?.status === 'sensitive') sensitive = true;
      useFeedStore.getState().prependPost(feedPostFromRow(createdRow));
    }
  }

  report(97, 'Saving post');
  const addPost = useProfileStore.getState().addPost;
  const id =
    createdRow?.id ??
    addPost(cover.uri, caption, {
      media: prepared.map((item) => ({
        url: item.uri,
        type: item.kind,
        width: item.width,
        height: item.height,
      })),
      locationId: location?.id,
      locationName: location?.name,
      tagged: tags.map((tag) => tag.username),
      audience: audience === 'Close friends' ? 'close_friends' : audience === 'Friends' ? 'friends' : audience === 'Subscribers' ? 'subscribers' : audience === 'Only you' ? 'only_me' : 'everyone',
    });
  if (!id) throw new Error('Could not save the post.');

  // Offline and mock mode saved the post to the profile only. Put the same
  // post at the top of the feed so it appears at once.
  if (!createdRow?.id && !settings?.hideFromFeed) {
    const profile = useProfileStore.getState() as unknown as {
      posts?: Array<{ id: string; username?: string; image?: string; caption?: string; hashtags?: string[]; locationId?: string; locationName?: string; createdAt?: string; audience?: import('@/lib/feed').FeedPost['audience'] }>;
      users?: Record<string, { id?: string; avatar?: string; isVerified?: boolean }>;
      me?: string;
    };
    const local = profile.posts?.find((item) => item.id === id);
    if (local) {
      const username = local.username ?? profile.me ?? 'me';
      const user = profile.users?.[username];
      useFeedStore.getState().prependPost({
        id: local.id,
        author: {
          id: user?.id ?? username,
          username,
          avatar: user?.avatar ?? local.image ?? cover.uri,
          isVerified: Boolean(user?.isVerified),
        },
        media: prepared.map((item, index) => ({
          id: `${id}-media-${index}`,
          type: item.kind,
          url: item.uri,
          width: item.width,
          height: item.height,
        })),
        image: cover.uri,
        caption: local.caption ?? caption,
        tags: local.hashtags ?? [],
        createdAt: local.createdAt ?? new Date().toISOString(),
        likes: 0,
        likedByMe: false,
        savedByMe: false,
        comments: [],
        location: local.locationName || undefined,
        locationId: local.locationId || undefined,
        audience: local.audience ?? 'everyone',
      });
    }
  }

  useTagStore.getState().savePostTags(id, tags);
  if (location) void attachPostLocation(id, location.id).catch(() => {});
  useMediaPickerStore.getState().clear();
  report(100, 'Posting...');

  return { id, serverId: createdRow?.id, sensitive };
}

/** Reads the current createStore draft as the post payload. */
export function currentPostPayload(): PublishPostInput | null {
  const state = useCreateStore.getState();
  if (state.media.length === 0) return null;
  return {
    media: state.media,
    caption: state.caption,
    tags: state.tags,
    location: state.location,
    music: state.music,
    audience: state.audience,
    settings: state.settings,
  };
}
