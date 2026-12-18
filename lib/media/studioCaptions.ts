import { apiRequest } from '@/lib/api';
import type { CaptionWord, EditorClip } from '@/src/types/create';

type Word = Pick<CaptionWord, 'text' | 'start' | 'end'>;

export async function transcribeClips(clips: EditorClip[], speed: number) {
  const captions: CaptionWord[] = [];
  const sources = new Map<string, Word[]>();
  let offset = 0;
  for (const clip of clips) {
    if (clip.type === 'video') {
      let words = sources.get(clip.uri);
      if (!words) {
        const blob = await (await fetch(clip.uri)).blob();
        const type = blob.type.startsWith('video/') ? blob.type : 'video/mp4';
        const result = await apiRequest<{ words: Word[] }>('/api/editor/captions', {
          method: 'POST', headers: { 'Content-Type': type }, body: blob,
        }, 60000, false, true);
        words = result.words;
        sources.set(clip.uri, words);
      }
      for (const word of words) {
        const start = Math.max(word.start, clip.start);
        const end = Math.min(word.end, clip.end);
        if (end > start && word.text) captions.push({
          id: 'speech-' + captions.length, text: word.text, text2: '',
          start: offset + (start - clip.start) / speed,
          end: offset + (end - clip.start) / speed,
        });
      }
    }
    offset += (clip.end - clip.start) / speed;
  }
  return captions;
}
