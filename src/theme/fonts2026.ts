/**
 * Esogram type families — August 2026 Instagram font system.
 *
 * Instagram Sans (2026)  -> DM Sans   (logo, headlines, usernames, buttons)
 * Instagram Pen  (2026)  -> Caveat    (handwritten stories, stickers, captions)
 * Instagram Mono (2026)  -> DM Mono   (numbers, timestamps, likes, views, codes)
 * Body                   -> system    (SF Pro on iOS, Roboto on Android)
 *
 * Captions, comments and bio text keep `fonts.body` (undefined) on purpose:
 * they use the phone's own font, like the real app.
 */
import { DMSans_400Regular } from '@expo-google-fonts/dm-sans/400Regular';
import { DMSans_500Medium } from '@expo-google-fonts/dm-sans/500Medium';
import { DMSans_700Bold } from '@expo-google-fonts/dm-sans/700Bold';
import { DMSans_800ExtraBold } from '@expo-google-fonts/dm-sans/800ExtraBold';
import { DMMono_400Regular } from '@expo-google-fonts/dm-mono/400Regular';
import { DMMono_500Medium } from '@expo-google-fonts/dm-mono/500Medium';
import { Caveat_700Bold } from '@expo-google-fonts/caveat/700Bold';

/** The four families from the brief. `body` stays the system font. */
export const fonts = {
  sans: 'DMSans',
  pen: 'Caveat',
  mono: 'DM Mono',
  body: undefined,
} as const;

/** Weight-specific family names, registered by `useFonts` in app/_layout.tsx. */
export const fontWeights = {
  sansMedium: 'DMSans-Medium',
  sansBold: 'DMSans-Bold',
  sansHeadline: 'DMSans-ExtraBold',
  penBold: 'Caveat-Bold',
  monoMedium: 'DM Mono-Medium',
} as const;

/** Every registered family in one object for style authors. */
export const fonts2026 = { ...fonts, ...fontWeights } as const;

/**
 * Assets handed to expo-font before the splash screen hides.
 * DM Sans: Regular 400, Medium 500, Bold 700, Headline 800.
 * Caveat: Bold 700. DM Mono: Regular 400, Medium 500.
 */
export const fonts2026Assets = {
  [fonts.sans]: DMSans_400Regular,
  [fontWeights.sansMedium]: DMSans_500Medium,
  [fontWeights.sansBold]: DMSans_700Bold,
  [fontWeights.sansHeadline]: DMSans_800ExtraBold,
  [fontWeights.penBold]: Caveat_700Bold,
  [fonts.mono]: DMMono_400Regular,
  [fontWeights.monoMedium]: DMMono_500Medium,
} as const;
