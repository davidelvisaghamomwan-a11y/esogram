import type { TimelineSoundCue } from '@/lib/media/timelineSoundEffects';

export const MAGIC_STYLES = ['None', 'Viral', 'Cinematic', 'Beat Zoom', 'Glitch', 'Dream', 'Retro', 'Neon'] as const;
export type MagicStyle = typeof MAGIC_STYLES[number];
export type MagicLook = { style: MagicStyle; intensity: number };
export const NO_MAGIC: MagicLook = { style: 'None', intensity: 72 };

const tints: Record<MagicStyle, string> = {
  None: 'transparent', Viral: '#ec684f', Cinematic: '#207b79', 'Beat Zoom': '#de874b',
  Glitch: '#773af5', Dream: '#efd4ff', Retro: '#ab7545', Neon: '#c600ef',
};

export function buildMagicPlan(look: MagicLook, duration: number, cuts: number[] = [], beats?: number[]) {
  const intensity = Math.min(1, Math.max(0, look.intensity / 100));
  const active = look.style !== 'None' && intensity > 0 && duration > 0;
  const pulses = !active || !['Viral', 'Beat Zoom'].includes(look.style) ? []
    : (beats?.length ? beats : Array.from({ length: Math.min(120, Math.floor(duration)) }, (_, i) => i + 1))
      .filter((position) => position > 0 && position < duration);
  const transitions = active && look.style === 'Glitch' ? cuts.filter((position) => position > 0 && position < duration) : [];
  const cues: TimelineSoundCue[] = (look.style === 'Viral' ? pulses : transitions).map((time, i) => ({
    id: `magic-${i}`, startMs: Math.round(time * 1000), soundId: look.style === 'Viral' ? 'pop' : 'sweep',
    gain: intensity * 0.35,
  }));
  return {
    active, tint: tints[look.style], opacity: active ? (look.style === 'Beat Zoom' ? 0.09 : 0.25) * intensity : 0,
    zoomCentersMs: pulses.map((p) => p * 1000),
    zoomStrength: pulses.length ? 0.2 * intensity : 0,
    driftStrength: active && look.style === 'Cinematic' ? 0.22 * intensity : 0,
    flashCenters: look.style === 'Viral' ? pulses : transitions,
    flashOpacity: active ? intensity * (look.style === 'Glitch' ? 0.48 : 0.32) : 0,
    fade: active && look.style === 'Cinematic' ? Math.min(0.6, duration / 2) : 0,
    fadeOpacity: intensity,
    cues,
  };
}

export function magicFrame(plan: ReturnType<typeof buildMagicPlan>, time: number, duration: number) {
  const pulse = plan.zoomCentersMs.reduce((peak, center) => Math.max(peak, 1 - Math.abs(time * 1000 - center) / 160), 0);
  const flash = plan.flashCenters.reduce((peak, center) => Math.max(peak, 1 - Math.abs(time - center) / 0.12), 0);
  const fade = plan.fade ? Math.max(0, 1 - Math.min(time, duration - time) / plan.fade) : 0;
  return {
    scale: (1 + plan.zoomStrength * pulse) * (1 + plan.driftStrength * Math.min(1, Math.max(0, time / Math.max(duration, 0.001)))),
    flash: flash * plan.flashOpacity,
    fade: fade * plan.fadeOpacity,
  };
}
