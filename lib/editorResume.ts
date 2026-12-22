/**
 * Resume maths for the shared editor. The editor releases its video player
 * while the app is in the background so Android can reclaim the codecs and
 * bitmaps; when the player mounts again these helpers put it back on the same
 * frame instead of restarting from zero.
 */
export type ClipResumeInput = {
  /** Trim start in source seconds. */
  clipStart: number;
  /** Trim end in source seconds. */
  clipEnd: number;
  /** Position of this clip on the global timeline in timeline seconds. */
  timelineStart: number;
  /** Global playhead in timeline seconds. */
  playhead: number;
  /** Speed applied to this clip (timelineSpeed * clipSpeed). */
  clipSpeed: number;
};

/** Convert the global playhead into a clamped position inside the clip source. */
export function clipResumePosition(input: ClipResumeInput): number {
  const speed = input.clipSpeed > 0 ? input.clipSpeed : 1;
  const offset = Math.max(0, input.playhead - input.timelineStart) * speed;
  const start = Math.max(0, input.clipStart);
  const end = Math.max(start, input.clipEnd);
  return Math.min(end, Math.max(start, start + offset));
}

/** Only a full background release frees native media without a reload flash. */
export function shouldReleaseEditorMedia(appState: string | null | undefined): boolean {
  return appState === 'background' || appState === 'inactive';
}
