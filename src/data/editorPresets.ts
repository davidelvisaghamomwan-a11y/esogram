/** Presets and catalogues for the Edits v457.0 editor. */
import type {
  CaptionStyle,
  EffectName,
  FilterName,
  LogProfile,
  OverlayAnimation,
  RestylePreset,
  StickerKind,
  TextFont,
} from '../types/create';

/** The tabs of the filter sheet. */
export type FilterTab = 'Portrait' | 'Landscape' | 'Food' | 'Life' | 'Retro' | 'Limit' | 'B&W';
export const FILTER_TABS: FilterTab[] = ['Portrait', 'Landscape', 'Food', 'Life', 'Retro', 'Limit', 'B&W'];

export type FilterPresetDef = {
  name: FilterName;
  /** The name shown under the thumbnail in the TikTok-style filter row. */
  label: string;
  /** The sheet tab the filter is listed under. Normal is listed under every tab. */
  tab?: FilterTab;
  /** Colour laid over the preview; "transparent" means no overlay. */
  tint: string;
  /** Overlay opacity at intensity 100. */
  opacity: number;
  /** 1 = unchanged; the tone curve applied to the media. */
  brightness: number;
  contrast: number;
  saturation: number;
  /** -100 cool .. +100 warm. */
  warmth: number;
  /** 0..100 lifted blacks. */
  fade: number;
  isNew?: boolean;
};

/** Bold filter list: strong colour on the media and on the live thumbnail. */
export const FILTER_PRESETS: FilterPresetDef[] = [
  { name: 'Normal', label: 'None', tint: 'transparent', opacity: 0, brightness: 1, contrast: 1, saturation: 1, warmth: 0, fade: 0 },
  { name: 'Clarendon', label: 'Pure', tint: '#DCEBFF', opacity: 0.28, brightness: 1.1, contrast: 1.12, saturation: 1.15, warmth: 4, fade: 0, tab: 'Landscape' },
  { name: 'Juno', label: 'Sunrise', tint: '#FF7C6E', opacity: 0.42, brightness: 1.1, contrast: 1.1, saturation: 1.35, warmth: 30, fade: 4, tab: 'Portrait' },
  { name: 'Lark', label: 'Hawaii', tint: '#A020F0', opacity: 0.5, brightness: 1.04, contrast: 1.18, saturation: 1.5, warmth: 6, fade: 0, tab: 'Landscape' },
  { name: 'Moon', label: 'Mirage', tint: 'transparent', opacity: 0, brightness: 1.14, contrast: 1.35, saturation: 0, warmth: 0, fade: 0, tab: 'B&W' },
  { name: 'Gingham', label: 'Bookstore', tint: '#0F6E7A', opacity: 0.44, brightness: 0.96, contrast: 1.35, saturation: 1.35, warmth: -14, fade: 0, tab: 'Portrait' },
  { name: 'Valencia', label: 'Quality', tint: '#FFC988', opacity: 0.3, brightness: 1.05, contrast: 1.35, saturation: 1.3, warmth: 8, fade: 0, tab: 'Food' },
  { name: 'Saudade', label: 'Saudade', tint: '#2F5BFF', opacity: 0.45, brightness: 1, contrast: 1.25, saturation: 1.4, warmth: -20, fade: 0, isNew: true, tab: 'Limit' },
  { name: 'Cafuné', label: 'Cafuné', tint: '#FF9A57', opacity: 0.42, brightness: 1.08, contrast: 1.12, saturation: 1.35, warmth: 25, fade: 0, isNew: true, tab: 'Limit' },
  { name: 'Borogodó', label: 'Borogodó', tint: '#FF3D9A', opacity: 0.42, brightness: 1.06, contrast: 1.18, saturation: 1.45, warmth: 10, fade: 0, isNew: true, tab: 'Limit' },
  { name: 'Paris', label: 'Paris', tint: '#FF8FB8', opacity: 0.4, brightness: 1.1, contrast: 1.08, saturation: 1.25, warmth: 6, fade: 0, tab: 'Limit' },
  { name: 'Los Angeles', label: 'Los Angeles', tint: '#FFB347', opacity: 0.42, brightness: 1.1, contrast: 1.15, saturation: 1.3, warmth: 22, fade: 0, tab: 'Limit' },
  { name: 'Oslo', label: 'Oslo', tint: '#5AA9FF', opacity: 0.42, brightness: 1.06, contrast: 1.16, saturation: 1.2, warmth: -18, fade: 0, tab: 'Limit' },
  { name: 'Bright', label: 'Bright', tint: '#FFD9A8', opacity: 0.32, brightness: 1.18, contrast: 1.06, saturation: 1.18, warmth: 22, fade: 0, tab: 'Portrait' },
  { name: 'Sunset', label: 'Sunset', tint: '#FF7A5C', opacity: 0.42, brightness: 1.08, contrast: 1.12, saturation: 1.4, warmth: 35, fade: 6, tab: 'Portrait' },
  { name: 'Clean', label: 'Clean', tint: '#B8E2FF', opacity: 0.34, brightness: 1.12, contrast: 1.12, saturation: 1.1, warmth: -18, fade: 4, tab: 'Portrait' },
  { name: 'Crush', label: 'Crush', tint: '#0F7C9B', opacity: 0.38, brightness: 0.94, contrast: 1.3, saturation: 1.25, warmth: -12, fade: 0, tab: 'Portrait' },
  { name: 'Vivid', label: 'Vivid', tint: '#1E7BFF', opacity: 0.42, brightness: 1.04, contrast: 1.22, saturation: 1.7, warmth: -12, fade: 0, tab: 'Portrait' },
  { name: 'HD', label: 'HD', tint: '#123A8C', opacity: 0.4, brightness: 0.92, contrast: 1.4, saturation: 1.3, warmth: -16, fade: 0, tab: 'Portrait' },
  { name: 'Twilight', label: 'Twilight', tint: '#6B3FA0', opacity: 0.44, brightness: 0.88, contrast: 1.15, saturation: 1.15, warmth: 0, fade: 0, tab: 'Portrait' },
  { name: 'Solo', label: 'Solo', tint: '#8A8A8A', opacity: 0.25, brightness: 1.02, contrast: 1.08, saturation: 0.25, warmth: 0, fade: 0, tab: 'Portrait' },
  { name: 'Vibrant', label: 'Vibrant', tint: '#0B5BFF', opacity: 0.48, brightness: 1.02, contrast: 1.25, saturation: 1.85, warmth: -15, fade: 0, tab: 'Landscape' },
  { name: 'Cloudy', label: 'Cloudy', tint: '#8FA6B8', opacity: 0.38, brightness: 1.02, contrast: 0.92, saturation: 0.55, warmth: -8, fade: 8, tab: 'Landscape' },
  { name: 'Dusk', label: 'Dusk', tint: '#0E7A6B', opacity: 0.42, brightness: 0.9, contrast: 1.2, saturation: 1.25, warmth: -5, fade: 0, tab: 'Landscape' },
  { name: 'Midnight', label: 'Midnight', tint: '#0B2A6B', opacity: 0.5, brightness: 0.82, contrast: 1.3, saturation: 1.35, warmth: -22, fade: 0, tab: 'Landscape' },
  { name: 'Fog', label: 'Fog', tint: '#D9E2E8', opacity: 0.34, brightness: 1.12, contrast: 0.85, saturation: 0.65, warmth: -4, fade: 18, tab: 'Landscape' },
  { name: 'Fresh', label: 'Fresh', tint: '#4FA8FF', opacity: 0.4, brightness: 1.12, contrast: 1.12, saturation: 1.3, warmth: -14, fade: 0, tab: 'Food' },
  { name: 'Cheese', label: 'Cheese', tint: '#FFC43D', opacity: 0.44, brightness: 1.1, contrast: 1.08, saturation: 1.3, warmth: 28, fade: 6, tab: 'Food' },
  { name: 'Sea Salt', label: 'Sea Salt', tint: '#2E7FD1', opacity: 0.42, brightness: 1, contrast: 1.35, saturation: 1.25, warmth: -22, fade: 0, tab: 'Food' },
  { name: 'Berry', label: 'Berry', tint: '#1A2E8C', opacity: 0.48, brightness: 0.86, contrast: 1.3, saturation: 1.65, warmth: -20, fade: 0, tab: 'Food' },
  { name: 'Cafes', label: 'Cafes', tint: '#8B5A2B', opacity: 0.4, brightness: 1.04, contrast: 1.15, saturation: 1.2, warmth: 26, fade: 4, tab: 'Life' },
  { name: 'Mocha', label: 'Mocha', tint: '#9C6B4E', opacity: 0.38, brightness: 1.08, contrast: 1.05, saturation: 1.1, warmth: 20, fade: 10, tab: 'Life' },
  { name: 'Afternoon', label: 'Afternoon', tint: '#FFB347', opacity: 0.42, brightness: 1.12, contrast: 1.08, saturation: 1.25, warmth: 32, fade: 4, tab: 'Life' },
  { name: 'Vintage', label: 'Vintage', tint: '#D9B382', opacity: 0.38, brightness: 1.06, contrast: 0.95, saturation: 0.9, warmth: 18, fade: 16, tab: 'Life' },
  { name: 'Sakura', label: 'Sakura', tint: '#FF8FB8', opacity: 0.42, brightness: 1.08, contrast: 1.05, saturation: 1.2, warmth: 8, fade: 4, tab: 'Life' },
  { name: 'Cool', label: 'Cool', tint: '#5AB0FF', opacity: 0.38, brightness: 1.04, contrast: 1.1, saturation: 1.15, warmth: -20, fade: 0, tab: 'Life' },
  { name: 'Fade', label: 'Fade', tint: '#EDE6DC', opacity: 0.3, brightness: 1.1, contrast: 0.82, saturation: 0.9, warmth: 0, fade: 22, tab: 'Life' },
  { name: 'Enhance', label: 'Enhance', tint: 'transparent', opacity: 0, brightness: 1.02, contrast: 1.38, saturation: 1.4, warmth: 4, fade: 0, tab: 'Life' },
  { name: 'Vacation', label: 'Vacation', tint: '#EDE0D4', opacity: 0.32, brightness: 1.1, contrast: 0.85, saturation: 0.85, warmth: 8, fade: 22, tab: 'Retro' },
  { name: 'California', label: 'California', tint: '#0F9B7A', opacity: 0.42, brightness: 1.02, contrast: 1.15, saturation: 1.3, warmth: -10, fade: 0, tab: 'Retro' },
  { name: 'Kodak', label: 'Kodak', tint: '#E8A04C', opacity: 0.38, brightness: 1.08, contrast: 1.12, saturation: 1.25, warmth: 24, fade: 4, tab: 'Retro' },
  { name: 'Cinefilm', label: 'Cinefilm', tint: '#0B4F5A', opacity: 0.44, brightness: 0.88, contrast: 1.3, saturation: 1.15, warmth: -14, fade: 0, tab: 'Retro' },
  { name: 'Fuji', label: 'Fuji', tint: '#0A4FD8', opacity: 0.48, brightness: 1.02, contrast: 1.25, saturation: 1.7, warmth: -18, fade: 0, tab: 'Retro' },
  { name: '1940s', label: '1940s', tint: '#5F8A8A', opacity: 0.38, brightness: 1.02, contrast: 1.05, saturation: 0.55, warmth: -6, fade: 10, tab: 'Retro' },
  { name: 'Stormy', label: 'Stormy', tint: '#4A4F55', opacity: 0.42, brightness: 0.86, contrast: 1.18, saturation: 0.35, warmth: 0, fade: 0, tab: 'Retro' },
  { name: 'Teal', label: 'Teal', tint: '#2E8A8A', opacity: 0.4, brightness: 1, contrast: 1.12, saturation: 1.15, warmth: -8, fade: 4, tab: 'Retro' },
  { name: 'Gothic', label: 'Gothic', tint: '#3A1A6B', opacity: 0.5, brightness: 0.8, contrast: 1.3, saturation: 1.25, warmth: -8, fade: 0, tab: 'Limit' },
  { name: 'Nokia', label: 'Nokia', tint: '#3E8E3E', opacity: 0.38, brightness: 0.95, contrast: 1.15, saturation: 0.9, warmth: -6, fade: 6, tab: 'Limit' },
  { name: 'Steel', label: 'Steel', tint: '#1E3F6B', opacity: 0.46, brightness: 0.84, contrast: 1.25, saturation: 0.95, warmth: -18, fade: 0, tab: 'Limit' },
  { name: 'Gotham', label: 'Gotham', tint: '#0B0B12', opacity: 0.5, brightness: 0.72, contrast: 1.35, saturation: 0.55, warmth: -4, fade: 0, tab: 'Limit' },
  { name: 'Exposure', label: 'Exposure', tint: '#FFFFFF', opacity: 0.4, brightness: 1.35, contrast: 0.85, saturation: 0.8, warmth: 4, fade: 30, tab: 'Limit' },
  { name: 'Fisheye', label: 'Fisheye', tint: 'transparent', opacity: 0, brightness: 1.02, contrast: 1.1, saturation: 1.1, warmth: 0, fade: 0, tab: 'Limit' },
  { name: 'Darkroom', label: 'Darkroom', tint: 'transparent', opacity: 0, brightness: 0.8, contrast: 1.4, saturation: 0, warmth: 0, fade: 0, tab: 'B&W' },
  { name: 'Old Movie', label: 'Old Movie', tint: 'transparent', opacity: 0, brightness: 1.02, contrast: 1.1, saturation: 0, warmth: 0, fade: 14, tab: 'B&W' },
  { name: 'Mono', label: 'Mono', tint: 'transparent', opacity: 0, brightness: 1.04, contrast: 1.08, saturation: 0, warmth: 0, fade: 0, tab: 'B&W' },
];

/** The filter row groups, in order. A vertical line follows each group. */
export const FILTER_SECTIONS: { tab: FilterTab | 'Trending'; names: FilterName[] }[] = [
  {
    tab: 'Trending',
    names: ['Clarendon', 'Juno', 'Lark', 'Moon', 'Gingham', 'Valencia', 'Saudade', 'Cafuné', 'Borogodó', 'Paris', 'Los Angeles', 'Oslo'],
  },
  {
    tab: 'Portrait',
    names: ['Clarendon', 'Bright', 'Valencia', 'Sunset', 'Clean', 'Crush', 'Vivid', 'HD', 'Twilight', 'Solo'],
  },
  { tab: 'Landscape', names: ['Juno', 'Vibrant', 'Cloudy', 'Dusk', 'Midnight', 'Fog'] },
  { tab: 'Food', names: ['Fresh', 'Cheese', 'Sea Salt', 'Berry'] },
  {
    tab: 'Life',
    names: ['Gingham', 'Cafes', 'Mocha', 'Afternoon', 'Vintage', 'Sakura', 'Cool', 'Fade', 'Enhance'],
  },
  {
    tab: 'Retro',
    names: ['Vacation', 'Lark', 'California', 'Kodak', 'Cinefilm', 'Fuji', '1940s', 'Stormy', 'Teal'],
  },
  {
    tab: 'Limit',
    names: ['Gothic', 'Nokia', 'Steel', 'Gotham', 'Exposure', 'Fisheye'],
  },
  { tab: 'B&W', names: ['Darkroom', 'Old Movie', 'Moon', 'Mono'] },
];

/** Tone curve of a filter at the chosen strength; the default 90 matches the previous fixed look. */
export function filterLook(name: FilterName, intensity = 90) {
  const preset = FILTER_PRESETS.find((item) => item.name === name);
  const k = Math.max(0, Math.min(1, intensity / 100));
  if (!preset) return { brightness: 1, contrast: 1, saturation: 1, warmth: 0, fade: 0 };
  return {
    brightness: 1 + (preset.brightness - 1) * k,
    contrast: 1 + (preset.contrast - 1) * k,
    saturation: 1 + (preset.saturation - 1) * k,
    warmth: preset.warmth * k,
    fade: preset.fade * k,
  };
}

export const EFFECT_NAMES: EffectName[] = ['Normal', '4K', '8K', 'Blur', 'Zoom', 'Shake', 'Glitch'];

export const CAPTION_STYLES: CaptionStyle[] = ['Classic', 'Bold', 'Karaoke', 'Typewriter'];

/** 16 caption languages. The first is the source language. */
export const CAPTION_LANGUAGES: string[] = [
  'English',
  'Spanish',
  'French',
  'German',
  'Portuguese',
  'Italian',
  'Japanese',
  'Korean',
  'Hindi',
  'Arabic',
  'Turkish',
  'Russian',
  'Indonesian',
  'Chinese',
  'Dutch',
  'Polish',
];

export const TEXT_FONTS: TextFont[] = ['Classic', 'Modern', 'Bold', 'Typewriter'];

export const TEXT_COLORS: string[] = [
  '#FFFFFF',
  '#000000',
  '#FF3040',
  '#0095F6',
  '#FFD600',
  '#8E44AD',
  '#2ECC71',
  '#FF7A00',
];

export const OVERLAY_ANIMATIONS: OverlayAnimation[] = ['None', 'Fade In', 'Pop', 'Slide', 'Bounce'];

export const LOG_PROFILES: LogProfile[] = ['S-Log', 'V-Log', 'C-Log'];

export type RestylePresetDef = {
  id: RestylePreset;
  filter: FilterName;
  filterIntensity: number;
  effect: EffectName;
  textFont: TextFont;
  textColor: string;
  textBackground: boolean;
  stickerAnimation: OverlayAnimation;
};

export const RESTYLE_PRESETS: RestylePresetDef[] = [
  {
    id: 'Cinematic',
    filter: 'Saudade',
    filterIntensity: 90,
    effect: '4K',
    textFont: 'Modern',
    textColor: '#FFFFFF',
    textBackground: true,
    stickerAnimation: 'Fade In',
  },
  {
    id: 'Vintage',
    filter: 'Los Angeles',
    filterIntensity: 90,
    effect: 'Blur',
    textFont: 'Typewriter',
    textColor: '#FFD600',
    textBackground: true,
    stickerAnimation: 'Slide',
  },
  {
    id: 'Clean',
    filter: 'Normal',
    filterIntensity: 90,
    effect: 'Normal',
    textFont: 'Modern',
    textColor: '#FFFFFF',
    textBackground: false,
    stickerAnimation: 'None',
  },
  {
    id: 'Bold',
    filter: 'Borogodó',
    filterIntensity: 90,
    effect: '8K',
    textFont: 'Bold',
    textColor: '#FFD600',
    textBackground: false,
    stickerAnimation: 'Pop',
  },
  {
    id: 'Soft',
    filter: 'Cafuné',
    filterIntensity: 90,
    effect: 'Blur',
    textFont: 'Classic',
    textColor: '#FFFFFF',
    textBackground: false,
    stickerAnimation: 'Bounce',
  },
];

export const SOUND_EFFECTS: string[] = [
  'Whoosh',
  'Pop',
  'Ding',
  'Applause',
  'Riser',
  'Camera Click',
  'Sparkle',
  'Bass Drop',
];

/* -------------------------------------------------------------------------- */
/* Sticker catalogue: 1600+ entries in 6 searchable categories                */
/* -------------------------------------------------------------------------- */

export const STICKER_CATEGORIES = [
  'Trending',
  'Love',
  'Funny',
  'Music',
  'Text',
  'AI Stickers',
] as const;

export type StickerCategory = (typeof STICKER_CATEGORIES)[number];

export type StickerCatalogItem = {
  id: string;
  category: StickerCategory;
  emoji: string;
  name: string;
  /** Fixed overlay kind for stickers that are not free emoji. */
  kind: StickerKind;
  /** Default label when the sticker is placed on the video. */
  label: string;
};

const EMOJI_POOL: string[] = [
  '❤️',
  '😂',
  '🔥',
  '✨',
  '😍',
  '🥺',
  '🎵',
  '🎶',
  '💫',
  '⭐',
  '💯',
  '🙌',
  '👀',
  '😎',
  '🤍',
  '💙',
  '💜',
  '🥳',
  '😭',
  '🤩',
  '💥',
  '🌈',
  '🌸',
  '⚡',
  '🍀',
  '🎉',
  '📸',
  '🎬',
  '💫',
  '🫶',
];

const CATEGORY_KINDS: Record<StickerCategory, StickerKind[]> = {
  Trending: ['Emoji', 'GIF', 'Poll', 'Timer', 'Question'],
  Love: ['Emoji', 'GIF', 'Poll', 'Question'],
  Funny: ['Emoji', 'GIF', 'Question', 'Poll'],
  Music: ['Music', 'Emoji', 'GIF', 'Timer'],
  Text: ['Hashtag', 'Mention', 'Location', 'Emoji'],
  'AI Stickers': ['Emoji', 'GIF', 'Question', 'Poll', 'Timer'],
};

const CATEGORY_LABELS: Record<StickerKind, string> = {
  GIF: 'GIF',
  Poll: 'Poll',
  Location: 'Add location',
  Mention: '@mention',
  Hashtag: '#hashtag',
  Music: 'Add music',
  Timer: '00:00',
  Question: 'Ask me a question',
  Weather: 'Weather',
  Emoji: 'Sticker',
  Link: 'Add link',
};

function buildStickerCatalog(): StickerCatalogItem[] {
  const items: StickerCatalogItem[] = [];
  let index = 0;
  for (const category of STICKER_CATEGORIES) {
    for (let i = 0; i < 275; i += 1) {
      const emoji = EMOJI_POOL[(i * 7 + index * 3) % EMOJI_POOL.length];
      const kinds = CATEGORY_KINDS[category];
      const kind = kinds[i % kinds.length];
      items.push({
        id: `catalog-${index}`,
        category,
        emoji,
        name: `${category} ${emoji} ${i + 1}`,
        kind,
        label: kind === 'Emoji' ? emoji : CATEGORY_LABELS[kind],
      });
      index += 1;
    }
  }
  return items;
}

/** 1650 stickers (275 per category). */
export const STICKER_CATALOG: StickerCatalogItem[] = buildStickerCatalog();

/** Sample transcript used by the background caption job. */
export const CAPTION_TRANSCRIPT: string[] = [
  'This is my new reel',
  'Made in Esogram Edits',
  'Edit every detail',
  'Then share it with the world',
];

/** Translations of the sample transcript for the caption languages. */
export const CAPTION_TRANSLATIONS: Record<string, string[]> = {
  English: CAPTION_TRANSCRIPT,
  Spanish: ['Este es mi nuevo reel', 'Hecho en Esogram Edits', 'Edita cada detalle', 'Luego compártelo con el mundo'],
  French: ['Voici mon nouveau reel', 'Créé dans Esogram Edits', 'Modifie chaque détail', 'Puis partage-le avec le monde'],
  German: ['Das ist mein neues Reel', 'Gemacht in Esogram Edits', 'Bearbeite jedes Detail', 'Dann teile es mit der Welt'],
  Portuguese: ['Este é o meu novo reel', 'Feito no Esogram Edits', 'Edite cada detalhe', 'Depois compartilhe com o mundo'],
  Italian: ['Questo è il mio nuovo reel', 'Fatto in Esogram Edits', 'Modifica ogni dettaglio', 'Poi condividilo con il mondo'],
  Japanese: ['私の新しいリールです', 'Esogram Editsで作成', '細部まで編集しよう', 'そして世界と共有しよう'],
  Korean: ['제 새로운 릴스입니다', 'Esogram Edits에서 제작', '모든 디테일을 편집하세요', '그런 다음 세상과 공유하세요'],
  Hindi: ['यह मेरी नई रील है', 'Esogram Edits में बनाई गई', 'हर विवरण संपादित करें', 'फिर इसे दुनिया के साथ साझा करें'],
  Arabic: ['هذا هو الريل الجديد الخاص بي', 'صنع في Esogram Edits', 'حرر كل التفاصيل', 'ثم شاركه مع العالم'],
  Turkish: ['Bu benim yeni reelim', 'Esogram Edits ile yapıldı', 'Her detayı düzenle', 'Sonra dünyayla paylaş'],
  Russian: ['Это мой новый рилс', 'Сделано в Esogram Edits', 'Редактируй каждую деталь', 'Затем поделись со всем миром'],
  Indonesian: ['Ini reel baru saya', 'Dibuat di Esogram Edits', 'Sunting setiap detail', 'Lalu bagikan ke dunia'],
  Chinese: ['这是我的新短视频', '使用 Esogram Edits 制作', '编辑每个细节', '然后与全世界分享'],
  Dutch: ['Dit is mijn nieuwe reel', 'Gemaakt in Esogram Edits', 'Bewerk elk detail', 'Deel het daarna met de wereld'],
  Polish: ['To mój nowy reel', 'Stworzone w Esogram Edits', 'Edytuj każdy szczegół', 'Potem podziel się ze światem'],
};
