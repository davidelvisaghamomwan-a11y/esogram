/**
 * Native Reel video export without ffmpeg-kit.
 *
 * Keeps only the selected source segments (deleted gaps are removed) and
 * draws each text/sticker PNG only during its time window.
 */
import AudioMixer from '@esogram/audio-mixer';
import { Platform } from 'react-native';
import { persistEditorExport } from './persistEditorExport';

export type ReelExportSegment = { start: number; end: number };
export type ReelExportOverlay = { uri: string; start: number; end: number };

export type ReelDraftExportState = {
  clips?: { start: number; end: number }[] | null;
  trim?: { start: number; end: number } | null;
  duration?: number;
};

function clampRange(
  start: number,
  end: number,
  duration: number,
): ReelExportSegment | null {
  const safeStart = Math.max(0, Math.min(duration, start));
  const safeEnd = Math.max(0, Math.min(duration, end));
  if (!Number.isFinite(safeStart) || !Number.isFinite(safeEnd)) return null;
  if (safeEnd - safeStart <= 0.05) return null;
  return { start: safeStart, end: safeEnd };
}

/** Kept source ranges, in timeline order. Internal deleted gaps stay removed. */
export function getReelExportSegments(draft: ReelDraftExportState): ReelExportSegment[] {
  const duration = Math.max(0.1, draft.duration || 15);
  const trim = draft.trim ? clampRange(draft.trim.start, draft.trim.end, duration) : null;
  const clips = (draft.clips ?? [])
    .map((clip) => clampRange(clip.start, clip.end, duration))
    .filter((clip): clip is ReelExportSegment => clip != null);

  if (clips.length > 1) {
    const trimmed = clips
      .map((clip) => {
        if (!trim) return clip;
        return clampRange(
          Math.max(clip.start, trim.start),
          Math.min(clip.end, trim.end),
          duration,
        );
      })
      .filter((clip): clip is ReelExportSegment => clip != null);
    return trimmed.length ? trimmed : clips;
  }

  const base = clips[0] ?? trim ?? { start: 0, end: duration };
  if (trim) {
    const merged = clampRange(
      Math.max(base.start, trim.start),
      Math.min(base.end, trim.end),
      duration,
    );
    if (merged) return [merged];
  }
  return [base];
}

export function needsReelExport(
  segments: ReelExportSegment[],
  overlayCount: number,
  duration: number,
): boolean {
  if (overlayCount > 0) return true;
  if (segments.length !== 1) return true;
  const only = segments[0];
  return only.start > 0.03 || only.end < Math.max(0.1, duration) - 0.03;
}

/** Move a source-timeline overlay window onto the joined output timeline. */
export function mapReelOverlayWindows(
  startSec: number,
  endSec: number,
  segments: ReelExportSegment[],
): { start: number; end: number }[] {
  const windows: { start: number; end: number }[] = [];
  let outputOffset = 0;
  for (const segment of segments) {
    const span = Math.max(0, segment.end - segment.start);
    const from = Math.max(startSec, segment.start);
    const to = Math.min(endSec, segment.end);
    if (to > from) {
      windows.push({
        start: outputOffset + (from - segment.start),
        end: outputOffset + (to - segment.start),
      });
    }
    outputOffset += span;
  }
  return windows;
}

export async function exportReelVideo(
  inputUri: string,
  segments: ReelExportSegment[],
  overlays: ReelExportOverlay[] = [],
): Promise<{ uri: string; durationSec: number }> {
  if (Platform.OS === 'web') {
    throw new Error('Video export needs the phone app.');
  }
  if (!inputUri) throw new Error('Pick a video first.');
  const validSegments = segments.filter((segment) => segment.end - segment.start > 0.05);
  if (!validSegments.length) throw new Error('Nothing to export. Keep at least one clip.');

  const nativeOverlays = overlays.flatMap((overlay) => {
    if (!overlay.uri) return [];
    const start = Math.max(0, overlay.start);
    const end = overlay.end > start ? overlay.end : start + 0.001;
    return mapReelOverlayWindows(start, end, validSegments).map((window) => ({
      imageUri: overlay.uri,
      startMs: Math.round(window.start * 1000),
      endMs: Math.max(Math.round(window.start * 1000) + 30, Math.round(window.end * 1000)),
      opacity: 1,
    }));
  });

  const result = await AudioMixer.exportVideo(inputUri, {
    segments: validSegments.map((segment) => ({
      startMs: Math.max(0, Math.round(segment.start * 1000)),
      endMs: Math.max(30, Math.round(segment.end * 1000)),
    })),
    overlays: nativeOverlays,
  });
  const uri = await persistEditorExport(
    result.uri,
    `esogram-reel-export-${Date.now()}.mp4`,
  );
  const fallbackDuration = validSegments.reduce(
    (sum, segment) => sum + Math.max(0, segment.end - segment.start),
    0,
  );
  return {
    uri,
    durationSec: Math.max(0.1, result.durationMs > 0 ? result.durationMs / 1000 : fallbackDuration),
  };
}
