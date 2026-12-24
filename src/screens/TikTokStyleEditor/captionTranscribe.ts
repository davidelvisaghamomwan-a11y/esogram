import { Platform } from 'react-native';
import { ApiError, apiRequest } from '@/lib/api';

/** Word timing inside a caption line, in seconds of the source file. */
export type TranscribedWord = { text: string; start: number; end: number };
/** A timed caption cue returned by the Worker (seconds in the source file). */
export type TranscribedCaption = { text: string; start: number; end: number; words: TranscribedWord[] };
export type TranscribedResult = { cues: TranscribedCaption[]; language: string | null };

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
 * Sends a video or voiceover file to the Worker, which asks OpenAI Whisper for
 * timed cues with word timings. If OpenAI fails it falls back to Cloudflare
 * Workers AI (`@cf/openai/whisper-large-v3-turbo`). Supports MP4, MOV, WebM
 * and audio files up to 25 MB. `language` is 'auto' or an ISO code.
 */
export async function transcribeCaptions(
  uri: string,
  durationSeconds: number,
  signal?: AbortSignal,
  language = 'auto'
): Promise<TranscribedResult> {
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
  if (language && language !== 'auto') form.append('language', language);
  let data: { cues?: TranscribedCaption[]; language?: string | null };
  try {
    data = await apiRequest<{ cues?: TranscribedCaption[]; language?: string | null }>(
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
        .map((cue) => {
          const text = cue.text.replace(/\s+/g, ' ').trim().slice(0, 200);
          const start = Math.max(0, cue.start);
          const end = Math.max(0, cue.end);
          const rawWords = Array.isArray(cue.words) ? cue.words : [];
          const words = rawWords
            .filter(
              (word) =>
                word &&
                typeof word.text === 'string' &&
                word.text.trim() &&
                Number.isFinite(word.start) &&
                Number.isFinite(word.end) &&
                word.end > word.start
            )
            .map((word) => ({
              text: word.text.trim().slice(0, 60),
              start: Math.max(0, word.start),
              end: Math.max(0, word.end),
            }));
          return { text, start, end, words };
        })
    : [];
  if (!cues.length) throw new CaptionTranscribeError('no_speech', 'No speech was found in this clip.');
  return { cues, language: typeof data?.language === 'string' && data.language ? data.language : null };
}
