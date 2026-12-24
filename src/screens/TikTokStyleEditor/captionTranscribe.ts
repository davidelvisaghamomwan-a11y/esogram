import { Platform } from 'react-native';
import { ApiError, apiRequest } from '@/lib/api';

/** A timed caption cue returned by the Worker (seconds in the source file). */
export type TranscribedCaption = { text: string; start: number; end: number };

/** OpenAI accepts audio and video files up to 25 MB. */
export const MAX_CAPTION_FILE_BYTES = 25 * 1024 * 1024;

export type CaptionTranscribeErrorCode = 'too_large' | 'no_speech' | 'unconfigured' | 'unavailable' | 'sign_in';

export class CaptionTranscribeError extends Error {
  code: CaptionTranscribeErrorCode;
  constructor(code: CaptionTranscribeErrorCode, message: string) {
    super(message);
    this.name = 'CaptionTranscribeError';
    this.code = code;
  }
}

function fileFor(uri: string): { name: string; type: string } {
  const clean = uri.split('?')[0].toLowerCase();
  if (clean.endsWith('.mov')) return { name: 'clip.mov', type: 'video/quicktime' };
  if (clean.endsWith('.webm')) return { name: 'clip.webm', type: 'video/webm' };
  if (clean.endsWith('.m4a')) return { name: 'clip.m4a', type: 'audio/mp4' };
  if (clean.endsWith('.mp3')) return { name: 'clip.mp3', type: 'audio/mpeg' };
  if (clean.endsWith('.wav')) return { name: 'clip.wav', type: 'audio/wav' };
  return { name: 'clip.mp4', type: 'video/mp4' };
}

async function fileSize(uri: string): Promise<number | null> {
  try {
    if (Platform.OS === 'web') {
      const blob = await (await fetch(uri)).blob();
      return blob.size;
    }
    const legacy = await import('expo-file-system/legacy');
    const info = await legacy.getInfoAsync(uri);
    return info.exists && typeof info.size === 'number' ? info.size : null;
  } catch {
    return null;
  }
}

/**
 * Sends the selected clip to the Worker, which asks OpenAI Whisper for timed
 * cues and falls back to Cloudflare Workers AI when OpenAI fails. Supports
 * MP4, MOV and WebM files up to 25 MB.
 */
export async function transcribeCaptions(
  uri: string,
  durationSeconds: number,
  signal?: AbortSignal
): Promise<TranscribedCaption[]> {
  const size = await fileSize(uri);
  if (size !== null && size > MAX_CAPTION_FILE_BYTES) {
    throw new CaptionTranscribeError('too_large', 'The clip is larger than 25 MB.');
  }
  const { name, type } = fileFor(uri);
  const form = new FormData();
  if (Platform.OS === 'web') {
    const blob = await (await fetch(uri)).blob();
    if (blob.size > MAX_CAPTION_FILE_BYTES) {
      throw new CaptionTranscribeError('too_large', 'The clip is larger than 25 MB.');
    }
    form.append('file', blob, name);
  } else {
    // React Native's FormData takes a file descriptor object here.
    form.append('file', { uri, name, type } as unknown as Blob);
  }
  form.append('duration', String(Math.max(0.1, Math.min(600, durationSeconds))));
  let data: { cues?: TranscribedCaption[] };
  try {
    data = await apiRequest<{ cues?: TranscribedCaption[] }>(
      '/api/editor/transcribe',
      { method: 'POST', body: form, signal },
      120000,
      false,
      true
    );
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.code === 'too_large' || error.status === 413) {
        throw new CaptionTranscribeError('too_large', error.message);
      }
      if (error.code === 'ai_unconfigured') {
        throw new CaptionTranscribeError('unconfigured', error.message);
      }
      if (error.status === 401 || error.code === 'session_required') {
        throw new CaptionTranscribeError('sign_in', error.message);
      }
      if (
        error.code === 'ai_unavailable' ||
        error.code === 'ai_out_of_credits' ||
        error.code === 'ai_provider_error' ||
        error.status >= 500
      ) {
        throw new CaptionTranscribeError('unavailable', error.message);
      }
    }
    if (signal?.aborted) throw error;
    throw new CaptionTranscribeError(
      'unavailable',
      error instanceof Error ? error.message : 'Auto captions could not run.'
    );
  }
  const cues = Array.isArray(data?.cues)
    ? data.cues
        .filter(
          (cue) =>
            cue &&
            typeof cue.text === 'string' &&
            cue.text.trim() &&
            Number.isFinite(cue.start) &&
            Number.isFinite(cue.end) &&
            cue.end > cue.start
        )
        .map((cue) => ({
          text: cue.text.replace(/\s+/g, ' ').trim().slice(0, 200),
          start: Math.max(0, cue.start),
          end: Math.max(0, cue.end),
        }))
    : [];
  if (!cues.length) throw new CaptionTranscribeError('no_speech', 'No speech was found in this clip.');
  return cues;
}
