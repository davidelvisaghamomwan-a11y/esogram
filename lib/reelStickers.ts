/**
 * Reel sticker types, colors and labels (same sticker set as Story).
 * A placed sticker is an OBJECT:
 *   { id, type, data, x, y, size, rotation, start, end }
 * x/y are 0..1 of the video box, size is 0.5..2, rotation is degrees.
 */
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';

export type ReelStickerType =
  | 'location'
  | 'mention'
  | 'hashtag'
  | 'poll'
  | 'quiz'
  | 'question'
  | 'music'
  | 'gif'
  | 'countdown'
  | 'link'
  | 'time'
  | 'weather'
  | 'smiley';

export type ReelStickerData = {
  place?: string;
  username?: string;
  tag?: string;
  question?: string;
  option1?: string;
  option2?: string;
  options?: string[];
  prompt?: string;
  title?: string;
  artist?: string;
  songId?: string;
  giphyId?: string;
  giphyUrl?: string;
  eventName?: string;
  date?: string;
  url?: string;
  time?: string;
  city?: string;
};

export type ReelStickerItem = {
  id: string;
  type: ReelStickerType;
  data: ReelStickerData;
  x: number;
  y: number;
  size: number;
  rotation: number;
  start: number;
  end: number;
};

export type ReelStickerKindMeta = {
  key: ReelStickerType;
  label: string;
  color: string;
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  /** Ionicons fallback for the smiley example sticker. */
  ionicon?: keyof typeof Ionicons.glyphMap;
};

/** Exact colors from the Stickers design. */
export const REEL_STICKER_KINDS: ReelStickerKindMeta[] = [
  { key: 'location', label: 'Location', color: '#2196F3', icon: 'map-marker' },
  { key: 'mention', label: 'Mention', color: '#9333EA', icon: 'at' },
  { key: 'hashtag', label: 'Hashtag', color: '#EC4899', icon: 'pound' },
  { key: 'poll', label: 'Poll', color: '#22C55E', icon: 'poll' },
  { key: 'quiz', label: 'Quiz', color: '#FACC15', icon: 'help-circle' },
  { key: 'question', label: 'Question', color: '#F97316', icon: 'comment-question' },
  { key: 'music', label: 'Music', color: '#EF4444', icon: 'music-note' },
  { key: 'gif', label: 'GIF', color: '#000000', icon: 'file-gif-box' },
  { key: 'countdown', label: 'Countdown', color: '#14B8A6', icon: 'timer-outline' },
  { key: 'link', label: 'Link', color: '#1E3A8A', icon: 'link' },
  { key: 'time', label: 'Time', color: '#0F172A', icon: 'clock-outline' },
  { key: 'weather', label: 'Weather', color: '#38BDF8', icon: 'weather-partly-cloudy' },
];

export const SMILEY_COLOR = '#FACC15';

export function stickerMeta(type: ReelStickerType): ReelStickerKindMeta {
  return (
    REEL_STICKER_KINDS.find((item) => item.key === type) ?? {
      key: type,
      label: 'Sticker',
      color: '#2196F3',
      icon: 'sticker',
    }
  );
}

/** Short text drawn on the sticker card and on the burned video. */
export function stickerSummary(item: ReelStickerItem): string {
  const d = item.data;
  switch (item.type) {
    case 'location':
      return d.place ?? 'Location';
    case 'mention':
      return d.username ?? '@username';
    case 'hashtag':
      return d.tag ?? '#tag';
    case 'poll':
      return d.question ?? 'Poll';
    case 'quiz':
      return d.question ?? 'Quiz';
    case 'question':
      return d.prompt ?? 'Ask me anything';
    case 'music':
      return d.title ? `♫ ${d.title}` : 'Music';
    case 'gif':
      return 'GIF';
    case 'countdown':
      return d.eventName ?? 'Countdown';
    case 'link':
      return d.url ?? 'Link';
    case 'time':
      return d.time ?? 'Time';
    case 'weather':
      return `${d.city ?? 'Weather'}`;
    case 'smiley':
      return 'Smiley';
    default:
      return 'Sticker';
  }
}

/** Route for each sticker edit page. Time and smiley are handled inline. */
export function stickerEditRoute(type: ReelStickerType): string | null {
  switch (type) {
    case 'location':
    case 'mention':
    case 'hashtag':
    case 'poll':
    case 'quiz':
    case 'question':
    case 'gif':
    case 'countdown':
    case 'link':
    case 'weather':
      return `/reel/sticker/${type}`;
    case 'music':
      return '/reel/audio';
    default:
      return null;
  }
}

export function currentTimeLabel(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}
