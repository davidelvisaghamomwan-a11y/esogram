import { useLayoutEffect, useRef, useState } from 'react';
import type { EditorClip, FilterName, StickerOverlay, TextOverlay, VideoOverlay } from '@/src/types/create';
import type { VideoAdjustments } from '@/lib/media/videoAdjustments';
import type { PhotoRetouch } from '@/lib/media/photoRetouch';
import type { TimelineSoundCue } from '@/lib/media/timelineSoundEffects';
import type { TransitionId } from '@/lib/effects/transitions';
import type { AutoCutPlan } from '@/lib/media/autoCut';
import type { CaptionItem, CaptionStyleSettings, DrawStroke, MusicChoice } from './editorData';

export type EditSnapshot = {
  clips: EditorClip[];
  videoOverlays: VideoOverlay[];
  rotationDeg: 0 | 90 | 180 | 270;
  videoSize: import('@/lib/media/editorTimeline').VideoSize;
  videoTransform: { scale: number; x: number; y: number; rotation?: number; flipX?: boolean; angle?: number; aspect?: number };
  hasVideoSizePreference: boolean;
  duckingEnabled: boolean;
  musicFadeIn: number;
  musicFadeOut: number;
  texts: TextOverlay[];
  stickers: StickerOverlay[];
  speed: number;
  music: MusicChoice | null;
  musicMuted: boolean;
  musicLevel: number | null;
  videoVolume: number;
  filters: Record<string, { name: FilterName; intensity: number; online?: { id: string; name: string; lutText: string; licence: string; attribution: string } }>;
  retouches: Record<string, PhotoRetouch>;
  photoAdjustments: Record<string, VideoAdjustments>;
  effectId: string;
  effectStrength: number;
  magicLook: import('./magicStyles').MagicLook;
  template: string | null;
  adjustments: VideoAdjustments;
  autoCutPlan: AutoCutPlan | null;
  captions: CaptionItem[];
  captionStyle: CaptionStyleSettings;
  captionLanguage: string;
  soundCues: TimelineSoundCue[];
  voiceUri: string | null;
  voiceDurationSec: number;
  voiceStart: number;
  voiceSourceStart: number;
  voiceVolume: number;
  keepOriginalSound: boolean;
  strokes: DrawStroke[];
  transition: TransitionId;
};

export const EDIT_HISTORY_STEPS = 50;

type History<T> = { entries: T[]; index: number };

export function recordEdit<T extends object>(history: History<T>, snapshot: T): History<T> {
  const prior = history.entries[history.index];
  if (prior && Object.keys(snapshot).every((name) => {
    const key = name as keyof T;
    return prior[key] === snapshot[key] || JSON.stringify(prior[key]) === JSON.stringify(snapshot[key]);
  })) return history;
  // Keep the current snapshot plus 50 earlier edits.
  const entries = [...history.entries.slice(0, history.index + 1), snapshot].slice(-(EDIT_HISTORY_STEPS + 1));
  return { entries, index: entries.length - 1 };
}

export function stepEdit<T>(history: History<T>, direction: -1 | 1): History<T> {
  const index = history.index + direction;
  return index < 0 || index >= history.entries.length ? history : { ...history, index };
}

/** Capture completed edits, never transport state or transient previews. */
export function useEditHistory(snapshot: EditSnapshot, apply: (snapshot: EditSnapshot) => void, enabled: boolean, editing: boolean) {
  const history = useRef<History<EditSnapshot>>({ entries: [], index: -1 });
  const [version, setVersion] = useState(0);
  void version;
  useLayoutEffect(() => {
    if (!enabled || editing || !snapshot.clips.length) return;
    const next = recordEdit(history.current, snapshot);
    if (next === history.current) return;
    history.current = next;
    setVersion((value) => value + 1);
  }, [enabled, editing, snapshot]);

  const move = (direction: -1 | 1) => {
    const next = stepEdit(history.current, direction);
    if (!enabled || editing || next === history.current) return;
    history.current = next;
    apply(next.entries[next.index]);
    setVersion((value) => value + 1);
  };
  return {
    capture: () => {
      if (!snapshot.clips.length) return;
      const next = recordEdit(history.current, snapshot);
      if (next !== history.current) { history.current = next; setVersion((value) => value + 1); }
    },
    undo: () => move(-1), redo: () => move(1),
    canUndo: !editing && history.current.index > 0,
    canRedo: !editing && history.current.index < history.current.entries.length - 1,
  };
}
