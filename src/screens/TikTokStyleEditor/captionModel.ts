import { Platform } from 'react-native';
import type { CaptionFont, CaptionItem, CaptionStyleSettings, CaptionWordTiming } from './editorData';

export const CAPTION_LANGUAGES: { code: string; label: string }[] = [
  { code: 'auto', label: 'Auto detect' },
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Spanish' },
  { code: 'fr', label: 'French' },
  { code: 'de', label: 'German' },
  { code: 'pt', label: 'Portuguese' },
  { code: 'it', label: 'Italian' },
  { code: 'nl', label: 'Dutch' },
  { code: 'ar', label: 'Arabic' },
  { code: 'hi', label: 'Hindi' },
  { code: 'id', label: 'Indonesian' },
  { code: 'ja', label: 'Japanese' },
  { code: 'ko', label: 'Korean' },
  { code: 'zh', label: 'Chinese' },
  { code: 'tr', label: 'Turkish' },
  { code: 'ru', label: 'Russian' },
  { code: 'pl', label: 'Polish' },
  { code: 'vi', label: 'Vietnamese' },
  { code: 'th', label: 'Thai' },
  { code: 'uk', label: 'Ukrainian' },
];

export const CAPTION_FONTS: { id: CaptionFont; label: string }[] = [
  { id: 'Classic', label: 'Classic' },
  { id: 'Bold', label: 'Bold' },
  { id: 'Rounded', label: 'Rounded' },
  { id: 'Serif', label: 'Serif' },
  { id: 'Mono', label: 'Mono' },
];

export const CAPTION_COLORS = ['#FFFFFF', '#FCD34D', '#25F4EE', '#FE2C55', '#7CFC9A', '#C4B5FD'];
export const CAPTION_BACKGROUNDS = ['transparent', 'rgba(0,0,0,0.55)', 'rgba(0,0,0,0.85)', 'rgba(255,255,255,0.85)', '#FE2C55', '#25F4EE'];

export function captionLanguageLabel(code: string): string {
  return CAPTION_LANGUAGES.find((item) => item.code === code)?.label ?? (code === 'auto' ? 'Auto detect' : code.toUpperCase());
}

/** Font style shared by the preview and the burned-in export. */
export function captionFontStyle(font: CaptionFont | undefined, frameWidth: number) {
  switch (font ?? 'Bold') {
    case 'Classic':
      return { fontWeight: '700' as const };
    case 'Rounded':
      return { fontWeight: '800' as const, letterSpacing: frameWidth * 0.001 };
    case 'Serif':
      return { fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif', fontWeight: '700' as const };
    case 'Mono':
      return { fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', fontWeight: '700' as const };
    case 'Bold':
    default:
      return { fontWeight: '900' as const };
  }
}

export function captionDefaultY(position: CaptionItem['position']): number {
  return position === 'top' ? 0.2 : position === 'middle' ? 0.5 : 0.8;
}

function splitTokens(text: string): string[] {
  return text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
}

/** Word timings for a line, in timeline seconds. Falls back to even timing for older lines. */
export function captionWords(item: CaptionItem): CaptionWordTiming[] {
  const tokens = splitTokens(item.text);
  if (!tokens.length) return [];
  const stored = Array.isArray(item.words) ? item.words.filter((word) => word.text && Number.isFinite(word.start) && Number.isFinite(word.end)) : [];
  if (stored.length === tokens.length) {
    return tokens.map((text, index) => ({
      text,
      start: Math.min(stored[index].start, stored[index].end),
      end: Math.max(stored[index].start, stored[index].end),
    }));
  }
  const span = Math.max(0.1, item.end - item.start) / tokens.length;
  return tokens.map((text, index) => ({
    text,
    start: item.start + span * index,
    end: item.start + span * (index + 1),
  }));
}

/** Give a freshly generated line the shared caption style. */
export function applyCaptionStyle(item: CaptionItem, style: CaptionStyleSettings, resetPlacement = false): CaptionItem {
  return {
    ...item,
    color: style.color,
    background: style.background,
    size: style.size,
    position: style.position,
    font: style.font,
    highlight: style.highlight,
    highlightColor: style.highlightColor,
    ...(resetPlacement ? { x: undefined, y: undefined } : {}),
  };
}

/** Re-time the words after the text changed. Timing stays the same when the word count matches. */
export function retimeCaptionText(item: CaptionItem, text: string): CaptionItem {
  const nextTokens = splitTokens(text);
  const previous = captionWords(item);
  let words: CaptionWordTiming[];
  if (nextTokens.length === previous.length) {
    words = nextTokens.map((token, index) => ({ text: token, start: previous[index].start, end: previous[index].end }));
  } else {
    const span = Math.max(0.1, item.end - item.start) / Math.max(1, nextTokens.length);
    words = nextTokens.map((token, index) => ({
      text: token,
      start: item.start + span * index,
      end: item.start + span * (index + 1),
    }));
  }
  return { ...item, text: nextTokens.join(' '), words };
}

const FILLER_WORDS = new Set(['um', 'umm', 'uh', 'uhh', 'erm', 'eh', 'hmm', 'hm', 'like']);

function cleanToken(token: string): string {
  return token.toLowerCase().replace(/[^a-z0-9']/g, '');
}

/** Remove filler words from every line. Audio stays unchanged; the caller reports that. */
export function removeFillerWords(captions: CaptionItem[]): { captions: CaptionItem[]; removed: number } {
  let removed = 0;
  const next: CaptionItem[] = [];
  for (const item of captions) {
    const words = captionWords(item);
    const kept: CaptionWordTiming[] = [];
    for (let index = 0; index < words.length; index += 1) {
      const token = cleanToken(words[index].text);
      const nextToken = index + 1 < words.length ? cleanToken(words[index + 1].text) : '';
      if (token === 'you' && nextToken === 'know') {
        removed += 2;
        index += 1;
        continue;
      }
      if (FILLER_WORDS.has(token)) {
        removed += 1;
        continue;
      }
      kept.push(words[index]);
    }
    const text = kept.map((word) => word.text).join(' ').trim();
    if (!text) continue;
    next.push({ ...item, text, words: kept });
  }
  return { captions: next, removed };
}

/**
 * Time windows for a caption during export. With word highlight on, one
 * window per spoken word draws the highlighted word. Windows cover the whole
 * line with no gaps.
 */
/** Karaoke windows for one caption line: the active word holds through the gaps, using midpoints between words. */
export function captionExportWindows(item: CaptionItem, highlight: boolean): { start: number; end: number; playhead: number }[] {
  if (!highlight) return [{ start: item.start, end: item.end, playhead: -1 }];
  const words = captionWords(item);
  if (words.length <= 1) return [{ start: item.start, end: item.end, playhead: (item.start + item.end) / 2 }];
  const start = Math.max(item.start, 0);
  const end = Math.max(item.end, start + 0.05);
  const clipped = words.map((word) => ({
    start: Math.max(start, Math.min(end, word.start)),
    end: Math.max(start, Math.min(end, word.end)),
  }));
  const windows: { start: number; end: number; playhead: number }[] = [];
  for (let index = 0; index < clipped.length; index += 1) {
    const word = clipped[index];
    const previous = clipped[index - 1];
    const next = clipped[index + 1];
    const from = index === 0 ? start : Math.max(start, previous ? (previous.end + word.start) / 2 : start);
    const to = index === clipped.length - 1 ? end : Math.min(end, next ? (word.end + next.start) / 2 : end);
    if (to - from < 0.02) continue;
    windows.push({ start: from, end: to, playhead: (word.start + word.end) / 2 });
  }
  return windows.length ? windows : [{ start, end, playhead: (start + end) / 2 }];
}

/** The highlighted word index in the preview, matching the export windows. */
export function activeCaptionWord(item: CaptionItem, playhead: number): number {
  const windows = captionExportWindows(item, true);
  const index = windows.findIndex((window) => playhead >= window.start && playhead < window.end);
  if (index < 0) return -1;
  const words = captionWords(item);
  const target = windows[index].playhead;
  return words.findIndex((word) => target >= word.start && target <= word.end);
}
