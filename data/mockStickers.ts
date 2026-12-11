/**
 * Stickers, GIFs, emojis and avatar poses for the DM picker.
 *
 * A sticker is drawn as a big emoji on a soft tile: the app ships no sticker
 * art, and a glyph stays sharp at every size. `imageUrl` is kept on the model
 * so a real pack image can replace the glyph later without a screen change.
 *
 * GIFs are mock stills from picsum: the model carries `gifUrl` and
 * `previewUrl`, so a real GIPHY key only changes this file.
 */

export type StickerCategory = 'love' | 'happy' | 'funny' | 'animals' | 'food';

export type Sticker = {
  id: string;
  name: string;
  /** Emoji drawn on the tile until real art is added. */
  glyph: string;
  imageUrl?: string;
  packId: string;
  packName: string;
  category: StickerCategory;
  keywords: string[];
};

export type StickerPack = {
  id: string;
  name: string;
  creator: string;
  cover: string;
  count: number;
};

export type GifCategory = 'trending' | 'love' | 'funny' | 'reactions' | 'animals' | 'sports';

export type Gif = {
  id: string;
  title: string;
  gifUrl: string;
  previewUrl: string;
  /** GIPHY MP4, when the item has one; the bubble plays it muted. */
  gifMp4?: string;
  category: GifCategory;
  keywords: string[];
};

export type EmojiCategory = 'smileys' | 'animals' | 'food' | 'activities' | 'objects' | 'symbols' | 'flags';

export type EmojiItem = {
  id: string;
  emoji: string;
  name: string;
  category: EmojiCategory;
  keywords: string[];
};

const photo = (seed: string) => `https://picsum.photos/seed/${encodeURIComponent(seed)}/600/600`;

export const STICKER_PACKS: StickerPack[] = [
  { id: 'pack-love', name: 'Love Notes', creator: '@studio.kindred', cover: '💌', count: 8 },
  { id: 'pack-happy', name: 'Good Mood', creator: '@studio.kindred', cover: '☀️', count: 8 },
  { id: 'pack-animals', name: 'Tiny Animals', creator: '@mika.draws', cover: '🐣', count: 8 },
  { id: 'pack-food', name: 'Snack Time', creator: '@mika.draws', cover: '🍜', count: 6 },
  { id: 'pack-funny', name: 'Silly Faces', creator: '@leo.makes', cover: '🤪', count: 6 },
];

const sticker = (
  id: string,
  name: string,
  glyph: string,
  packId: string,
  category: StickerCategory,
  keywords: string[]
): Sticker => ({
  id,
  name,
  glyph,
  imageUrl: photo(`sticker-${id}`),
  packId,
  packName: STICKER_PACKS.find((pack) => pack.id === packId)?.name ?? 'Pack',
  category,
  keywords,
});

export const STICKERS: Sticker[] = [
  sticker('st-1', 'Big Love', '😍', 'pack-love', 'love', ['love', 'heart', 'crush']),
  sticker('st-2', 'Heart Hands', '🫶', 'pack-love', 'love', ['love', 'heart', 'thanks']),
  sticker('st-3', 'Blowing Kiss', '😘', 'pack-love', 'love', ['love', 'kiss']),
  sticker('st-4', 'Love Letter', '💌', 'pack-love', 'love', ['love', 'letter', 'mail']),
  sticker('st-5', 'Two Hearts', '💕', 'pack-love', 'love', ['love', 'hearts']),
  sticker('st-6', 'Sparkle Heart', '💖', 'pack-love', 'love', ['love', 'heart', 'sparkle']),
  sticker('st-7', 'Warm Hug', '🤗', 'pack-love', 'love', ['hug', 'love', 'warm']),
  sticker('st-8', 'Rose', '🌹', 'pack-love', 'love', ['rose', 'flower', 'love']),
  sticker('st-9', 'Sunshine', '☀️', 'pack-happy', 'happy', ['happy', 'sun', 'morning']),
  sticker('st-10', 'Party', '🥳', 'pack-happy', 'happy', ['party', 'happy', 'birthday']),
  sticker('st-11', 'High Five', '🙌', 'pack-happy', 'happy', ['happy', 'high five', 'yay']),
  sticker('st-12', 'Star Eyes', '🤩', 'pack-happy', 'happy', ['happy', 'star', 'wow']),
  sticker('st-13', 'Thumbs Up', '👍', 'pack-happy', 'happy', ['yes', 'ok', 'happy']),
  sticker('st-14', 'Confetti', '🎉', 'pack-happy', 'happy', ['party', 'celebrate']),
  sticker('st-15', 'Rainbow', '🌈', 'pack-happy', 'happy', ['rainbow', 'happy', 'pride']),
  sticker('st-16', 'Good Morning', '🌻', 'pack-happy', 'happy', ['morning', 'flower', 'happy']),
  sticker('st-17', 'Chick', '🐣', 'pack-animals', 'animals', ['chick', 'animal', 'cute']),
  sticker('st-18', 'Cat Loaf', '🐱', 'pack-animals', 'animals', ['cat', 'animal', 'cute']),
  sticker('st-19', 'Puppy Eyes', '🐶', 'pack-animals', 'animals', ['dog', 'animal', 'please']),
  sticker('st-20', 'Bunny', '🐰', 'pack-animals', 'animals', ['rabbit', 'animal', 'cute']),
  sticker('st-21', 'Bear Hug', '🐻', 'pack-animals', 'animals', ['bear', 'animal', 'hug']),
  sticker('st-22', 'Penguin', '🐧', 'pack-animals', 'animals', ['penguin', 'animal', 'cold']),
  sticker('st-23', 'Frog', '🐸', 'pack-animals', 'animals', ['frog', 'animal', 'funny']),
  sticker('st-24', 'Butterfly', '🦋', 'pack-animals', 'animals', ['butterfly', 'animal', 'pretty']),
  sticker('st-25', 'Ramen', '🍜', 'pack-food', 'food', ['food', 'ramen', 'hungry']),
  sticker('st-26', 'Pizza', '🍕', 'pack-food', 'food', ['food', 'pizza', 'dinner']),
  sticker('st-27', 'Coffee', '☕', 'pack-food', 'food', ['coffee', 'morning', 'drink']),
  sticker('st-28', 'Ice Cream', '🍦', 'pack-food', 'food', ['food', 'dessert', 'sweet']),
  sticker('st-29', 'Croissant', '🥐', 'pack-food', 'food', ['food', 'bread', 'breakfast']),
  sticker('st-30', 'Sushi', '🍣', 'pack-food', 'food', ['food', 'sushi', 'dinner']),
  sticker('st-31', 'Silly Face', '🤪', 'pack-funny', 'funny', ['funny', 'silly', 'joke']),
  sticker('st-32', 'Laugh Cry', '😂', 'pack-funny', 'funny', ['funny', 'laugh', 'lol']),
  sticker('st-33', 'Upside Down', '🙃', 'pack-funny', 'funny', ['funny', 'silly']),
  sticker('st-34', 'Wink', '😉', 'pack-funny', 'funny', ['funny', 'wink', 'flirt']),
  sticker('st-35', 'Mind Blown', '🤯', 'pack-funny', 'funny', ['wow', 'funny', 'shock']),
  sticker('st-36', 'Nerd', '🤓', 'pack-funny', 'funny', ['funny', 'nerd', 'study']),
];

const gif = (id: string, title: string, category: GifCategory, keywords: string[]): Gif => ({
  id,
  title,
  category,
  keywords,
  gifUrl: photo(`gif-${id}`),
  previewUrl: photo(`gif-${id}`),
});

export const GIFS: Gif[] = [
  gif('gif-1', 'Happy dance', 'trending', ['happy', 'dance']),
  gif('gif-2', 'Thumbs up loop', 'trending', ['yes', 'ok']),
  gif('gif-3', 'Confetti burst', 'trending', ['party', 'celebrate']),
  gif('gif-4', 'Heart eyes', 'love', ['love', 'heart']),
  gif('gif-5', 'Kiss blow', 'love', ['love', 'kiss']),
  gif('gif-6', 'Hug squeeze', 'love', ['love', 'hug']),
  gif('gif-7', 'Laughing hard', 'funny', ['funny', 'laugh']),
  gif('gif-8', 'Shocked face', 'funny', ['wow', 'funny']),
  gif('gif-9', 'Clapping', 'reactions', ['clap', 'well done']),
  gif('gif-10', 'Facepalm', 'reactions', ['fail', 'reaction']),
  gif('gif-11', 'Waving cat', 'animals', ['cat', 'animal', 'hi']),
  gif('gif-12', 'Running dog', 'animals', ['dog', 'animal', 'run']),
  gif('gif-13', 'Goal shot', 'sports', ['sport', 'goal', 'football']),
  gif('gif-14', 'Slam dunk', 'sports', ['sport', 'basketball']),
];

const emoji = (
  id: string,
  glyph: string,
  name: string,
  category: EmojiCategory,
  keywords: string[]
): EmojiItem => ({ id, emoji: glyph, name, category, keywords });

export const EMOJIS: EmojiItem[] = [
  emoji('e-1', '❤️', 'Red Heart', 'symbols', ['love', 'heart']),
  emoji('e-2', '💖', 'Sparkling Heart', 'symbols', ['love', 'heart', 'sparkle']),
  emoji('e-3', '💙', 'Blue Heart', 'symbols', ['love', 'heart', 'blue']),
  emoji('e-4', '💚', 'Green Heart', 'symbols', ['heart', 'green']),
  emoji('e-5', '🧡', 'Orange Heart', 'symbols', ['heart', 'orange']),
  emoji('e-6', '💜', 'Purple Heart', 'symbols', ['heart', 'purple']),
  emoji('e-7', '💛', 'Yellow Heart', 'symbols', ['heart', 'yellow']),
  emoji('e-8', '🖤', 'Black Heart', 'symbols', ['heart', 'black']),
  emoji('e-9', '😂', 'Face with Tears', 'smileys', ['laugh', 'funny', 'lol']),
  emoji('e-10', '😍', 'Heart Eyes', 'smileys', ['love', 'smile']),
  emoji('e-11', '🥳', 'Party Face', 'smileys', ['party', 'birthday']),
  emoji('e-12', '😎', 'Cool Face', 'smileys', ['cool', 'sunglasses']),
  emoji('e-13', '😭', 'Loud Crying', 'smileys', ['sad', 'cry']),
  emoji('e-14', '😡', 'Angry Face', 'smileys', ['angry', 'mad']),
  emoji('e-15', '😴', 'Sleeping Face', 'smileys', ['sleep', 'tired']),
  emoji('e-16', '🤔', 'Thinking Face', 'smileys', ['think', 'hmm']),
  emoji('e-17', '🙃', 'Upside Down', 'smileys', ['silly', 'funny']),
  emoji('e-18', '🥺', 'Pleading Face', 'smileys', ['please', 'sad']),
  emoji('e-19', '🐶', 'Dog Face', 'animals', ['dog', 'puppy']),
  emoji('e-20', '🐱', 'Cat Face', 'animals', ['cat', 'kitten']),
  emoji('e-21', '🐰', 'Rabbit', 'animals', ['bunny', 'rabbit']),
  emoji('e-22', '🦊', 'Fox', 'animals', ['fox']),
  emoji('e-23', '🐻', 'Bear', 'animals', ['bear']),
  emoji('e-24', '🐼', 'Panda', 'animals', ['panda']),
  emoji('e-25', '🦋', 'Butterfly', 'animals', ['butterfly']),
  emoji('e-26', '🐳', 'Whale', 'animals', ['whale', 'ocean']),
  emoji('e-27', '🍕', 'Pizza', 'food', ['pizza', 'food']),
  emoji('e-28', '🍜', 'Ramen', 'food', ['ramen', 'food']),
  emoji('e-29', '🍣', 'Sushi', 'food', ['sushi', 'food']),
  emoji('e-30', '🥐', 'Croissant', 'food', ['croissant', 'bread']),
  emoji('e-31', '🍦', 'Ice Cream', 'food', ['ice cream', 'dessert']),
  emoji('e-32', '☕', 'Coffee', 'food', ['coffee', 'drink']),
  emoji('e-33', '⚽', 'Football', 'activities', ['football', 'sport']),
  emoji('e-34', '🏀', 'Basketball', 'activities', ['basketball', 'sport']),
  emoji('e-35', '🎾', 'Tennis', 'activities', ['tennis']),
  emoji('e-36', '🎸', 'Guitar', 'activities', ['music', 'guitar']),
  emoji('e-37', '🎬', 'Clapper', 'activities', ['film', 'movie']),
  emoji('e-38', '✈️', 'Airplane', 'activities', ['travel', 'flight']),
  emoji('e-39', '🎁', 'Gift', 'objects', ['gift', 'present']),
  emoji('e-40', '📸', 'Camera', 'objects', ['camera', 'photo']),
  emoji('e-41', '💡', 'Idea', 'objects', ['idea', 'light']),
  emoji('e-42', '🔑', 'Key', 'objects', ['key']),
  emoji('e-43', '🎧', 'Headphones', 'objects', ['music', 'headphones']),
  emoji('e-44', '🕯️', 'Candle', 'objects', ['candle']),
  emoji('e-45', '🔥', 'Fire', 'symbols', ['fire', 'hot']),
  emoji('e-46', '✨', 'Sparkles', 'symbols', ['sparkle', 'magic']),
  emoji('e-47', '💯', 'Hundred', 'symbols', ['100', 'perfect']),
  emoji('e-48', '🏳️‍🌈', 'Rainbow Flag', 'flags', ['pride', 'rainbow']),
  emoji('e-49', '🇺🇸', 'United States', 'flags', ['usa', 'flag']),
  emoji('e-50', '🇬🇧', 'United Kingdom', 'flags', ['uk', 'flag']),
  emoji('e-51', '🇫🇷', 'France', 'flags', ['france', 'flag']),
  emoji('e-52', '🇯🇵', 'Japan', 'flags', ['japan', 'flag']),
];

/** The cartoon poses the Avatars tab offers (Meta Avatar style). */
export const AVATAR_POSES: { id: string; name: string; glyph: string; background: string }[] = [
  { id: 'wave', name: 'Waving', glyph: '👋', background: '#FFE3E3' },
  { id: 'laugh', name: 'Laughing', glyph: '😆', background: '#FFF4CC' },
  { id: 'heart', name: 'Heart', glyph: '🫶', background: '#FFD9EC' },
  { id: 'thumbs', name: 'Thumbs Up', glyph: '👍', background: '#D9EDFF' },
  { id: 'dance', name: 'Dancing', glyph: '💃', background: '#E8DBFF' },
  { id: 'cool', name: 'Cool', glyph: '😎', background: '#D9FFF1' },
];

/** True when the text is only emoji, with no words around them. */
export function emojiOnlyCount(text: string | undefined): number {
  if (!text) return 0;
  const trimmed = text.replace(/\s/g, '');
  if (!trimmed) return 0;
  const matches = trimmed.match(/\p{Extended_Pictographic}(\u200d\p{Extended_Pictographic}|[\u{1F3FB}-\u{1F3FF}]|\uFE0F)*/gu);
  return matches ? matches.join('').length === trimmed.length ? matches.length : 0 : 0;
}
