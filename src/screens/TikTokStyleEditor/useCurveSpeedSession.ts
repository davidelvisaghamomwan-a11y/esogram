import { useRef } from 'react';
import { clipOutputDuration, sourceAtTimeline, timelineAtSource, timelineStartOf, useEditorStore, type ClipSpeedEditSnapshot } from '@/src/store/editorStore';
import type { EditorClip } from '@/src/types/create';
import type { CurveSpeedSession } from './CurveSpeedSheet';

/** The sheet edits a clip transactionally; cancel restores the pre-sheet speed. */
export function useCurveSpeedSession(enabled: boolean, clips: EditorClip[], currentClip: number, speed: number, playhead: number,
  seek: (seconds: number) => void, onRestoreError: () => void): CurveSpeedSession | undefined {
  const snapshot = useRef<ClipSpeedEditSnapshot | null>(null);
  const clip = clips[currentClip];
  if (!enabled || !clip || clip.type !== 'video') return undefined;
  const local = Math.max(0, Math.min(clipOutputDuration(clip, speed), playhead - timelineStartOf(clips, currentClip, speed)));
  return {
    clipId: clip.id,
    points: clip.speedCurve ?? null,
    sourcePosition: sourceAtTimeline([clip], local, speed).source,
    onChange: (points) => {
      const state = useEditorStore.getState();
      const selected = state.clips[state.currentClip];
      if (!selected || selected.id !== clip.id || selected.uri !== clip.uri || selected.sourceDuration !== clip.sourceDuration ||
          (snapshot.current && (snapshot.current.id !== selected.id || snapshot.current.uri !== selected.uri ||
            snapshot.current.sourceDuration !== selected.sourceDuration))) return false;
      const firstChange = !snapshot.current;
      if (firstChange) snapshot.current = { id: selected.id, uri: selected.uri, sourceDuration: selected.sourceDuration,
        editSpeed: selected.editSpeed, speedCurve: selected.speedCurve?.map((point) => ({ ...point })) };
      const changed = state.setActiveClipCurve(selected.id, points);
      if (!changed && firstChange) snapshot.current = null;
      return changed;
    },
    onSeek: (source) => {
      const state = useEditorStore.getState();
      if (state.clips[state.currentClip]?.id === clip.id) seek(timelineAtSource(state.clips, state.currentClip, source, state.speed));
    },
    onFinish: (apply) => {
      const original = snapshot.current;
      if (!original || original.id !== clip.id) return;
      snapshot.current = null;
      if (!apply && !useEditorStore.getState().restoreClipSpeedEdit(original)) onRestoreError();
    },
  };
}
