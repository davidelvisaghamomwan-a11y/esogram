/** Short, deterministic tones generated on-device. Drafts only store cue metadata. */
export const TIMELINE_SOUND_EFFECTS = {
  pop: { title: 'Pop', durationMs: 160, fromHz: 560, toHz: 220 },
  chime: { title: 'Chime', durationMs: 420, fromHz: 880, toHz: 880 },
  sweep: { title: 'Sweep', durationMs: 320, fromHz: 240, toHz: 1100 },
} as const;

export type TimelineSoundId = keyof typeof TIMELINE_SOUND_EFFECTS;
export type TimelineSoundCue = { id: string; soundId: TimelineSoundId; startMs: number; gain: number; durationMs?: number };
export const MAX_SOUND_CUES = 12;
export const MAX_SOUND_DURATION_MS = 60_000;
const SAMPLE_RATE = 44_100;

export function normalizeSoundCues(value: readonly TimelineSoundCue[] | undefined): TimelineSoundCue[] {
  if (!Array.isArray(value)) return [];
  return value.filter((cue) => cue && typeof cue.id === 'string' &&
    Object.prototype.hasOwnProperty.call(TIMELINE_SOUND_EFFECTS, cue.soundId) &&
    Number.isFinite(cue.startMs) && cue.startMs >= 0 && cue.startMs < MAX_SOUND_DURATION_MS &&
    Number.isFinite(cue.gain) && cue.gain >= 0 &&
    (cue.durationMs == null || (Number.isFinite(cue.durationMs) && cue.durationMs > 0)))
    .slice(0, MAX_SOUND_CUES)
    .map((cue: TimelineSoundCue) => ({ id: cue.id, soundId: cue.soundId, startMs: Math.round(cue.startMs), gain: Math.min(1, cue.gain),
      ...(cue.durationMs != null ? { durationMs: Math.min(TIMELINE_SOUND_EFFECTS[cue.soundId].durationMs, Math.round(cue.durationMs)) } : {}),
    }));
}

/** Preserve the source phase when a sound crosses a slide/export boundary. */
export function renderSoundEffects(
  cues: readonly TimelineSoundCue[], durationMs: number, rangeStartMs = 0, ensureTrack = false,
): { bytes: Uint8Array<ArrayBuffer>; durationMs: number } | null {
  if (!Number.isFinite(durationMs) || durationMs <= 0 || !Number.isFinite(rangeStartMs)) return null;
  const start = Math.max(0, Math.round(rangeStartMs));
  const end = Math.min(MAX_SOUND_DURATION_MS, start + Math.floor(durationMs));
  const spans = normalizeSoundCues(cues).flatMap((cue) => {
    const effect = TIMELINE_SOUND_EFFECTS[cue.soundId];
    const from = Math.max(start, cue.startMs);
    const to = Math.min(end, cue.startMs + Math.min(effect.durationMs, cue.durationMs ?? effect.durationMs));
    return to > from ? [{ cue, effect, from, to }] : [];
  });
  if (end <= start || (!spans.length && !ensureTrack)) return null;
  const length = spans.length ? Math.max(...spans.map(({ to }) => to)) - start : Math.min(80, end - start);
  const frames = Math.floor(length * SAMPLE_RATE / 1000);
  const bytes = new Uint8Array(44 + frames * 2);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  };
  tag(0, 'RIFF'); view.setUint32(4, 36 + frames * 2, true); tag(8, 'WAVE');
  tag(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
  view.setUint16(22, 1, true); view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  tag(36, 'data'); view.setUint32(40, frames * 2, true);
  for (const { cue, effect, from, to } of spans) {
    const first = Math.floor((from - start) * SAMPLE_RATE / 1000);
    const last = Math.min(frames, Math.floor((to - start) * SAMPLE_RATE / 1000));
    const seconds = effect.durationMs / 1000;
    for (let i = first; i < last; i++) {
      const t = Math.max(0, i / SAMPLE_RATE + (start - cue.startMs) / 1000);
      const envelope = Math.min(1, t / 0.008) * Math.max(0, 1 - t / seconds) ** 2;
      const phase = 2 * Math.PI * (effect.fromHz * t + (effect.toHz - effect.fromHz) * t * t / (2 * seconds));
      const sample = Math.round(Math.sin(phase) * envelope * cue.gain * 15_000);
      const offset = 44 + i * 2;
      view.setInt16(offset, Math.max(-32768, Math.min(32767, view.getInt16(offset, true) + sample)), true);
    }
  }
  return { bytes, durationMs: length };
}
