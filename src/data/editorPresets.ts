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
export type FilterTab = 'Portrait' | 'Landscape' | 'Food' | 'Vibe';
export const FILTER_TABS: FilterTab[] = ['Portrait', 'Landscape', 'Food', 'Vibe'];

export type FilterPresetDef = {
  name: FilterName;
  /** The sheet tab the filter is listed under. Normal is listed under every tab. */
  tab?: FilterTab;
  /** Colour laid over the preview; "transparent" means no overlay. */
  tint: string;
  /** Overlay opacity at intensity 100. */
  opacity: number;
  isNew?: boolean;
};

/** November 2026 filter list. Saudade, Cafuné and Borogodó are the new presets. */
export const FILTER_PRESETS: FilterPresetDef[] = [
  { name: 'Normal', tint: 'transparent', opacity: 0 },
  { name: 'Clarendon', tint: '#B9D4FF', opacity: 0.18, tab: 'Landscape' },
  { name: 'Juno', tint: '#FFD9A0', opacity: 0.16, tab: 'Portrait' },
  { name: 'Lark', tint: '#CFF5D8', opacity: 0.14, tab: 'Landscape' },
  { name: 'Moon', tint: '#D8D8D8', opacity: 0.3, tab: 'Vibe' },
  { name: 'Gingham', tint: '#FFF2D6', opacity: 0.22, tab: 'Portrait' },
  { name: 'Valencia', tint: '#FFC9A3', opacity: 0.2, tab: 'Food' },
  { name: 'Saudade', tint: '#5F7CFF', opacity: 0.24, isNew: true, tab: 'Landscape' },
  { name: 'Cafuné', tint: '#FFAE85', opacity: 0.24, isNew: true, tab: 'Portrait' },
  { name: 'Borogodó', tint: '#FF5FA8', opacity: 0.2, isNew: true, tab: 'Vibe' },
  { name: 'Paris', tint: '#FFD1DC', opacity: 0.2, tab: 'Portrait' },
  { name: 'Los Angeles', tint: '#FFB36B', opacity: 0.22, tab: 'Food' },
  { name: 'Oslo', tint: '#A9C7FF', opacity: 0.22, tab: 'Landscape' },
];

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
    filterIntensity: 70,
    effect: '4K',
    textFont: 'Modern',
    textColor: '#FFFFFF',
    textBackground: true,
    stickerAnimation: 'Fade In',
  },
  {
    id: 'Vintage',
    filter: 'Los Angeles',
    filterIntensity: 80,
    effect: 'Blur',
    textFont: 'Typewriter',
    textColor: '#FFD600',
    textBackground: true,
    stickerAnimation: 'Slide',
  },
  {
    id: 'Clean',
    filter: 'Normal',
    filterIntensity: 100,
    effect: 'Normal',
    textFont: 'Modern',
    textColor: '#FFFFFF',
    textBackground: false,
    stickerAnimation: 'None',
  },
  {
    id: 'Bold',
    filter: 'Borogodó',
    filterIntensity: 85,
    effect: '8K',
    textFont: 'Bold',
    textColor: '#FFD600',
    textBackground: false,
    stickerAnimation: 'Pop',
  },
  {
    id: 'Soft',
    filter: 'Cafuné',
    filterIntensity: 65,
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
  Emoji: 'Sticker',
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
