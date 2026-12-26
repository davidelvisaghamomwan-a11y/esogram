/**
 * Music timing shared by the editor, photo posts, videos, photo stories and
 * the players.
 *
 * A photo with music plays for 15 seconds at most. A video with music plays a
 * segment as long as the video. The selected segment starts at `startTime`.
 * When the song is shorter than the segment, the whole song plays from 0.
 */
export const PHOTO_MUSIC_MAX_SECONDS = 15;

export type PhotoMusicSelection = {
  /** Start of the selected clip in the song, in seconds. */
  startTime: number;
  /** Length of the selected clip in seconds, 15 s at most. */
  duration: number;
};

const roundMs = (value: number) => Math.round(value * 1000) / 1000;

/**
 * Clamp a start time and duration to a music segment.
 *
 * `trackDuration` is the full song length in seconds, when known.
 * `segmentSeconds` is the wanted clip length: 15 s for a photo, the video
 * length for a video. A song that is no longer than the segment always plays
 * in full from 0. A longer song plays the segment and the start can move from
 * 0 to `trackDuration - segmentSeconds`.
 */
export function musicSegmentSelection(
  trackDuration: number | null | undefined,
  startTime: number | null | undefined,
  segmentSeconds: number
): PhotoMusicSelection {
  const total = Number(trackDuration);
  const wanted = Number(startTime);
  const start = Number.isFinite(wanted) ? Math.max(0, wanted) : 0;
  const wantedSegment = Number(segmentSeconds);
  const segment = Number.isFinite(wantedSegment) && wantedSegment > 0 ? wantedSegment : PHOTO_MUSIC_MAX_SECONDS;
  if (Number.isFinite(total) && total > 0) {
    if (total <= segment) {
      return { startTime: 0, duration: roundMs(Math.max(1, total)) };
    }
    const maxStart = Math.max(0, total - segment);
    return {
      startTime: roundMs(Math.min(start, maxStart)),
      duration: roundMs(segment),
    };
  }
  return { startTime: roundMs(start), duration: roundMs(segment) };
}

/** Largest start time the trim control offers for the song, in seconds. */
export function musicSegmentMaxStart(
  trackDuration: number | null | undefined,
  segmentSeconds: number
): number {
  const total = Number(trackDuration);
  const wantedSegment = Number(segmentSeconds);
  const segment = Number.isFinite(wantedSegment) && wantedSegment > 0 ? wantedSegment : PHOTO_MUSIC_MAX_SECONDS;
  if (!Number.isFinite(total) || total <= segment) return 0;
  return Math.floor((total - segment) * 10) / 10;
}

/** Clamp a start time and duration to the 15 s photo music window. */
export function photoMusicSelection(
  trackDuration?: number | null,
  startTime?: number | null
): PhotoMusicSelection {
  return musicSegmentSelection(trackDuration, startTime, PHOTO_MUSIC_MAX_SECONDS);
}

/** Largest start time the photo trim control offers for the song, in seconds. */
export function photoMusicMaxStart(trackDuration?: number | null): number {
  return musicSegmentMaxStart(trackDuration, PHOTO_MUSIC_MAX_SECONDS);
}

/** Selected photo music clip length in milliseconds. */
export function photoMusicDurationMs(
  trackDuration?: number | null,
  startTime?: number | null
): number {
  return Math.round(photoMusicSelection(trackDuration, startTime).duration * 1000);
}

/** Story display time in seconds for a photo with music. */
export function photoMusicStorySeconds(
  trackDuration?: number | null,
  startTime?: number | null
): number {
  return photoMusicSelection(trackDuration, startTime).duration;
}

/** The selected music clip as a start time and a length in milliseconds. */
export function photoMusicWindowMs(
  trackDuration?: number | null,
  startTime?: number | null
): { startMs: number; durationMs: number } {
  const selection = photoMusicSelection(trackDuration, startTime);
  return {
    startMs: Math.round(selection.startTime * 1000),
    durationMs: Math.round(selection.duration * 1000),
  };
}

/** Validate persisted timings before they can drive carousel playback. */
export function readPhotoBeatSchedule(value: unknown, photoCount: number, duration: number): readonly number[] | undefined {
  if (!Array.isArray(value) || photoCount < 2 || photoCount > 10 || value.length !== photoCount - 1 ||
      !Number.isFinite(duration) || duration > PHOTO_MUSIC_MAX_SECONDS) return;
  if (value.some((beat, index) => !Number.isFinite(beat) || beat - (index ? value[index - 1] : 0) < 500) ||
      duration * 1000 - value[value.length - 1] < 499.5) return;
  return value;
}

export function photoPageAtBeat(schedule: readonly number[], positionMs: number): number {
  const next = schedule.findIndex((beat) => beat > positionMs);
  return next < 0 ? schedule.length : next;
}

/** Drafts store photo identities instead of temporary file paths. */
export type PhotoBeatDraft = {
  audioId: string;
  clipIds: string[];
  boundaries: number[];
  startMs: number;
  durationMs: number;
};

export function restorePhotoBeatDraft(value: PhotoBeatDraft | null | undefined,
  clips: readonly { id: string; uri: string; type: string }[], audioId?: string):
  { audioId: string; ids: string[]; uris: string[]; boundaries: number[]; startMs: number; durationMs: number; token: number } | null {
  if (!value || !audioId || value.audioId !== audioId || !Array.isArray(value.clipIds) ||
      value.clipIds.length !== clips.length || new Set(value.clipIds).size !== clips.length ||
      !Number.isFinite(value.startMs) || value.startMs < 0 || !Number.isFinite(value.durationMs) ||
      clips.some((clip, index) => clip.type !== 'photo' || !clip.uri || clip.id !== value.clipIds[index]) ||
      !readPhotoBeatSchedule(value.boundaries, clips.length, value.durationMs / 1000)) return null;
  return { audioId, ids: [...value.clipIds], uris: clips.map((clip) => clip.uri),
    boundaries: [...value.boundaries], startMs: value.startMs, durationMs: value.durationMs, token: 0 };
}
