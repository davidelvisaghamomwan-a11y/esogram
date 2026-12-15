/**
 * Esogram's Instagram-inspired type system.
 *
 * The uploaded Android reference is an extracted APK/resource tree, not
 * editable React Native source. Its bundled TTF files are Facebook display /
 * wordmark faces, not Instagram's application UI typeface, so they are not
 * used for app text.
 *
 * Use DM Sans for branded headings and display labels, Caveat only for
 * handwritten story treatments, DM Mono for technical numeric treatments,
 * and the native platform font for ordinary UI/body copy (Roboto on Android,
 * San Francisco on iOS). This keeps the interface close to Instagram's
 * restrained native typography without pretending a Facebook font is an
 * Instagram font.
 */
import { DMSans_400Regular } from '@expo-google-fonts/dm-sans/400Regular';
import { DMSans_500Medium } from '@expo-google-fonts/dm-sans/500Medium';
import { DMSans_700Bold } from '@expo-google-fonts/dm-sans/700Bold';
import { DMSans_800ExtraBold } from '@expo-google-fonts/dm-sans/800ExtraBold';
import { DMMono_400Regular } from '@expo-google-fonts/dm-mono/400Regular';
import { DMMono_500Medium } from '@expo-google-fonts/dm-mono/500Medium';
import { Caveat_700Bold } from '@expo-google-fonts/caveat/700Bold';

/** Branded / expressive type families. */
export const fonts = {
  sans: 'DMSans',
  pen: 'Caveat',
  mono: 'DM Mono',
  body: undefined,
} as const;

/** Weight-specific family names, registered by the root font loader. */
export const fontWeights = {
  sansMedium: 'DMSans-Medium',
  sansBold: 'DMSans-Bold',
  sansHeadline: 'DMSans-ExtraBold',
  penBold: 'Caveat-Bold',
  monoMedium: 'DM Mono-Medium',
} as const;

export const fonts2026 = { ...fonts, ...fontWeights } as const;

/**
 * Compatibility aliases for older screens that still name Poppins or Inter.
 * Those fonts were not consistently loaded by the root navigator; map their
 * semantic weights to the bundled DM Sans faces so every route renders with
 * one coherent family while screens are migrated to the shared type tokens.
 */
const legacyFontAliases = {
  'Poppins-Regular': DMSans_400Regular,
  'Poppins-Medium': DMSans_500Medium,
  'Poppins-SemiBold': DMSans_700Bold,
  'Poppins-Bold': DMSans_700Bold,
  'Inter-Regular': DMSans_400Regular,
  'Inter-Medium': DMSans_500Medium,
  'Inter-SemiBold': DMSans_700Bold,
  'Inter-Bold': DMSans_700Bold,
  Poppins_700Bold: DMSans_700Bold,
  Inter_400Regular: DMSans_400Regular,
} as const;

/**
 * Load once at the app root before the splash screen hides. Legacy aliases
 * ensure screens using older family names do not silently fall back to an
 * unrelated or unavailable font.
 */
export const fonts2026Assets = {
  [fonts.sans]: DMSans_400Regular,
  [fontWeights.sansMedium]: DMSans_500Medium,
  [fontWeights.sansBold]: DMSans_700Bold,
  [fontWeights.sansHeadline]: DMSans_800ExtraBold,
  [fontWeights.penBold]: Caveat_700Bold,
  [fonts.mono]: DMMono_400Regular,
  [fontWeights.monoMedium]: DMMono_500Medium,
  ...legacyFontAliases,
} as const;
