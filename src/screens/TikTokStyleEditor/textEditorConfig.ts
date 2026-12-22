import type { TextStyle } from 'react-native';

export type EditorFontEntry = {
  id: string;
  name: string;
  family: string;
  asset: number;
  style?: TextStyle;
};

export const EDITOR_TEXT_FONTS = [
  { id: 'Classic', name: 'Classic', family: 'Editor-TikTokSans', asset: require('@/assets/fonts/editor/TikTokSans-SemiBold.ttf') },
  { id: 'Elegance', name: 'Elegance', family: 'Editor-PlayfairRegular', asset: require('@/assets/fonts/editor/PlayfairDisplay-Regular.ttf') },
  { id: 'Neon', name: 'Neon', family: 'Editor-Abel', asset: require('@/assets/fonts/editor/Abel-Regular.ttf'),
    style: { letterSpacing: 0.8, textShadowColor: '#FFFFFF', textShadowOffset: { width: 0, height: 0 }, textShadowRadius: 5 } },
  { id: 'Retro', name: 'Retro', family: 'Editor-Fraunces', asset: require('@/assets/fonts/editor/Fraunces-ExtraBoldItalic.ttf') },
  { id: 'unverified-after-retro', name: 'TODO-VERIFY' },
  { id: 'Signature', name: 'Signature', family: 'Editor-Caveat', asset: require('@/assets/fonts/editor/Caveat-Regular.ttf') },
  { id: 'Printer', name: 'Printer', family: 'Editor-Vollkorn', asset: require('@/assets/fonts/editor/Vollkorn-BlackItalic.ttf') },
  { id: 'Typewriter', name: 'Typewriter', family: 'Editor-CourierPrime', asset: require('@/assets/fonts/editor/CourierPrime-Regular.ttf') },
  { id: 'Lyrical', name: 'Lyrical', family: 'Editor-GreatVibes', asset: require('@/assets/fonts/editor/GreatVibes-Regular.ttf') },
  { id: 'Ice Cube', name: 'Ice Cube', family: 'Editor-Orbitron', asset: require('@/assets/fonts/editor/Orbitron-Medium.ttf') },
  { id: 'Verve', name: 'Verve', family: 'Editor-Oswald', asset: require('@/assets/fonts/editor/Oswald-Bold.ttf') },
  { id: 'Oxygen', name: 'Oxygen', family: 'Editor-Oxygen', asset: require('@/assets/fonts/editor/Oxygen-Light.ttf') },
  { id: 'unverified-after-oxygen', name: 'TODO-VERIFY' },
  { id: 'Comic Sans', name: 'Comic Sans', family: 'Editor-ComicNeue', asset: require('@/assets/fonts/editor/ComicNeue-Bold.ttf') },
  { id: 'TALLHAUS', name: 'TALLHAUS', family: 'Editor-Anton', asset: require('@/assets/fonts/editor/Anton-Regular.ttf') },
  { id: 'Vintage', name: 'Vintage', family: 'Editor-PlayfairBold', asset: require('@/assets/fonts/editor/PlayfairDisplay-Bold.ttf') },
  { id: 'Bomb', name: 'Bomb', family: 'Editor-Baloo', asset: require('@/assets/fonts/editor/Baloo2-ExtraBold.ttf') },
] as const satisfies readonly (EditorFontEntry | { id: string; name: string })[];

type Font = Extract<(typeof EDITOR_TEXT_FONTS)[number], EditorFontEntry>;
export type EditorTextFont = Font['id'];
const assets = EDITOR_TEXT_FONTS.filter((item): item is Font => 'asset' in item);
export const EDITOR_TEXT_FONT_ASSETS = Object.fromEntries(assets.map((item) => [item.family, item.asset]));

export function editorFontStyle(font: string): TextStyle {
  const entry: EditorFontEntry = assets.find((item) => item.id === font)
    ?? (font === 'Comic' ? assets.find((item) => item.id === 'Comic Sans') : undefined)
    ?? EDITOR_TEXT_FONTS[0];
  return { fontFamily: entry.family, ...entry.style };
}

export const EDITOR_TEXT_COLORS = [
  { name: 'White', hex: '#FFFFFF' },
  { name: 'Black', hex: '#000000' },
  { name: 'Red', hex: '#F44336' },
  { name: 'Orange', hex: '#FFA040' },
  { name: 'Yellow', hex: '#FFCC33' },
  { name: 'Light Green', hex: '#8BD450' },
  { name: 'Teal', hex: '#3BBFA8' },
  { name: 'Sky Blue', hex: '#4DB6E2' },
  { name: 'Blue', hex: '#5596F5' },
  { name: 'Dark Blue', hex: '#1E40C9' },
  { name: 'Indigo', hex: '#5B5BD6' },
  { name: 'Purple', hex: '#9B6DFF' },
  { name: 'Magenta', hex: '#B832E6' },
  { name: 'Pink', hex: '#E87AA1' },
  { name: 'Dark Brown', hex: '#4A3228' },
  { name: 'Terracotta', hex: '#C65D3B' },
  { name: 'Beige', hex: '#C9B18C' },
  { name: 'Dark Green', hex: '#2F5233' },
  { name: 'Steel Blue', hex: '#38618C' },
  { name: 'Navy', hex: '#14264C' },
  { name: 'Light Cyan', hex: '#A8E6F0' },
  { name: 'Periwinkle', hex: '#8FA8FF' },
  { name: 'Lavender', hex: '#B8A9FF' },
  { name: 'Light Lilac', hex: '#F0B8F5' },
  { name: 'Light Peach', hex: '#F5B8A6' },
  { name: 'Pale Yellow', hex: '#F7E8A0' },
  { name: 'Grey', hex: '#A8A8A8' },
  { name: 'Dark Grey', hex: '#333333' },
] as const;

export {
  TEXT_EDITOR_TOOLBAR_HEIGHT,
  TEXT_EDITOR_ROW_HEIGHT,
  TEXT_EDITOR_ROWS_HEIGHT,
} from './textEditorLayout';
export const TEXT_SIZE_BASE = 22;
export const TEXT_SIZE_MIN = 12;
export const TEXT_SIZE_MAX = 72;
export const clampTextSize = (size: number) => Math.min(TEXT_SIZE_MAX, Math.max(TEXT_SIZE_MIN, size));
