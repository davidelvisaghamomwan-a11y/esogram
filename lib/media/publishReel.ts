import { createPost, type PostAudience } from '@/lib/api';
import { optimizeMedia, DEFAULT_QUALITY } from '@/lib/media';
import { preparePostMedia } from '@/lib/media/postPhoto';
import { uploadMedia, validateMedia } from '@/lib/uploads';
import type { CreateMedia, CreateMusic } from '@/store/createStore';

/** Upload a video and publish its server-owned post before reporting success. */
export async function publishVideoReel(input: {
  media: CreateMedia;
  cover: string | null;
  caption: string;
  music: CreateMusic | null;
  videoVolume?: number;
  musicVolume?: number;
  audioId?: string;
  audioName?: string;
  taggedUsers?: { username: string; x: number; y: number }[];
  locationId?: string;
  /** Who can see the reel: everyone, followers only, or close friends. */
  audience?: PostAudience;
  /** true keeps the reel off the home feed; it stays on Reels. */
  hideFromFeed?: boolean;
  signal: AbortSignal;
  onProgress: (progress: number, label: string) => void;
  onPublish: () => void;
}) {
  const picked = await preparePostMedia(input.media);
  const issue = validateMedia(picked);
  if (issue) throw new Error(issue === 'tooLong' ? 'Videos must be 60 seconds or shorter.' : issue === 'tooLarge' ? 'Choose a video under 60 MB.' : 'Choose a supported video file.');
  if (picked.kind !== 'video') throw new Error('Choose a video for this reel.');
  if (input.signal.aborted) throw new Error('cancelled');
  input.onProgress(10, 'Preparing video');
  const optimized = await optimizeMedia(picked, DEFAULT_QUALITY, {
    signal: input.signal,
    onProgress: (stage, value) => input.onProgress(Math.round(10 + (stage === 'compressing' ? value * 20 : stage === 'thumbnails' ? 20 + value * 10 : stage === 'done' ? 30 : 0)), 'Preparing video'),
  });
  input.onProgress(40, 'Uploading video');
  const video = await uploadMedia(optimized.media, {
    signal: input.signal,
    onProgress: (value) => input.onProgress(Math.round(40 + value * 48), 'Uploading video'),
  });
  const poster = input.cover
    ? { uri: input.cover, kind: 'image' as const, fileName: 'reel-cover.jpg', mimeType: 'image/jpeg', width: 0, height: 0, fileSize: null, durationMs: null }
    : optimized.poster;
  let posterKey: string | null = null;
  if (poster) {
    try {
      posterKey = (await uploadMedia(poster, { signal: input.signal })).key;
    } catch (error) {
      // A selected cover must be preserved; a generated poster is optional.
      if (input.cover || input.signal.aborted) throw error;
    }
  }
  if (input.signal.aborted) throw new Error('cancelled');
  input.onPublish();
  input.onProgress(95, 'Publishing reel');
  return createPost({
    imageKey: video.key,
    mediaUrl: video.url,
    mediaType: 'video',
    posterKey,
    mediaMetadata: optimized.metadata,
    caption: input.caption.trim(),
    locationId: input.locationId,
    taggedUsers: input.taggedUsers,
    audience: input.audience,
    hideFromFeed: input.hideFromFeed,
    videoVolume: input.videoVolume ?? 1,
    musicVolume: input.musicVolume ?? 1,
    tags: (input.caption.match(/#[\w.]+/g) ?? []).map((tag) => tag.slice(1)),
    audio: input.music
      ? { id: input.music.id, name: input.music.title, artist: input.music.artist, artworkUrl: null }
      : input.audioId ? { id: input.audioId, name: input.audioName ?? input.audioId, artist: '', artworkUrl: null } : null,
  });
}
