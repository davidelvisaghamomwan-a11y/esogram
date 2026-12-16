/**
 * Publishes ONE photo post from the new Post flow.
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

const AUDIENCE_VALUE: Record<CreateAudience, 'EVERYONE' | 'FOLLOWERS_ONLY' | 'CLOSE_FRIENDS'> = {
  Everyone: 'EVERYONE',
  'Followers only': 'FOLLOWERS_ONLY',
  'Close friends': 'CLOSE_FRIENDS',
};

export type PublishPostInput = {
  media: CreateMedia;
  caption: string;
  tags: CreateTag[];
  location: CreateLocation | null;
  music: CreateMusic | null;
  audience: CreateAudience;
  settings?: CreateSettings;
  signal?: AbortSignal;
  onProgress?: (value: number, label: string) => void;
};

export type PublishPostResult = {
  id: string;
  serverId?: string;
  sensitive: boolean;
};

export async function publishSinglePhotoPost(input: PublishPostInput): Promise<PublishPostResult> {
  const { media, caption, tags, location, music, audience, settings, signal, onProgress } = input;
  const report = (value: number, label: string) => onProgress?.(value, label);

  report(3, 'Preparing photo');
  const picked = await preparePostMedia(media);
  const invalid = validateMedia(picked);
  if (invalid) {
    throw new Error(
      invalid === 'tooLong'
        ? 'Videos must be 60 seconds or shorter.'
        : invalid === 'tooLarge'
          ? 'Choose photos under 8 MB and videos under 60 MB.'
          : 'This file is not a supported photo or video.'
    );
  }
  report(10, 'Uploading photo');

  let createdRow: PostRow | null = null;
  let sensitive = false;

  if (isUploadApiConfigured) {
    const result = await optimizeMedia(picked, DEFAULT_QUALITY, {
      signal,
      onProgress: (stage, value) =>
        report(
          10 + Math.round((stage === 'reading' ? 0 : stage === 'compressing' ? value * 0.25 : stage === 'thumbnails' ? 0.25 + value * 0.15 : 0.4) * 60),
          'Uploading photo'
        ),
    });
    const uploaded = await uploadMedia(result.media, {
      signal,
      onProgress: (fraction) => report(70 + Math.round(fraction * 20), 'Uploading photo'),
    });
    const thumbUpload = result.thumbnail
      ? await uploadMedia(result.thumbnail, { signal }).catch(() => null)
      : null;
    const previewUpload = result.preview
      ? await uploadMedia(result.preview, { signal }).catch(() => null)
      : null;

    report(92, 'Publishing post');
    const { moderation, row } = await createPost({
      imageKey: uploaded.key,
      mediaUrl: uploaded.url,
      mediaType: picked.kind,
      posterKey: null,
      posterUrl: null,
      thumbKey: thumbUpload?.key ?? null,
      thumbUrl: thumbUpload?.url ?? null,
      previewKey: previewUpload?.key ?? null,
      previewUrl: previewUpload?.url ?? null,
      mediaMetadata: result.metadata,
      carousel: [],
      caption: caption.trim(),
      tags: (caption.match(/#[\w.]+/g) ?? []).map((tag) => tag.slice(1)),
      taggedUsers: tags.map((tag) => ({ username: tag.username, x: tag.x, y: tag.y })),
      locationId: location?.id ?? undefined,
      videoVolume: 1,
      musicVolume: 1,
      audience: AUDIENCE_VALUE[audience],
      hideFromFeed: settings?.hideFromFeed ?? false,
      audio: music
        ? { id: music.id, name: music.title, artist: music.artist, artworkUrl: null }
        : null,
    });
    if (moderation?.status === 'blocked') {
      throw new Error('This media can’t be shared. Go back and choose a different photo.');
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
    addPost(picked.uri, caption, {
      media: [{ url: picked.uri, type: picked.kind, width: picked.width, height: picked.height }],
      locationId: location?.id,
      locationName: location?.name,
      tagged: tags.map((tag) => tag.username),
      audience: audience === 'Close friends' ? 'close_friends' : 'everyone',
    });
  if (!id) throw new Error('Could not save the post.');

  useTagStore.getState().savePostTags(id, tags);
  if (location) void attachPostLocation(id, location.id).catch(() => {});
  useMediaPickerStore.getState().clear();
  report(100, 'Posting...');

  return { id, serverId: createdRow?.id, sensitive };
}

/** Reads the current createStore draft as the post payload. */
export function currentPostPayload(): PublishPostInput | null {
  const state = useCreateStore.getState();
  const media = state.media[0];
  if (!media) return null;
  return {
    media,
    caption: state.caption,
    tags: state.tags,
    location: state.location,
    music: state.music,
    audience: state.audience,
    settings: state.settings,
  };
}
