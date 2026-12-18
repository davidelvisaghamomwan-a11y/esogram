import type { EsogramMediaAsset, MediaEditRecipe, MediaClipTransition, MediaVideoSegment } from './types';
/**
 * Platform-neutral video timeline model.
 *
 * This is the deterministic edit plan consumed by the native renderer. It does
 * not pretend that a preview or a recipe is an exported/transcoded video.
 */
export type VideoSegment = {
  id: string;
  sourceStartMs: number;
  sourceEndMs: number;
  speed: number;
};

export type VideoAudioTrack = {
  id: string;
  uri: string;
  startAtMs: number;
  sourceStartMs: number;
  sourceEndMs?: number;
  volume: number;
  loop: boolean;
};

export type VideoTimeline = {
  version: 1;
  sourceUri: string;
  sourceDurationMs: number;
  segments: VideoSegment[];
  audioTracks: VideoAudioTrack[];
  muted: boolean;
  transitions: MediaClipTransition[];
};

/** Keep transition anchors valid after timeline edits; optionally remap replaced clip IDs. */
export function reconcileClipTransitions(
  transitions: MediaClipTransition[] | undefined,
  segments: MediaVideoSegment[],
  replacements: Record<string, string> = {},
): MediaClipTransition[] {
  if (!transitions?.length || segments.length < 2) return [];
  const validIds = new Set(segments.slice(0, -1).map(segment => segment.id));
  return transitions.flatMap(transition => {
    const afterSegmentId = replacements[transition.afterSegmentId] ?? transition.afterSegmentId;
    return validIds.has(afterSegmentId) ? [{ ...transition, afterSegmentId }] : [];
  });
}

export type VideoTimelinePlan = {
  sourceUri: string;
  sourceDurationMs: number;
  segments: VideoSegment[];
  audioTracks: VideoAudioTrack[];
  muted: boolean;
  outputDurationMs: number;
  transitions: Array<{ atMs: number; durationMs: number; style: 'fade-black' }>;
};

const finite = (value: number, label: string) => {
  if (!Number.isFinite(value)) throw new Error(`${label} must be a finite number.`);
  return value;
};

export function createVideoTimeline(sourceUri: string, durationMs: number): VideoTimeline {
  finite(durationMs, 'Video duration');
  if (!sourceUri.trim()) throw new Error('A source video URI is required.');
  if (durationMs <= 0) throw new Error('Video duration must be greater than zero.');
  return {
    version: 1,
    sourceUri,
    sourceDurationMs: durationMs,
    segments: [{ id: 'segment-1', sourceStartMs: 0, sourceEndMs: durationMs, speed: 1 }],
    audioTracks: [],
    muted: false,
    transitions: [],
  };
}

/** Build an editable timeline from the SDK's shared video recipe. */
export function createVideoTimelineFromRecipe(asset: EsogramMediaAsset, recipe: MediaEditRecipe): VideoTimeline {
  if (asset.kind !== 'video' || recipe.kind !== 'video') throw new Error('A video asset and video recipe are required.');
  const duration = finite(asset.durationMs ?? 0, 'Video duration');
  if (duration <= 0) throw new Error('Video duration must be greater than zero.');
  const start = finite(recipe.trimStartMs, 'Trim start');
  const end = finite(recipe.trimEndMs, 'Trim end');
  const speed = finite(recipe.speed, 'Playback speed');
  if (start < 0 || end > duration || end <= start) throw new Error('The selected video trim range is invalid.');
  if (speed < 0.25 || speed > 4) throw new Error('Playback speed must be between 0.25× and 4×.');
  const audioTracks: VideoAudioTrack[] = [];
  if (recipe.musicTrack) {
    const musicDuration = finite(recipe.musicTrack.durationMs, 'Music duration');
    const musicStart = finite(recipe.musicStartMs, 'Music trim start');
    const musicEnd = finite(recipe.musicEndMs, 'Music trim end');
    const musicVolume = finite(recipe.musicVolume, 'Music volume');
    const resolvedMusicEnd = musicEnd > musicStart ? musicEnd : musicDuration;
    if (!recipe.musicTrack.id.trim() || !recipe.musicTrack.uri.trim() || musicDuration <= 0 ||
      musicStart < 0 || resolvedMusicEnd > musicDuration || resolvedMusicEnd <= musicStart) {
      throw new Error('The selected soundtrack has an invalid source or trim range.');
    }
    if (musicVolume < 0 || musicVolume > 1) throw new Error('Music volume must be between 0 and 1.');
    audioTracks.push({
      id: recipe.musicTrack.id,
      uri: recipe.musicTrack.uri,
      startAtMs: 0,
      sourceStartMs: musicStart,
      sourceEndMs: resolvedMusicEnd,
      volume: musicVolume,
      loop: false,
    });
  }
  for (const track of recipe.audioTracks ?? []) {
    const sourceEndMs = track.sourceEndMs ?? track.sourceStartMs + duration;
    if (!track.id.trim() || !track.uri.trim() || !Number.isFinite(track.startAtMs) ||
      !Number.isFinite(track.sourceStartMs) || !Number.isFinite(sourceEndMs) ||
      track.startAtMs < 0 || track.sourceStartMs < 0 || sourceEndMs <= track.sourceStartMs ||
      !Number.isFinite(track.volume) || track.volume < 0 || track.volume > 1) {
      throw new Error('An additional audio track has an invalid source, placement, trim, or volume.');
    }
    audioTracks.push({
      id: track.id,
      uri: track.uri,
      startAtMs: track.startAtMs,
      sourceStartMs: track.sourceStartMs,
      sourceEndMs,
      volume: track.volume,
      loop: track.loop,
    });
  }
  const editedSegments = recipe.videoSegments?.length
    ? recipe.videoSegments
    : [{ id: 'segment-1', startMs: start, endMs: end, speed }];
  return {
    version: 1,
    sourceUri: asset.uri,
    sourceDurationMs: duration,
    segments: editedSegments.map(segment => ({
      id: segment.id,
      sourceStartMs: segment.startMs,
      sourceEndMs: segment.endMs,
      speed: segment.speed,
    })),
    audioTracks,
    muted: recipe.muted,
    transitions: (recipe.clipTransitions ?? []).map(transition => ({ ...transition })),
  };
}

export function addVideoAudioTrack(timeline: VideoTimeline, track: VideoAudioTrack): VideoTimeline {
  if (timeline.audioTracks.some(item => item.id === track.id)) throw new Error(`Audio track "${track.id}" already exists.`);
  return { ...timeline, audioTracks: [...timeline.audioTracks, { ...track }] };
}

export function removeVideoAudioTrack(timeline: VideoTimeline, trackId: string): VideoTimeline {
  return { ...timeline, audioTracks: timeline.audioTracks.filter(track => track.id !== trackId) };
}

export function splitVideoSegment(
  timeline: VideoTimeline,
  segmentId: string,
  splitAtSourceMs: number,
): VideoTimeline {
  finite(splitAtSourceMs, 'Split position');
  const index = timeline.segments.findIndex(segment => segment.id === segmentId);
  if (index < 0) throw new Error(`Video segment "${segmentId}" was not found.`);
  const segment = timeline.segments[index];
  if (splitAtSourceMs <= segment.sourceStartMs || splitAtSourceMs >= segment.sourceEndMs) {
    throw new Error('Split position must be inside the selected segment.');
  }
  const existingIds = new Set(timeline.segments.map(item => item.id));
  const uniqueId = (base: string) => {
    let candidate = base;
    let suffix = 2;
    while (existingIds.has(candidate)) candidate = `${base}-${suffix++}`;
    existingIds.add(candidate);
    return candidate;
  };
  const left: VideoSegment = { ...segment, id: uniqueId(`${segment.id}-a`), sourceEndMs: splitAtSourceMs };
  const right: VideoSegment = { ...segment, id: uniqueId(`${segment.id}-b`), sourceStartMs: splitAtSourceMs };
  const segments = [...timeline.segments];
  segments.splice(index, 1, left, right);
  return { ...timeline, segments };
}

/** Split a selected clip into three contiguous speed stages to create a renderable speed ramp. */
export function applyVideoSpeedRamp(
  segments: Array<{ id: string; startMs: number; endMs: number; speed: number }>,
  segmentId: string,
  direction: 'in' | 'out',
): Array<{ id: string; startMs: number; endMs: number; speed: number }> {
  const index = segments.findIndex(segment => segment.id === segmentId);
  if (index < 0) throw new Error(`Video segment "${segmentId}" was not found.`);
  const selected = segments[index];
  const duration = selected.endMs - selected.startMs;
  if (!Number.isFinite(duration) || duration < 750) {
    throw new Error('Select a clip at least 0.75 seconds long for a speed ramp.');
  }
  const first = selected.startMs + duration / 3;
  const second = selected.startMs + duration * 2 / 3;
  const speeds = direction === 'in' ? [0.5, 1, 2] : [2, 1, 0.5];
  const ramp = [
    { ...selected, id: `${selected.id}-ramp-1`, startMs: selected.startMs, endMs: first, speed: speeds[0] },
    { ...selected, id: `${selected.id}-ramp-2`, startMs: first, endMs: second, speed: speeds[1] },
    { ...selected, id: `${selected.id}-ramp-3`, startMs: second, endMs: selected.endMs, speed: speeds[2] },
  ];
  const ids = new Set(segments.filter(segment => segment.id !== segmentId).map(segment => segment.id));
  if (ramp.some(segment => ids.has(segment.id))) {
    throw new Error('Could not create a speed ramp because a clip ID already exists.');
  }
  return [...segments.slice(0, index), ...ramp, ...segments.slice(index + 1)];
}

export function buildVideoTimelinePlan(timeline: VideoTimeline): VideoTimelinePlan {
  finite(timeline.sourceDurationMs, 'Video duration');
  if (!timeline.sourceUri.trim() || timeline.sourceDurationMs <= 0) {
    throw new Error('The video timeline has no valid source.');
  }
  if (timeline.segments.length === 0) throw new Error('The video timeline has no segments.');
  let outputDurationMs = 0;
  const ids = new Set<string>();
  const segments = timeline.segments.map(segment => {
    if (!segment.id || ids.has(segment.id)) throw new Error('Video segment IDs must be unique.');
    ids.add(segment.id);
    const start = finite(segment.sourceStartMs, 'Segment start');
    const end = finite(segment.sourceEndMs, 'Segment end');
    const speed = finite(segment.speed, 'Playback speed');
    if (start < 0 || end > timeline.sourceDurationMs || end <= start) {
      throw new Error('A video segment has invalid trim boundaries.');
    }
    if (speed < 0.25 || speed > 4) throw new Error('Playback speed must be between 0.25× and 4×.');
    outputDurationMs += (end - start) / speed;
    return { ...segment };
  });
  const audioIds = new Set<string>();
  const audioTracks = timeline.audioTracks.map(track => {
    if (!track.id || !track.uri.trim()) throw new Error('Every audio track needs an ID and a source URI.');
    if (audioIds.has(track.id)) throw new Error('Audio track IDs must be unique.');
    audioIds.add(track.id);
    const startAtMs = finite(track.startAtMs, 'Audio start');
    const sourceStartMs = finite(track.sourceStartMs, 'Audio source start');
    const sourceEndMs = track.sourceEndMs === undefined ? undefined : finite(track.sourceEndMs, 'Audio source end');
    const volume = finite(track.volume, 'Audio volume');
    if (startAtMs < 0 || sourceStartMs < 0 || (sourceEndMs !== undefined && sourceEndMs <= sourceStartMs)) {
      throw new Error('An audio track has invalid trim or placement values.');
    }
    if (volume < 0 || volume > 1) throw new Error('Audio volume must be between 0 and 1.');
    return { ...track };
  });
  const transitions = timeline.transitions.map(transition => {
    const index = segments.findIndex(segment => segment.id === transition.afterSegmentId);
    if (index < 0 || index >= segments.length - 1) throw new Error('A transition must be placed between two existing clips.');
    if (transition.style !== 'fade-black') throw new Error('Unsupported video transition style.');
    const durationMs = finite(transition.durationMs, 'Transition duration');
    const leftDuration = (segments[index].sourceEndMs - segments[index].sourceStartMs) / segments[index].speed;
    const rightDuration = (segments[index + 1].sourceEndMs - segments[index + 1].sourceStartMs) / segments[index + 1].speed;
    if (durationMs < 100 || durationMs > Math.min(2000, leftDuration, rightDuration)) {
      throw new Error('Transition duration must be between 0.1 seconds and the length of either adjacent clip (maximum 2 seconds).');
    }
    const atMs = segments.slice(0, index + 1).reduce((sum, segment) =>
      sum + (segment.sourceEndMs - segment.sourceStartMs) / segment.speed, 0);
    return { atMs, durationMs, style: transition.style };
  });
  return {
    sourceUri: timeline.sourceUri,
    sourceDurationMs: timeline.sourceDurationMs,
    segments,
    audioTracks,
    muted: timeline.muted,
    outputDurationMs: Math.round(outputDurationMs),
    transitions,
  };
}

/** Convert source-media time to the edited output timeline, respecting clip order and speed. */
export function mapSourceTimeToOutputTime(
  segments: Array<{ startMs: number; endMs: number; speed: number }>,
  sourceTimeMs: number,
): number {
  if (!Number.isFinite(sourceTimeMs)) throw new Error('Source playhead time must be finite.');
  let outputCursor = 0;
  for (const segment of segments) {
    const duration = Math.max(0, segment.endMs - segment.startMs) / Math.max(0.25, segment.speed);
    if (sourceTimeMs <= segment.endMs) {
      if (sourceTimeMs >= segment.startMs) return outputCursor + (sourceTimeMs - segment.startMs) / segment.speed;
      return outputCursor;
    }
    outputCursor += duration;
  }
  return outputCursor;
}

/** Convert edited output time back to source-media time for seeking the preview player. */
export function mapOutputTimeToSourceTime(
  segments: Array<{ startMs: number; endMs: number; speed: number }>,
  outputTimeMs: number,
): number {
  if (!Number.isFinite(outputTimeMs)) throw new Error('Output playhead time must be finite.');
  let outputCursor = 0;
  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index];
    const duration = Math.max(0, segment.endMs - segment.startMs) / Math.max(0.25, segment.speed);
    const segmentOutputEnd = outputCursor + duration;
    // At a cut boundary, seek to the next retained clip rather than the
    // previous clip's final frame. The final timeline boundary remains inclusive.
    if (outputTimeMs < segmentOutputEnd || (index === segments.length - 1 && outputTimeMs <= segmentOutputEnd)) {
      const elapsedMs = Math.max(0, Math.min(duration, outputTimeMs - outputCursor));
      return segment.startMs + elapsedMs * segment.speed;
    }
    outputCursor = segmentOutputEnd;
  }
  return segments[segments.length - 1]?.endMs ?? 0;
}

/** Expand looping soundtrack/voiceover clips into deterministic native audio placements. */
export function expandLoopingAudioTracks(
  tracks: VideoAudioTrack[],
  outputDurationMs: number,
): VideoAudioTrack[] {
  if (!Number.isFinite(outputDurationMs) || outputDurationMs <= 0) {
    throw new Error('Output duration must be greater than zero.');
  }
  return tracks.flatMap(track => {
    if (!track.loop) return [{ ...track }];
    const sourceEndMs = track.sourceEndMs;
    if (sourceEndMs === undefined || !Number.isFinite(sourceEndMs) ||
        !Number.isFinite(track.sourceStartMs) || sourceEndMs <= track.sourceStartMs) {
      throw new Error(`Looping audio track "${track.id}" needs a valid, finite source trim range.`);
    }
    const clipDurationMs = sourceEndMs - track.sourceStartMs;
    const placements: VideoAudioTrack[] = [];
    let startAtMs = track.startAtMs;
    let index = 0;
    while (startAtMs < outputDurationMs) {
      placements.push({
        ...track,
        id: index === 0 ? track.id : `${track.id}-loop-${index + 1}`,
        startAtMs,
        loop: false,
      });
      startAtMs += clipDurationMs;
      index += 1;
      if (index > 10000) throw new Error(`Looping audio track "${track.id}" exceeds the safe repeat limit.`);
    }
    return placements;
  });
}
