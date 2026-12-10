/**
 * Voice messages: waveform, transcriptions and the voice settings.
 *
 * A voice message is a normal DM message with `kind: 'voice'`, `media` (the
 * recording) and `durationMs`. Everything here is the extra data the bubble,
 * the history screen and the settings need.
 *
 * There is no server yet, so a transcription is a canned line unless the
 * message already carries one. `POST /api/voice/:id/transcribe` returns the
 * same shape the store keeps.
 */

export const MAX_VOICE_MS = 60_000;
/** Anything shorter is a mistake, not a message. */
export const MIN_VOICE_MS = 1_000;

export type VoiceQuality = 'high' | 'low';
export type VoiceAllow = 'everyone' | 'followers' | 'nobody';

export type VoiceSettings = {
  /** Who may send you a voice message. */
  allow: VoiceAllow;
  /** Show a transcription under every voice message. */
  autoTranscribe: boolean;
  /** High sounds better; Low saves data. */
  quality: VoiceQuality;
  /** Play the next voice message when this one ends. */
  autoPlay: boolean;
};

export const DEFAULT_VOICE_SETTINGS: VoiceSettings = {
  allow: 'everyone',
  autoTranscribe: false,
  quality: 'high',
  autoPlay: true,
};

/**
 * A steady waveform for one message. The same id always gives the same bars,
 * so the drawing does not jump between renders.
 */
export function waveformFor(seed: string, count = 24): number[] {
  let hash = 7;
  for (let index = 0; index < seed.length; index += 1) {
    hash = (hash * 31 + seed.charCodeAt(index)) % 100000;
  }
  return Array.from({ length: count }, (_, index) => {
    hash = (hash * 1103515245 + 12345) % 2147483647;
    // 4–24 px: quiet starts, louder middle.
    const base = 4 + (hash % 21);
    const shape = Math.sin(((index + 1) / count) * Math.PI) * 6;
    return Math.round(base + shape);
  });
}

/** The canned lines the mock transcriber returns. */
const TRANSCRIPT_LINES = [
  'Hey, how are you?',
  'I am on my way, five minutes.',
  'That photo came out so well.',
  'Can we move it to tomorrow?',
  'Listen to this, you will love it.',
  'Thank you for last night. It was fun.',
];

export function mockTranscript(id: string): string {
  const sum = id.split('').reduce((total, char) => total + char.charCodeAt(0), 0);
  return TRANSCRIPT_LINES[sum % TRANSCRIPT_LINES.length];
}

/** "0:12" from 12000. */
export function voiceClock(ms: number | undefined): string {
  const total = Math.max(0, Math.round((ms ?? 0) / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

/** The speed chip label: "1x", "1.5x" or "2x". */
export function speedLabel(speed: number): string {
  return `${Number.isInteger(speed) ? speed : speed.toFixed(1)}x`;
}

/** Approximate size of a recording, for Manage storage. */
export function voiceSizeKb(ms: number, quality: VoiceQuality): number {
  const perMinute = quality === 'high' ? 900 : 420;
  return Math.round((Math.max(ms, 0) / 60_000) * perMinute);
}

export function storageLabel(kb: number): string {
  if (kb < 1024) return `${kb} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}
