import { createPost, type PostAudience } from '@/lib/api';
import { optimizeMedia, DEFAULT_QUALITY } from '@/lib/media';
import { preparePostMedia } from '@/lib/media/postPhoto';
import { mixVideoAudio } from '@/lib/media/mixVideoAudio';
import { uploadMedia, validateMedia, validateStudioReel } from '@/lib/uploads';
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
  taggedUsers?: {
    username: string;
    x: number;
    y: number;
    time?: number;
    track?: { t: number; x: number; y: number }[];
  }[];
  locationId?: string;
  /** Who can see the reel: everyone, followers only, or close friends. */
  audience?: PostAudience;
  /** true keeps the reel off the home feed; it stays on Reels. */
  hideFromFeed?: boolean;
  /** false hides the Download button on the posted reel. */
  allowDownloads?: boolean;
  allowComments?: boolean;
  allowDuet?: boolean;
  allowStitch?: boolean;
  signal: AbortSignal;
  onProgress: (progress: number, label: string) => void;
  onPublish: () => void;
}) {
  const picked = await preparePostMedia(input.media);
  const issue = input.media.editedExport ? validateStudioReel(picked) : validateMedia(picked);
  if (issue) throw new Error(issue === 'tooLong' ? (input.media.editedExport ? 'Trim the Reel to 10 minutes.' : 'Videos must be 60 seconds or shorter.') : issue === 'tooLarge' ? 'Choose a video under 60 MB.' : 'Choose a supported video file.');
  if (picked.kind !== 'video') throw new Error('Choose a video for this reel.');
  if (input.signal.aborted) throw new Error('cancelled');
  input.onProgress(10, 'Preparing video');
  const quality = input.media.editedExport ? 'original' : DEFAULT_QUALITY;
  const optimized = await optimizeMedia(picked, quality, {
    signal: input.signal,
    onProgress: (stage, value) => input.onProgress(Math.round(10 + (stage === 'compressing' ? value * 16 : stage === 'thumbnails' ? 16 + value * 9 : stage === 'done' ? 25 : 0)), 'Preparing video'),
  });
  let uploadInput = optimized.media;
  if (input.music) {
    const videoDurationMs = Math.max(
      1,
      optimized.media.durationMs ?? (input.media.duration ?? 15) * 1000,
    );
    const musicStartMs = Math.max(0, (input.music.startTime ?? 0) * 1000);
    const requestedMusicMs = Math.max(
      1,
      (input.music.duration ?? Math.min(15, videoDurationMs / 1000)) * 1000,
    );
    const trackRemainingMs = input.music.trackDuration == null
      ? requestedMusicMs
      : Math.max(0, input.music.trackDuration * 1000 - musicStartMs);
    const musicDurationMs = Math.min(requestedMusicMs, trackRemainingMs, videoDurationMs);
    if (musicDurationMs <= 0) {
      throw new Error('The selected music clip is outside the track duration. Choose the track again.');
    }

    input.onProgress(36, 'Mixing soundtrack');
    const mixed = await mixVideoAudio(optimized.media.uri, input.music.id, {
      musicStartMs,
      musicDurationMs,
      videoDurationMs,
      videoVolume: input.videoVolume ?? 1,
      musicVolume: input.musicVolume ?? 1,
    });
    if (input.signal.aborted) throw new Error('cancelled');
    uploadInput = {
      ...optimized.media,
      uri: mixed.uri,
      fileName: 'esogram-reel-mixed.mp4',
      mimeType: 'video/mp4',
      fileSize: null,
      durationMs: mixed.durationMs,
    };
  }

  input.onProgress(40, 'Uploading video');
  const video = await uploadMedia(uploadInput, {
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
    studioReel: input.media.editedExport,
    caption: input.caption.trim(),
    locationId: input.locationId,
    taggedUsers: input.taggedUsers,
    audience: input.audience,
    hideFromFeed: input.hideFromFeed,
    allowDownloads: input.allowDownloads,
    allowComments: input.allowComments,
    allowDuet: input.allowDuet,
    allowStitch: input.allowStitch,
    videoVolume: input.videoVolume ?? 1,
    musicVolume: input.musicVolume ?? 1,
    tags: (input.caption.match(/#[\w.]+/g) ?? []).map((tag) => tag.slice(1)),
    audio: input.music
      ? { id: input.music.id, name: input.music.title, artist: input.music.artist, artworkUrl: null }
      : input.audioId ? { id: input.audioId, name: input.audioName ?? input.audioId, artist: '', artworkUrl: null } : null,
  });
}
