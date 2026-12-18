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
};

export type VideoTimelinePlan = {
  sourceUri: string;
  sourceDurationMs: number;
  segments: VideoSegment[];
  audioTracks: VideoAudioTrack[];
  muted: boolean;
  outputDurationMs: number;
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
  };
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
  const left: VideoSegment = { ...segment, id: `${segment.id}-a`, sourceEndMs: splitAtSourceMs };
  const right: VideoSegment = { ...segment, id: `${segment.id}-b`, sourceStartMs: splitAtSourceMs };
  const segments = [...timeline.segments];
  segments.splice(index, 1, left, right);
  return { ...timeline, segments };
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
  const audioTracks = timeline.audioTracks.map(track => {
    if (!track.id || !track.uri.trim()) throw new Error('Every audio track needs an ID and a source URI.');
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
  return {
    sourceUri: timeline.sourceUri,
    sourceDurationMs: timeline.sourceDurationMs,
    segments,
    audioTracks,
    muted: timeline.muted,
    outputDurationMs: Math.round(outputDurationMs),
  };
}
