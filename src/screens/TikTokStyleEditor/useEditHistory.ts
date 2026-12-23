import { useEffect, useRef, useState } from 'react';
import type { EditorClip, FilterName, StickerOverlay, TextOverlay } from '@/src/types/create';
import type { VideoAdjustments } from '@/lib/media/videoAdjustments';
import type { TimelineSoundCue } from '@/lib/media/timelineSoundEffects';
import type { AutoCutPlan } from '@/lib/media/autoCut';
import type { CaptionItem, DrawStroke, MusicChoice } from './editorData';

export type EditSnapshot = {
  clips: EditorClip[];
  texts: TextOverlay[];
  stickers: StickerOverlay[];
  speed: number;
  music: MusicChoice | null;
  musicMuted: boolean;
  musicLevel: number | null;
  videoVolume: number;
  filters: Record<string, { name: FilterName; intensity: number }>;
  effectId: string;
  adjustments: VideoAdjustments;
  autoCutPlan: AutoCutPlan | null;
  captions: CaptionItem[];
  soundCues: TimelineSoundCue[];
  voiceUri: string | null;
  voiceDurationSec: number;
  voiceVolume: number;
  keepOriginalSound: boolean;
  strokes: DrawStroke[];
  transition: 'none' | 'fade' | 'flash' | 'zoom';
};

/** Keep bounded snapshots of non-destructive edits; playback position is not an edit. */
export function useEditHistory(snapshot: EditSnapshot, apply: (snapshot: EditSnapshot) => void, enabled = true) {
  const history = useRef<EditSnapshot[]>([]);
  const index = useRef(-1);
  const applying = useRef(false);
  const latestApply = useRef(apply);
  latestApply.current = apply;
  const [version, setVersion] = useState(0);
  const { clips, texts, stickers, speed, music, musicMuted, musicLevel, videoVolume, filters, effectId, adjustments, autoCutPlan, captions, soundCues, voiceUri, voiceDurationSec, voiceVolume, keepOriginalSound, strokes, transition } = snapshot;

  useEffect(() => {
    if (!enabled || !clips.length) return;
    if (applying.current) { applying.current = false; return; }
    const next = { clips, texts, stickers, speed, music, musicMuted, musicLevel, videoVolume, filters, effectId, adjustments, autoCutPlan, captions, soundCues, voiceUri, voiceDurationSec, voiceVolume, keepOriginalSound, strokes, transition };
    const previous = history.current[index.current];
    if (previous && Object.keys(next).every((key) => previous[key as keyof EditSnapshot] === next[key as keyof EditSnapshot])) return;
    history.current = [...history.current.slice(0, index.current + 1), next].slice(-40);
    index.current = history.current.length - 1;
    setVersion((value) => value + 1);
  }, [clips, texts, stickers, speed, music, musicMuted, musicLevel, videoVolume, filters, effectId, adjustments, autoCutPlan, captions, soundCues, voiceUri, voiceDurationSec, voiceVolume, keepOriginalSound, strokes, transition, enabled]);

  const move = (direction: -1 | 1) => {
    const next = index.current + direction;
    if (next < 0 || next >= history.current.length) return;
    applying.current = true;
    index.current = next;
    latestApply.current(history.current[next]);
    setVersion((value) => value + 1);
  };
  // version makes the availability update after the effect records an edit.
  void version;
  return { undo: () => move(-1), redo: () => move(1), canUndo: index.current > 0, canRedo: index.current < history.current.length - 1 };
}
