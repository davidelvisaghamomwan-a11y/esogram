/**
 * Esogram's Instagram-style type system.
 *
 * The black-background reference screenshot is Instagram's Android UI, which
 * sets every label, username, caption line, count and timestamp in Roboto.
 * Esogram uses the same single sans-serif family for all app text now:
 * Roboto for Medium (500), SemiBold (600), Bold (700) and ExtraBold (800),
 * with the native platform face (Roboto on Android, San Francisco on iOS)
 * for ordinary body copy. No monospace face is used in the interface.
 *
 * DM Sans ExtraBold stays only for the Esogram brand wordmark. Caveat stays
 * only for handwritten story treatments, and DM Mono stays only as the
 * user-chosen "mono" story text effect.
 */
import { DMSans_800ExtraBold } from '@expo-google-fonts/dm-sans/800ExtraBold';
import { DMMono_400Regular } from '@expo-google-fonts/dm-mono/400Regular';
import { DMMono_500Medium } from '@expo-google-fonts/dm-mono/500Medium';
import { Caveat_700Bold } from '@expo-google-fonts/caveat/700Bold';
import { Roboto_400Regular } from '@expo-google-fonts/roboto/400Regular';
import { Roboto_500Medium } from '@expo-google-fonts/roboto/500Medium';
import { Roboto_600SemiBold } from '@expo-google-fonts/roboto/600SemiBold';
import { Roboto_700Bold } from '@expo-google-fonts/roboto/700Bold';
import { Roboto_800ExtraBold } from '@expo-google-fonts/roboto/800ExtraBold';

/** Type families. */
export const fonts = {
  sans: 'Roboto',
  brand: 'DMSans-ExtraBold',
  pen: 'Caveat',
  mono: 'DM Mono',
  body: undefined,
} as const;

/** Weight-specific family names, registered by the root font loader. */
export const fontWeights = {
  sansMedium: 'Roboto-Medium',
  sansSemiBold: 'Roboto-SemiBold',
  sansBold: 'Roboto-Bold',
  sansHeadline: 'Roboto-ExtraBold',
  penBold: 'Caveat-Bold',
  monoMedium: 'DM Mono-Medium',
} as const;

export const fonts2026 = { ...fonts, ...fontWeights } as const;

/**
 * Compatibility aliases for older screens that still name Poppins or Inter.
 * They map to the same Roboto faces so every route renders with one family.
 */
const legacyFontAliases = {
  'Poppins-Regular': Roboto_400Regular,
  'Poppins-Medium': Roboto_500Medium,
  'Poppins-SemiBold': Roboto_600SemiBold,
  'Poppins-Bold': Roboto_700Bold,
  'Inter-Regular': Roboto_400Regular,
  'Inter-Medium': Roboto_500Medium,
  'Inter-SemiBold': Roboto_600SemiBold,
  'Inter-Bold': Roboto_700Bold,
  Poppins_700Bold: Roboto_700Bold,
  Inter_400Regular: Roboto_400Regular,
} as const;

/**
 * Load once at the app root before the splash screen hides. Legacy aliases
 * ensure screens using older family names do not silently fall back to an
 * unrelated or unavailable font.
 */
export const fonts2026Assets = {
  [fonts.sans]: Roboto_400Regular,
  [fontWeights.sansMedium]: Roboto_500Medium,
  [fontWeights.sansSemiBold]: Roboto_600SemiBold,
  [fontWeights.sansBold]: Roboto_700Bold,
  [fontWeights.sansHeadline]: Roboto_800ExtraBold,
  [fonts.brand]: DMSans_800ExtraBold,
  [fontWeights.penBold]: Caveat_700Bold,
  [fonts.mono]: DMMono_400Regular,
  [fontWeights.monoMedium]: DMMono_500Medium,
  ...legacyFontAliases,
} as const;
