/**
 * Chat themes, wallpapers and quick-reaction emojis.
 *
 * A theme changes the conversation for BOTH people: background, own bubble,
 * other bubble and the default quick reaction. A wallpaper changes only your
 * own view, and sits behind the theme background.
 *
 * Colours follow the brief:
 *   Default  white / #3797F0 own / #EFEFEF other
 *   Love     #FF9A9E -> #FECFEF / #FF5C8A / #FFFFFF
 *   Ocean    #A8E0FF -> #6A9CFF / #007AFF / #FFFFFF
 *   Sunset   #FFB75E -> #ED8F03 / #FF6B00 / #FFFFFF
 *   Dark     #000000 / #3797F0 / #262626
 */

export type ThemeId =
  | 'default'
  | 'love'
  | 'ocean'
  | 'sunset'
  | 'candy'
  | 'forest'
  | 'dark'
  | 'mono'
  | 'tie-dye'
  | 'pride';

export type ChatTheme = {
  id: ThemeId;
  name: string;
  description: string;
  /** One colour, or two for a vertical gradient. */
  bg: string | [string, string];
  ownBubble: string;
  otherBubble: string;
  ownText: string;
  otherText: string;
  /** The quick reaction this theme suggests. */
  emoji: string;
};

export const CHAT_THEMES: ChatTheme[] = [
  {
    id: 'default',
    name: 'Default',
    description: 'White, blue bubble',
    bg: '#FFFFFF',
    ownBubble: '#3797F0',
    otherBubble: '#EFEFEF',
    ownText: '#FFFFFF',
    otherText: '#000000',
    emoji: '❤️',
  },
  {
    id: 'love',
    name: 'Love',
    description: 'Pink gradient for two',
    bg: ['#FF9A9E', '#FECFEF'],
    ownBubble: '#FF5C8A',
    otherBubble: '#FFFFFF',
    ownText: '#FFFFFF',
    otherText: '#000000',
    emoji: '💖',
  },
  {
    id: 'ocean',
    name: 'Ocean',
    description: 'Calm blue water',
    bg: ['#A8E0FF', '#6A9CFF'],
    ownBubble: '#007AFF',
    otherBubble: '#FFFFFF',
    ownText: '#FFFFFF',
    otherText: '#000000',
    emoji: '💙',
  },
  {
    id: 'sunset',
    name: 'Sunset',
    description: 'Warm orange evening',
    bg: ['#FFB75E', '#ED8F03'],
    ownBubble: '#FF6B00',
    otherBubble: '#FFFFFF',
    ownText: '#FFFFFF',
    otherText: '#000000',
    emoji: '🧡',
  },
  {
    id: 'candy',
    name: 'Candy',
    description: 'Purple and pink',
    bg: ['#C9A7FF', '#FFB3D9'],
    ownBubble: '#8E5CF7',
    otherBubble: '#FFFFFF',
    ownText: '#FFFFFF',
    otherText: '#000000',
    emoji: '💜',
  },
  {
    id: 'forest',
    name: 'Forest',
    description: 'Deep green trees',
    bg: ['#A8E6CF', '#56C596'],
    ownBubble: '#1E8E5A',
    otherBubble: '#FFFFFF',
    ownText: '#FFFFFF',
    otherText: '#000000',
    emoji: '💚',
  },
  {
    id: 'dark',
    name: 'Dark',
    description: 'Black, quiet at night',
    bg: '#000000',
    ownBubble: '#3797F0',
    otherBubble: '#262626',
    ownText: '#FFFFFF',
    otherText: '#FFFFFF',
    emoji: '❤️',
  },
  {
    id: 'mono',
    name: 'Mono',
    description: 'Black and white',
    bg: '#F2F2F2',
    ownBubble: '#111111',
    otherBubble: '#FFFFFF',
    ownText: '#FFFFFF',
    otherText: '#000000',
    emoji: '🖤',
  },
  {
    id: 'tie-dye',
    name: 'Tie-Dye',
    description: 'Colourful swirl',
    bg: ['#FFD1DC', '#B5EAEA'],
    ownBubble: '#7B61FF',
    otherBubble: '#FFFFFF',
    ownText: '#FFFFFF',
    otherText: '#000000',
    emoji: '🌈',
  },
  {
    id: 'pride',
    name: 'Pride',
    description: 'Rainbow stripes',
    bg: ['#FF8A8A', '#8AA6FF'],
    ownBubble: '#E0245E',
    otherBubble: '#FFFFFF',
    ownText: '#FFFFFF',
    otherText: '#000000',
    emoji: '🏳️‍🌈',
  },
];

/** Old names kept working: midnight is Dark, mint is Forest. */
export function normalizeTheme(id: string | undefined): ThemeId {
  if (id === 'midnight') return 'dark';
  if (id === 'mint') return 'forest';
  return (CHAT_THEMES.find((item) => item.id === id)?.id ?? 'default') as ThemeId;
}

export function themeById(id: string | undefined): ChatTheme {
  const key = normalizeTheme(id);
  return CHAT_THEMES.find((item) => item.id === key) ?? CHAT_THEMES[0];
}

/** A wallpaper you can pick. `color` ones are flat, the rest are photos. */
export type Wallpaper = {
  id: string;
  name: string;
  imageUrl?: string;
  color?: string;
  gradient?: [string, string];
};

const photo = (seed: string) => `https://picsum.photos/seed/${encodeURIComponent(seed)}/900/1600`;

export const WALLPAPERS: Wallpaper[] = [
  { id: 'white', name: 'White', color: '#FFFFFF' },
  { id: 'black', name: 'Black', color: '#000000' },
  { id: 'beach', name: 'Beach', imageUrl: photo('wp-beach') },
  { id: 'mountains', name: 'Mountains', imageUrl: photo('wp-mountains') },
  { id: 'city', name: 'City', imageUrl: photo('wp-city') },
  { id: 'pattern', name: 'Pattern', imageUrl: photo('wp-pattern') },
  { id: 'gradient-pink', name: 'Gradient Pink', gradient: ['#FF9A9E', '#FECFEF'] },
  { id: 'gradient-blue', name: 'Gradient Blue', gradient: ['#A8E0FF', '#6A9CFF'] },
  { id: 'gradient-sunset', name: 'Gradient Sunset', gradient: ['#FFB75E', '#ED8F03'] },
  { id: 'gradient-green', name: 'Gradient Green', gradient: ['#A8E6CF', '#56C596'] },
];

/** What a chat stores for its own wallpaper. */
export type WallpaperConfig = {
  id: string;
  imageUrl?: string;
  color?: string;
  gradient?: [string, string];
  /** 0–100, applied as blurRadius 0–25. */
  blur: number;
  /** 0–100, the photo's opacity over the theme background. */
  opacity: number;
  /** 0–100, a black veil for dark photos. */
  brightness: number;
  isCustom?: boolean;
};

export const DEFAULT_WALLPAPER_TUNING = { blur: 0, opacity: 100, brightness: 0 };

export function wallpaperFrom(preset: Wallpaper, tuning = DEFAULT_WALLPAPER_TUNING): WallpaperConfig {
  return {
    id: preset.id,
    imageUrl: preset.imageUrl,
    color: preset.color,
    gradient: preset.gradient,
    isCustom: false,
    ...tuning,
  };
}

/** The quick reactions the Emoji screen offers. */
export type QuickEmoji = { id: string; emoji: string; name: string; theme?: ThemeId };

export const QUICK_EMOJIS: QuickEmoji[] = [
  { id: 'heart', emoji: '❤️', name: 'Heart', theme: 'default' },
  { id: 'sparkle', emoji: '💖', name: 'Sparkling Heart', theme: 'love' },
  { id: 'blue', emoji: '💙', name: 'Blue Heart', theme: 'ocean' },
  { id: 'orange', emoji: '🧡', name: 'Orange Heart', theme: 'sunset' },
  { id: 'fire', emoji: '🔥', name: 'Fire' },
  { id: 'laugh', emoji: '😂', name: 'Laughing' },
  { id: 'wow', emoji: '😮', name: 'Wow' },
  { id: 'sad', emoji: '😢', name: 'Sad' },
  { id: 'angry', emoji: '😡', name: 'Angry' },
  { id: 'like', emoji: '👍', name: 'Thumbs Up' },
  { id: 'clap', emoji: '👏', name: 'Clap' },
  { id: 'pray', emoji: '🙏', name: 'Pray' },
];

/** The theme's suggested reaction, used until you pick one yourself. */
export function suggestedEmoji(themeId: string | undefined, override?: string): string {
  if (override) return override;
  return themeById(themeId).emoji;
}

/** Two colours for a theme background, always a pair. */
export function themeGradient(theme: ChatTheme): [string, string] {
  return Array.isArray(theme.bg) ? theme.bg : [theme.bg, theme.bg];
}
