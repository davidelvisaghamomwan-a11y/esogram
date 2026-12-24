export const VOICE_MUSIC_GAIN = 0.3;

export function musicDuckingWindow(
  enabled: boolean,
  voice: { startMs?: number; durationMs: number; volume: number } | null | undefined,
) {
  if (!enabled || !voice || voice.durationMs <= 0 || voice.volume <= 0) return undefined;
  const startMs = Math.max(0, voice.startMs ?? 0);
  return { startMs, endMs: startMs + voice.durationMs, gain: VOICE_MUSIC_GAIN };
}

export function musicGainAt(timeMs: number, window: ReturnType<typeof musicDuckingWindow>) {
  return window && timeMs >= window.startMs && timeMs < window.endMs ? window.gain : 1;
}
