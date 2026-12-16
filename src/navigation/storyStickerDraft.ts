/**
 * Shared draft between the Story Stickers page and the Story Editor.
 *
 * A placed sticker = { id, type, emoji, label, x, y, scale }.
 * The Stickers page adds items on Done; the Editor reads and clears the list
 * when it gets focus, so the stickers appear on top of the story preview.
 */
export type StoryStickerType =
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
  | 'weather';

export type StoryStickerDraftItem = {
  id: string;
  type: StoryStickerType;
  emoji: string;
  label: string;
  x: number;
  y: number;
  scale: number;
  lat?: number;
  lng?: number;
  userId?: string;
  style?: 'blue' | 'white' | 'black' | 'purple' | 'rainbow' | 'pink' | 'orange' | 'red' | 'teal' | 'darkblue' | 'digital_navy' | 'analog_white' | 'minimal_black' | 'sunny' | 'cloudy' | 'rainy';
  question?: string;
  option1?: string;
  option2?: string;
  votes1?: number;
  votes2?: number;
  options?: string[];
  correctIndex?: number;
  songId?: string;
  title?: string;
  artist?: string;
  audioUri?: string;
  duration?: number;
  showLyrics?: boolean;
  lyricsStyle?: 'show' | 'hide' | 'album';
  giphyId?: string;
  giphyUrl?: string;
  gifType?: 'sticker' | 'gif';
  eventName?: string;
  eventDate?: string;
  eventTime?: string;
  remind?: boolean;
  url?: string;
  text?: string;
  showPreview?: boolean;
  time?: string;
  display?: string;
  date?: string;
  city?: string;
  temp?: number;
  condition?: 'sunny' | 'cloudy' | 'rainy';
};

let items: StoryStickerDraftItem[] = [];

export function peekStoryStickerDraft(): StoryStickerDraftItem[] {
  return items;
}

export function addStoryStickerDraft(item: StoryStickerDraftItem): void {
  items = [...items, item];
}

export function clearStoryStickerDraft(): void {
  items = [];
}
