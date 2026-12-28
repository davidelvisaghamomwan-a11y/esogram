import { musicDuckingWindow } from '@/lib/media/musicDucking';
import { createPost, type PostAudience } from '@/lib/api';
import { optimizeMedia, makeLowQualityVideo, makeReelVariantVideo, DEFAULT_QUALITY } from '@/lib/media';
import { preparePostMedia } from '@/lib/media/postPhoto';
import { mixVideoAudio } from '@/lib/media/mixVideoAudio';
import { mixTimelineSoundEffects } from '@/lib/media/mixTimelineSoundEffects';
import type { TimelineSoundCue } from '@/lib/media/timelineSoundEffects';
import AudioMixer from '@esogram/audio-mixer';
import { uploadMedia, validateMedia } from '@/lib/uploads';
import type { CreateMedia, CreateMusic } from '@/store/createStore';
import type { AutoCutPlan } from '@/lib/media/autoCut';

/** Upload a video and publish its server-owned post before reporting success. */
async function publishVideoReelInner(input: {
  /** The shared Post editor can publish the full source video. */
  allowLongVideo?: boolean;
  media: CreateMedia;
  cover: string | null;
  caption: string;
  title?: string;
  linkUrl?: string | null;
  linkedPostId?: string | null;
  highQualityUpload?: boolean;
  music: CreateMusic | null;
  videoVolume?: number;
  musicVolume?: number;
  musicFadeInMs?: number;
  musicFadeOutMs?: number;
  duckingEnabled?: boolean;
  /** True when the Sound button is off: the video keeps the music label but mixes no added music. */
  musicMuted?: boolean;
  audioId?: string;
  audioName?: string;
  audioArtist?: string;
  taggedUsers?: {
    username?: string;
    userId?: string;
    user_id?: string;
    x: number;
    y: number;
    time?: number;
    track?: { t: number; x: number; y: number }[];
  }[];
  locationId?: string;
  /** Who can see the reel: everyone, friends, subscribers or only you. */
  audience?: PostAudience;
  allowComments?: boolean;
  allowReuse?: boolean;
  contentDisclosure?: 'none' | 'own_brand' | 'third_party';
  aiGenerated?: boolean;
  subscriberPreviewSeconds?: number;
  /** true keeps the reel off the home feed; it stays on Reels. */
  hideFromFeed?: boolean;
  /** false hides the Download button on the posted reel. */
  allowDownloads?: boolean;
  /** Editor settings saved with the reel (filter, drawing, cover text). */
  editorData?: Record<string, unknown> | null;
  /** Non-destructive AutoCut plan chosen in the editor. */
  autoCutPlan?: AutoCutPlan | null;
  /** Unified editor draft snapshot (media, timeline, audio, captions, overlays, effects, privacy). */
  editorDraft?: Record<string, unknown> | null;
  publishKey?: string;
  /** ISO time in the future to schedule the reel instead of publishing now. */
  scheduledAt?: string | null;
  /** A recorded voiceover: its file, level and length. Mixed over the video's sound. */
  voiceover?: { uri: string; volume: number; durationMs: number; startMs?: number; sourceStartMs?: number } | null;
  soundCues?: TimelineSoundCue[];
  onRenderedMedia?: (uri: string) => void;
  signal: AbortSignal;
  onProgress: (progress: number, label: string) => void;
  onPublish: () => void;
}) {
  const picked = await preparePostMedia(input.media);
  const issue = validateMedia(picked, { allowLongVideo: input.allowLongVideo });
  if (issue) throw new Error(issue === 'tooLong' ? 'Videos must be 60 seconds or shorter.' : issue === 'tooLarge' ? 'Choose a video under 60 MB.' : 'Choose a supported video file.');
  if (picked.kind !== 'video') throw new Error('Choose a video for this reel.');
  if (input.signal.aborted) throw new Error('cancelled');
  input.onProgress(10, 'Preparing video');
  const quality = input.media.editedExport || input.highQualityUpload ? 'original' : DEFAULT_QUALITY;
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
    const musicStartMs = Math.max(0, (input.music.trimStart ?? input.music.startTime ?? 0) * 1000);
    const requestedMusicMs = Math.max(
      1,
      (input.music.trimDuration ?? input.music.duration ?? videoDurationMs / 1000) * 1000,
    );
    const trackRemainingMs = input.music.trackDuration == null
      ? requestedMusicMs
      : Math.max(0, input.music.trackDuration * 1000 - musicStartMs);
    const musicDurationMs = input.music.loopToFit
      ? videoDurationMs
      : Math.min(requestedMusicMs, trackRemainingMs, videoDurationMs);
    if (musicDurationMs <= 0) {
      throw new Error('The selected music clip is outside the track duration. Choose the track again.');
    }

    input.onProgress(36, 'Mixing soundtrack');
    const mixed = await mixVideoAudio(optimized.media.uri, input.music.id, {
      musicStartMs,
      musicDurationMs,
      ...((input.music.loopToFit || input.music.trimDuration != null) ? { loopMusic: true } : {}),
      videoDurationMs,
      videoVolume: input.videoVolume ?? 1,
      musicVolume: input.musicMuted ? 0 : input.musicVolume ?? 1,
      musicFadeInMs: input.musicMuted ? 0 : input.musicFadeInMs,
      musicFadeOutMs: input.musicMuted ? 0 : input.musicFadeOutMs,
      musicDucking: input.musicMuted ? undefined : musicDuckingWindow(input.duckingEnabled ?? false, input.voiceover),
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

  const voiceVideoDurationMs = Math.max(1, uploadInput.durationMs ?? (input.media.duration ?? 15) * 1000);
  const voiceDelayMs = input.voiceover?.startMs ?? 0;
  if (input.voiceover && voiceDelayMs < voiceVideoDurationMs) {
    input.onProgress(38, 'Mixing voiceover');
    const voiceMs = Math.max(1, Math.min(input.voiceover.durationMs, voiceVideoDurationMs - voiceDelayMs));
    // With music, the first mix already set the original and music levels, so the
    // video's sound keeps them at 1. Without music, the original sound uses its own level.
    const voiced = await AudioMixer.mix(uploadInput.uri, input.voiceover.uri, {
      musicStartMs: input.voiceover.sourceStartMs ?? 0,
      musicDelayMs: voiceDelayMs,
      musicDurationMs: voiceMs,
      videoDurationMs: voiceVideoDurationMs,
      videoVolume: input.music ? 1 : input.videoVolume ?? 1,
      musicVolume: input.voiceover.volume,
    });
    if (input.signal.aborted) throw new Error('cancelled');
    uploadInput = {
      ...uploadInput,
      uri: voiced.uri,
      fileName: 'esogram-reel-voiced.mp4',
      mimeType: 'video/mp4',
      fileSize: null,
      durationMs: voiced.durationMs,
    };
  }

  let effectsBaked = false;
  if (input.soundCues?.length) {
    input.onProgress(39, 'Mixing sound effects');
    const mixed = await mixTimelineSoundEffects({
      uri: uploadInput.uri, durationMs: Math.max(1, uploadInput.durationMs ?? (input.media.duration ?? 15) * 1000),
      cameraGain: input.music || input.voiceover ? 1 : input.videoVolume ?? 1,
      cues: input.soundCues, signal: input.signal,
    });
    if (mixed) {
      effectsBaked = true;
      uploadInput = { ...uploadInput, uri: mixed.uri, fileName: 'esogram-reel-effects.mp4',
        mimeType: 'video/mp4', fileSize: null, durationMs: mixed.durationMs };
    }
  }
  input.onRenderedMedia?.(uploadInput.uri);
  // Reel streaming copies: 720p is the main file and 360p is the instant-start
  // file. The big original never goes to the player. The native encoder also
  // writes a streamable MP4 (moov atom first on Android).
  input.onProgress(40, 'Preparing video qualities');
  let highQuality = uploadInput;
  let lowQuality: typeof uploadInput | null = null;
  let hd: typeof uploadInput | null = null;
  try {
    hd = await makeReelVariantVideo(uploadInput, 720, { signal: input.signal });
  } catch (error) {
    if (input.signal.aborted) throw error;
    throw new Error('This video could not be converted to a playable format. Please try again.');
  }
  // A build without an encoder (web) keeps the original. If the encoder exists
  // and fails, makeReelVariantVideo throws and the reel is not published.
  if (hd) highQuality = hd;
  try {
    lowQuality = (await makeReelVariantVideo(uploadInput, 360, { signal: input.signal })) ?? (await makeLowQualityVideo(uploadInput, { signal: input.signal }));
  } catch (error) {
    if (input.signal.aborted) throw error;
  }
  if (input.signal.aborted) throw new Error('cancelled');
  input.onProgress(44, 'Uploading video');
  const video = await uploadMedia(highQuality, {
    signal: input.signal,
    onProgress: (value) => input.onProgress(Math.round(44 + value * 44), 'Uploading video'),
  });
  // The 360p copy uploads beside the poster. A failure only drops the second quality.
  input.onProgress(88, 'Preparing video qualities');
  const lowTask = (async (): Promise<string | null> => {
    try {
      if (!lowQuality) return null;
      return (await uploadMedia(lowQuality, { signal: input.signal })).key;
    } catch {
      return null;
    }
  })();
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
  const lowKey = await lowTask;
  if (input.signal.aborted) throw new Error('cancelled');
  input.onPublish();
  input.onProgress(95, 'Publishing reel');
  return createPost({
    imageKey: video.key,
    mediaUrl: video.url,
    mediaType: 'video',
    posterKey,
    lowKey,
    mediaMetadata: optimized.metadata,
    caption: input.caption,
    title: input.title,
    linkUrl: input.linkUrl,
    linkedPostId: input.linkedPostId ?? null,
    locationId: input.locationId,
    taggedUsers: input.taggedUsers,
    audience: input.audience,
    allowComments: input.allowComments ?? true,
    allowReuse: input.allowReuse ?? false,
    contentDisclosure: input.contentDisclosure ?? 'none',
    aiGenerated: input.aiGenerated ?? false,
    subscriberPreviewSeconds: input.subscriberPreviewSeconds ?? 0,
    hideFromFeed: input.hideFromFeed,
    allowDownloads: input.allowDownloads,
    postKind: 'reel',
    editorData: input.autoCutPlan || input.editorDraft
      ? {
          ...(input.editorData ?? {}),
          ...(input.autoCutPlan ? { auto_cut_plan: input.autoCutPlan } : {}),
          ...(input.editorDraft ? { editor_draft: input.editorDraft } : {}),
        }
      : input.editorData ?? null,
    publishKey: input.publishKey,
    scheduledAt: input.scheduledAt ?? null,
    // The uploaded file already has both gains applied. Keep the track credit,
    // but tell feed and Reels players not to stream its soundtrack a second time.
    videoVolume: input.music || input.voiceover || effectsBaked ? 1 : input.videoVolume ?? 1,
    musicVolume: input.music ? 0 : input.musicVolume ?? 1,
    musicMuted: input.musicMuted ?? false,
    tags: (input.caption.match(/#[\w.]+/g) ?? []).map((tag) => tag.slice(1)),
    audio: input.music
      ? {
          id: input.music.id, name: input.music.title, artist: input.music.artist, artworkUrl: null,
          startTime: input.music.trimStart ?? input.music.startTime ?? 0,
          duration: input.music.trimDuration ?? input.music.duration,
          trimStart: input.music.trimStart ?? input.music.startTime ?? 0,
          trimDuration: input.music.trimDuration ?? input.music.duration,
        }
      : input.audioId
        ? { id: input.audioId, name: input.audioName ?? 'Audio', artist: input.audioArtist ?? '', artworkUrl: null }
        : null,
  });
}

export function publishVideoReel(
  input: Parameters<typeof publishVideoReelInner>[0]
): ReturnType<typeof publishVideoReelInner> {
  return runWithUploadBackground(() => publishVideoReelInner(input));
}

async function runWithUploadBackground<T>(task: () => Promise<T>): Promise<T> {
  let release: (() => void) | undefined;
  try {
    const mod = await import('@/lib/backgroundWork');
    release = mod.startBackgroundWork('upload', 'Uploading reel', 'Your reel keeps uploading while you use other apps.');
  } catch {
    // Background keep-alive is optional.
  }
  try {
    return await task();
  } finally {
    release?.();
  }
}
