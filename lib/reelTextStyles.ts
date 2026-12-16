/**
 * Shared text styles for Reel text overlays (ReelText preview, ReelEditor,
 * text burn-in). Keeps the five fonts and the Neon glow in one place.
 */
import { Platform, type TextStyle } from 'react-native';
import { fonts2026 } from '../src/theme/fonts2026';

export type ReelTextFont = 'classic' | 'modern' | 'neon' | 'typewriter' | 'strong';

export const REEL_TEXT_FONTS: ReelTextFont[] = ['classic', 'modern', 'neon', 'typewriter', 'strong'];

export const REEL_TEXT_FONT_LABELS: Record<ReelTextFont, string> = {
  classic: 'Classic',
  modern: 'Modern',
  neon: 'Neon',
  typewriter: 'Typewriter',
  strong: 'Strong',
};

export const REEL_TEXT_COLORS = [
  '#FFFFFF',
  '#EF4444',
  '#F97316',
  '#FACC15',
  '#22C55E',
  '#2196F3',
  '#9333EA',
];

export function reelTextStyle(font: ReelTextFont, color: string, size: number): TextStyle {
  switch (font) {
    case 'classic':
      return {
        color,
        fontSize: size,
        fontFamily: Platform.select({ ios: 'Georgia', android: 'serif', default: 'serif' }),
        fontWeight: '400',
      };
    case 'neon':
      return {
        color,
        fontSize: size,
        fontFamily: fonts2026.pen,
        textShadowColor: '#2196F3',
        textShadowRadius: 14,
        textShadowOffset: { width: 0, height: 0 },
      };
    case 'typewriter':
      return {
        color,
        fontSize: size,
        fontFamily: fonts2026.mono,
        fontWeight: '500',
      };
    case 'strong':
      return {
        color,
        fontSize: size,
        fontFamily: fonts2026.sansBold,
        fontWeight: '900',
      };
    case 'modern':
    default:
      return {
        color,
        fontSize: size,
        fontFamily: fonts2026.sansSemiBold,
        fontWeight: '600',
      };
  }
}
