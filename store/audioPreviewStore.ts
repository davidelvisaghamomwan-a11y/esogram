/**
 * One music preview that keeps playing while the user moves between screens.
 *
 * The Add music screen starts a track here; the mini player at the root of
 * the app draws the controls and keeps the sound going after the screen is
 * closed or minimized.
 */
import { create } from 'zustand';

export type AudioPreviewTrack = {
  id: string;
  title: string;
  artist: string;
  url: string;
  /** Optional seek position within the source track, in seconds. */
  startAt?: number;
};

type AudioPreviewState = {
  track: AudioPreviewTrack | null;
  /** True while the user wants the preview to run. */
  wanted: boolean;
  minimized: boolean;
  play: (track: AudioPreviewTrack) => void;
  toggle: () => void;
  stop: () => void;
  setMinimized: (value: boolean) => void;
};

export const useAudioPreviewStore = create<AudioPreviewState>((set, get) => ({
  track: null,
  wanted: false,
  minimized: false,

  play: (track) => {
    const current = get().track;
    if (current?.id === track.id && (current.startAt ?? 0) === (track.startAt ?? 0)) {
      set({ wanted: true, minimized: false });
      return;
    }
    set({ track, wanted: true, minimized: false });
  },

  toggle: () => set((state) => ({ wanted: !state.wanted })),

  // A second tap on the same row pauses; a new row replaces the track.
  stop: () => set({ track: null, wanted: false, minimized: false }),

  setMinimized: (value) => set({ minimized: value }),
}));
