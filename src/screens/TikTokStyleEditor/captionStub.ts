import type { CaptionItem } from './editorData';

/**
 * Local transcription stub for Auto-CC.
 *
 * A real speech-to-text service is not connected yet. This stub returns timed,
 * editable cue lines so the captions UI (progress pill, canvas subtitles,
 * inline text and timing edits) works end to end. Replace it with a Worker
 * transcription call when one exists.
 */
export async function transcribeCaptions(durationSeconds: number): Promise<CaptionItem[]> {
  const total = Math.max(1, durationSeconds);
  const lines = ['Tap to edit', 'Tap to edit', 'Tap to edit'];
  const count = total >= 10 ? lines.length : total >= 4 ? 2 : 1;
  const per = total / count;
  return lines.slice(0, count).map((text, index) => ({
    id: `caption-auto-${Date.now()}-${index}`,
    text,
    start: Math.round(index * per * 10) / 10,
    end: Math.round(Math.min(total, (index + 1) * per) * 10) / 10,
    color: '#FFFFFF',
    background: 'rgba(0,0,0,0.55)',
    size: 'M' as const,
    position: 'bottom' as const,
  }));
}
