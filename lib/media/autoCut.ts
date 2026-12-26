/**
 * AutoCut presets and deterministic cut plans for the video editor.
 *
 * A plan is non-destructive: it never trims or replaces the source file. The
 * preview loops through the active segment, and the publish pipeline receives
 * the plan with the post metadata.
 *
 * UI is TikTok-inspired: users browse generated "edits" (presets) as cards,
 * then apply one. Cuts remain client-side deterministic until a server AI
 * pipeline is wired.
 */

export type AutoCutPresetId = "original" | "beat_15s" | "fast_punch" | "slow_cinematic";

export interface AutoCutSegment {
  id: string;
  startMs: number;
  endMs: number;
  playbackRate: number;
  transition: "cut" | "punch_zoom" | "crossfade";
}

export interface AutoCutPlan {
  presetId: AutoCutPresetId;
  segments: AutoCutSegment[];
  maxDurationMs: number;
  /** Missing on older drafts, which use the active clip. */
  clipId?: string;
}

type AutoCutClip = { id: string; type: string; start: number; end: number; sourceDuration: number; initialSpeed?: number; editSpeed?: number; speedCurve?: unknown };

/** Apply an AutoCut plan only to its source clip, preserving the other clips' speeds and trims. */
export function autoCutExportClips<T extends AutoCutClip>(clips: T[], plan: AutoCutPlan | null, currentIndex: number, speed: number): T[] {
  if (!plan || plan.presetId === 'original') return clips;
  if (!Number.isFinite(speed) || speed <= 0 || !plan.segments.length) throw new Error('The AutoCut plan is invalid. Reset AutoCut and try again.');
  if (plan.clipId && clips.filter((clip) => clip.id === plan.clipId).length !== 1) {
    throw new Error('The AutoCut clip is missing or duplicated. Reset AutoCut and try again.');
  }
  const index = plan.clipId ? clips.findIndex((clip) => clip.id === plan.clipId) : currentIndex;
  const clip = clips[index];
  if (!clip || clip.type !== 'video') throw new Error('The AutoCut clip is missing. Reset AutoCut and try again.');
  if (clip.speedCurve) throw new Error('Reset the speed curve before applying AutoCut.');
  const first = plan.segments[0], last = plan.segments[plan.segments.length - 1];
  const rate = first.playbackRate;
  if (plan.segments.some((segment, at) => !Number.isFinite(segment.startMs) || !Number.isFinite(segment.endMs) ||
      segment.endMs <= segment.startMs || segment.playbackRate !== rate ||
      (at > 0 && segment.startMs !== plan.segments[at - 1].endMs))) {
    throw new Error('The AutoCut plan is invalid. Reset AutoCut and try again.');
  }
  const start = Math.max(0, clip.start, first.startMs / 1000);
  const end = Math.min(clip.sourceDuration, clip.end, last.endMs / 1000);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || !Number.isFinite(rate) || rate < 0.25 || rate > 4) {
    throw new Error('The AutoCut plan no longer matches this clip. Reset AutoCut and try again.');
  }
  return clips.map((item, at) => at === index
    ? { ...item, start, end, initialSpeed: rate / speed, editSpeed: undefined }
    : item);
}

export function autoCutForClip(plan: AutoCutPlan | null, clipId: string | undefined): AutoCutPlan | null {
  return plan && (!plan.clipId || plan.clipId === clipId) ? plan : null;
}

/** Convert punch boundaries that survive trimming to positions on the output timeline. */
export function autoCutPunchCenters(plan: AutoCutPlan, startMs: number, endMs: number, timelineStartMs: number): number[] {
  const rate = plan.segments[0]?.playbackRate;
  if (!rate || !Number.isFinite(rate) || rate <= 0) return [];
  return plan.segments.slice(0, -1).flatMap((segment) =>
    segment.transition === 'punch_zoom' && segment.endMs > startMs && segment.endMs < endMs
      ? [timelineStartMs + (segment.endMs - startMs) / rate]
      : []);
}

/** An estimated beat grid relative to the start of an analyzed music segment. */
export type AutoCutBeatGrid = { bpm: number; beatsMs: number[]; confidence: number };

/** Arrange selected videos without changing their sources, ending each clip on a song beat. */
export function arrangeAutoCutVideos<T extends AutoCutClip>(
  items: readonly { clip: T; speed: number }[], beatsMs: readonly number[], durationMs: number,
): T[] {
  if (!items.length || items.length > 30 || !Number.isFinite(durationMs) || durationMs <= 0 || durationMs > 30_000 ||
      beatsMs.length > 200 || beatsMs.some((beat, index) => !Number.isFinite(beat) || beat <= 0 || beat > durationMs || (index > 0 && beat <= beatsMs[index - 1]))) {
    throw new Error('The song or selected clips cannot be synced.');
  }
  const ids = new Set<string>();
  const available = items.map(({ clip, speed }) => {
    if (clip.type !== 'video' || !clip.id || ids.has(clip.id) || clip.speedCurve || !Number.isFinite(speed) || speed < 0.25 || speed > 4 ||
        !Number.isFinite(clip.start) || !Number.isFinite(clip.end) || !Number.isFinite(clip.sourceDuration) ||
        clip.start < 0 || clip.end > clip.sourceDuration || clip.end <= clip.start) {
      throw new Error('Choose valid videos without speed curves for AutoCut.');
    }
    ids.add(clip.id);
    return { maxLength: (clip.end - clip.start) * 1000 / speed, minLength: Math.max(500, 500 / speed) };
  });
  const boundaries = [0, ...beatsMs];
  const target = Math.min(durationMs, available.reduce((sum, value) => sum + value.maxLength, 0)) / items.length;
  let states = new Map<number, { cost: number; ends: number[] }>([[0, { cost: 0, ends: [] }]]);
  for (const { maxLength, minLength } of available) {
    const next = new Map<number, { cost: number; ends: number[] }>();
    for (const [previousIndex, previous] of states) {
      for (let index = previousIndex + 1; index < boundaries.length; index += 1) {
        const length = boundaries[index] - boundaries[previousIndex];
        if (length < minLength) continue;
        if (length > maxLength + 0.001) break;
        const cost = previous.cost + Math.abs(length - target);
        const existing = next.get(index);
        if (!existing || cost < existing.cost) next.set(index, { cost, ends: [...previous.ends, boundaries[index]] });
      }
    }
    states = next;
    if (!states.size) throw new Error('Choose longer videos or a different song to match its beats.');
  }
  const result = [...states.values()].reduce((best, state) => {
    const score = state.cost + (durationMs - state.ends[state.ends.length - 1]) * 0.1;
    const bestScore = best.cost + (durationMs - best.ends[best.ends.length - 1]) * 0.1;
    return score < bestScore ? state : best;
  });
  let previous = 0;
  return items.map(({ clip, speed }, index) => {
    const lengthMs = result.ends[index] - previous;
    previous = result.ends[index];
    return { ...clip, end: Math.min(clip.end, clip.start + lengthMs * speed / 1000) };
  });
}

/** Select one detected beat per transition for a non-destructive photo preview. */
export function photoBeatPreviewBoundaries(beatsMs: readonly number[], photoCount: number, durationMs: number): number[] {
  const minimumMs = 500;
  if (!Number.isInteger(photoCount) || photoCount < 2 || photoCount > 10 || !Number.isFinite(durationMs) ||
      durationMs < photoCount * minimumMs || durationMs > 15_000 || beatsMs.length > 200 ||
      beatsMs.some((beat, index) => !Number.isFinite(beat) || beat <= 0 || beat >= durationMs || (index > 0 && beat <= beatsMs[index - 1]))) {
    throw new Error('Choose a longer sound or fewer photos for the beat preview.');
  }
  let states = new Map<number, { cost: number; boundaries: number[] }>([[-1, { cost: 0, boundaries: [] }]]);
  for (let slide = 1; slide < photoCount; slide += 1) {
    const next = new Map<number, { cost: number; boundaries: number[] }>();
    for (const [previousIndex, previous] of states) {
      const previousBeat = previousIndex < 0 ? 0 : beatsMs[previousIndex];
      for (let index = previousIndex + 1; index < beatsMs.length; index += 1) {
        const beat = beatsMs[index];
        if (beat - previousBeat < minimumMs) continue;
        if (durationMs - beat < (photoCount - slide) * minimumMs) break;
        const cost = previous.cost + Math.abs(beat - slide * durationMs / photoCount);
        if (!next.has(index) || cost < next.get(index)!.cost) next.set(index, { cost, boundaries: [...previous.boundaries, beat] });
      }
    }
    states = next;
    if (!states.size) throw new Error('Could not find enough beats for these photos.');
  }
  return [...states.values()].reduce((best, value) => value.cost < best.cost ? value : best).boundaries;
}

/** Analyze a selected song segment and arrange videos against its estimated beat grid. */
export async function analyzeAutoCutSong<T extends AutoCutClip>(
  items: readonly { clip: T; speed: number }[], source: string, startMs: number, durationMs: number,
  readEnvelope: (source: string, startMs: number, durationMs: number) => Promise<{ intervalMs: number; levels: number[] }>,
  signal?: AbortSignal,
): Promise<{ clips: T[]; grid: AutoCutBeatGrid }> {
  if (!source || !Number.isFinite(startMs) || startMs < 0 || !Number.isFinite(durationMs) || durationMs < 2000 || durationMs > 15_000) {
    throw new Error('Choose a song segment at least two seconds long.');
  }
  if (signal?.aborted) throw new Error('Song analysis cancelled.');
  const envelope = await readEnvelope(source, startMs, durationMs);
  if (signal?.aborted) throw new Error('Song analysis cancelled.');
  if (!envelope || !Array.isArray(envelope.levels)) throw new Error('Could not analyze the selected audio.');
  const grid = detectAutoCutBeats(envelope.levels, envelope.intervalMs);
  if (!grid) throw new Error('Could not find a steady beat in this song segment.');
  return { clips: arrangeAutoCutVideos(items, grid.beatsMs.filter((beat) => beat > 0), durationMs), grid };
}

/**
 * Find a regular beat grid from short-window RMS levels decoded from a song.
 * Returns null for silence, sparse transients, or timing without a clear grid.
 * The envelope must be sampled at 10–50 ms; display waveforms are too coarse.
 */
export function detectAutoCutBeats(levels: readonly number[], intervalMs: number): AutoCutBeatGrid | null {
  if (!Number.isFinite(intervalMs) || intervalMs < 10 || intervalMs > 50 ||
      levels.length < 2000 / intervalMs || levels.length > 60000 / intervalMs ||
      levels.some((level) => !Number.isFinite(level) || level < 0)) return null;
  const maximum = Math.max(...levels);
  if (maximum < 0.0001) return null;
  const normalized = levels.map((level) => Math.min(1, level / maximum));
  const window = Math.max(2, Math.round(200 / intervalMs));
  const flux = normalized.map((level, index) => {
    const from = Math.max(0, index - window);
    const previous = normalized.slice(from, index);
    const baseline = previous.length ? previous.reduce((sum, value) => sum + value, 0) / previous.length : 0;
    return Math.max(0, level - baseline);
  });
  const peaks: { ms: number; strength: number }[] = [];
  const gap = Math.max(1, Math.ceil(180 / intervalMs));
  for (let index = 1; index < flux.length - 1; index += 1) {
    const strength = flux[index];
    if (strength < 0.12 || strength < flux[index - 1] || strength <= flux[index + 1]) continue;
    const peak = { ms: index * intervalMs, strength };
    const last = peaks[peaks.length - 1];
    if (last && peak.ms - last.ms < gap * intervalMs) {
      if (peak.strength > last.strength) peaks[peaks.length - 1] = peak;
    } else peaks.push(peak);
  }
  if (peaks.length < 4) return null;

  // Score both coverage of detected attacks and occupancy of the candidate grid,
  // which reduces half-time and double-time matches. Cap work for long audio.
  const candidates = peaks.slice(0, 100);
  const durationMs = levels.length * intervalMs;
  let best: { bpm: number; period: number; phase: number; confidence: number } | null = null;
  for (let bpm = 60; bpm <= 190; bpm += 1) {
    const period = 60000 / bpm;
    for (const anchor of candidates.slice(0, 24)) {
      const phase = anchor.ms % period;
      let matched = 0;
      for (const peak of candidates) {
        const position = (peak.ms - phase) / period;
        if (Math.abs(position - Math.round(position)) * period <= Math.min(80, period * 0.16)) matched += 1;
      }
      const possible = Math.max(1, Math.floor((candidates[candidates.length - 1].ms - candidates[0].ms) / period) + 1);
      const coverage = matched / candidates.length;
      const occupancy = Math.min(1, matched / possible);
      const confidence = 2 * coverage * occupancy / Math.max(0.0001, coverage + occupancy);
      if (!best || confidence > best.confidence + 0.001 ||
          (Math.abs(confidence - best.confidence) <= 0.001 && Math.abs(bpm - 120) < Math.abs(best.bpm - 120))) {
        best = { bpm, period, phase, confidence };
      }
    }
  }
  if (!best || best.confidence < 0.65) return null;
  const beatsMs: number[] = [];
  const first = Math.max(0, peaks[0].ms - best.period);
  const last = Math.min(durationMs, peaks[peaks.length - 1].ms + best.period);
  const radius = Math.max(intervalMs * 2, 100);
  for (let time = best.phase; time < last; time += best.period) {
    if (time < first) continue;
    const from = Math.max(0, Math.floor((time - radius) / intervalMs));
    const to = Math.min(normalized.length, Math.ceil((time + radius) / intervalMs) + 1);
    if (normalized.slice(from, to).some((level) => level >= 0.01)) beatsMs.push(Math.round(time));
  }
  if (beatsMs.length < 2) return null;
  return { bpm: best.bpm, beatsMs, confidence: best.confidence };
}

export const AUTOCUT_MAX_BUDGET_MS = 30_000;

export type AutoCutPresetMeta = {
  id: AutoCutPresetId;
  labelKey: string;
  /** Short TikTok-style card subtitle */
  blurb: string;
  defaultDurationMs: number;
  /** Accent for the result card */
  accent: string;
  /** Ionicons name used on the card */
  icon: "musical-notes" | "flash" | "film" | "infinite";
};

export const AUTOCUT_PRESETS: ReadonlyArray<AutoCutPresetMeta> = [
  {
    id: "beat_15s",
    labelKey: "editor.autocut.beat15s",
    blurb: "Tight 15s cuts locked to a beat feel",
    defaultDurationMs: 15_000,
    accent: "#FE2C55",
    icon: "musical-notes",
  },
  {
    id: "fast_punch",
    labelKey: "editor.autocut.fastPunch",
    blurb: "Snappy punch-zoom cuts · high energy",
    defaultDurationMs: 15_000,
    accent: "#25F4EE",
    icon: "flash",
  },
  {
    id: "slow_cinematic",
    labelKey: "editor.autocut.slowCinematic",
    blurb: "Longer holds · cinematic pacing",
    defaultDurationMs: 30_000,
    accent: "#A855F7",
    icon: "film",
  },
  {
    id: "original",
    labelKey: "editor.autocut.original",
    blurb: "Keep full clip · no automatic cuts",
    defaultDurationMs: 30_000,
    accent: "#FFFFFF",
    icon: "infinite",
  },
];

export function buildAutoCutPlan(
  presetId: AutoCutPresetId,
  sourceDurationMs: number,
  maxBudgetMs = AUTOCUT_MAX_BUDGET_MS
): AutoCutPlan {
  const safeDuration = Math.max(1_000, Math.min(sourceDurationMs || maxBudgetMs, maxBudgetMs));

  if (presetId === "original") {
    return {
      presetId,
      maxDurationMs: safeDuration,
      segments: [
        { id: "seg-0", startMs: 0, endMs: safeDuration, playbackRate: 1, transition: "cut" },
      ],
    };
  }

  const sliceMs = presetId === "fast_punch" ? 2_500 : presetId === "slow_cinematic" ? 5_000 : 3_750;
  const targetMs = presetId === "beat_15s" ? Math.min(safeDuration, 15_000) : safeDuration;
  const segments: AutoCutSegment[] = [];

  let cursor = 0;
  let index = 0;
  while (cursor < targetMs) {
    const endMs = Math.min(targetMs, cursor + sliceMs);
    segments.push({
      id: `seg-${index}`,
      startMs: cursor,
      endMs,
      playbackRate: presetId === "fast_punch" ? 1.15 : presetId === "slow_cinematic" ? 0.9 : 1,
      transition: presetId === "fast_punch" ? "punch_zoom" : presetId === "slow_cinematic" ? "crossfade" : "cut",
    });
    cursor = endMs;
    index += 1;
  }

  return { presetId, maxDurationMs: targetMs, segments };
}

/** Apply a preset within the user's current source trim. */
export function buildAutoCutPlanForRange(presetId: AutoCutPresetId, startMs: number, endMs: number): AutoCutPlan | null {
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return null;
  const start = Math.max(0, Math.round(startMs));
  const duration = Math.round(endMs) - start;
  if (duration <= 0) return null;
  const plan = buildAutoCutPlan(presetId, duration);
  const segments = plan.segments.flatMap((segment) => {
    const end = Math.min(duration, segment.endMs);
    return end > segment.startMs ? [{ ...segment, startMs: start + segment.startMs, endMs: start + end }] : [];
  });
  return segments.length ? { ...plan, maxDurationMs: Math.min(duration, plan.maxDurationMs), segments } : null;
}

/** Build cuts inside a template's existing source range without changing its speed. */
export function buildTemplateAutoCutPlan(startMs: number, endMs: number, playbackRate: number): AutoCutPlan | null {
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || !Number.isFinite(playbackRate) || playbackRate <= 0) return null;
  const start = Math.max(0, Math.round(startMs));
  const duration = Math.round(endMs) - start;
  if (duration <= 0) return null;
  const plan = buildAutoCutPlan('fast_punch', duration, duration);
  const segments = plan.segments.flatMap((segment) => {
    const end = Math.min(duration, segment.endMs);
    return end > segment.startMs ? [{ ...segment, startMs: start + segment.startMs, endMs: start + end, playbackRate }] : [];
  });
  return segments.length ? { ...plan, maxDurationMs: duration, segments } : null;
}

/** Preview the same 320ms punch-zoom window used by video export. */
export function autoCutPunchStrength(plan: AutoCutPlan | null, clipStartMs: number, outputMs: number): number {
  if (!plan || !Number.isFinite(outputMs)) return 0;
  return plan.segments.slice(0, -1).reduce((strongest, segment) => {
    if (segment.transition !== 'punch_zoom' || segment.playbackRate <= 0) return strongest;
    const boundary = (segment.endMs - clipStartMs) / segment.playbackRate;
    return Math.max(strongest, Math.max(0, 1 - Math.abs(outputMs - boundary) / 160));
  }, 0);
}

/** The AutoCut segment that holds a source position, in milliseconds. */
export function autoCutSegmentAt(plan: AutoCutPlan, positionMs: number): AutoCutSegment | null {
  if (!plan.segments.length) return null;
  const clamped = Math.max(0, positionMs);
  return (
    plan.segments.find((segment) => clamped >= segment.startMs && clamped < segment.endMs) ??
    plan.segments[plan.segments.length - 1]
  );
}

/** Human-readable duration for card badges (e.g. "0:15"). */
export function formatAutoCutDuration(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}
