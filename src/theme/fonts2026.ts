/** Esogram typography: TikTok Sans is the default in both themes. */
import { DMSans_400Regular } from '@expo-google-fonts/dm-sans/400Regular';
import { DMSans_600SemiBold } from '@expo-google-fonts/dm-sans/600SemiBold';
import { DMSans_800ExtraBold } from '@expo-google-fonts/dm-sans/800ExtraBold';
import { DMMono_400Regular } from '@expo-google-fonts/dm-mono/400Regular';
import { DMMono_500Medium } from '@expo-google-fonts/dm-mono/500Medium';
import { Caveat_700Bold } from '@expo-google-fonts/caveat/700Bold';
import { TikTokSans_400Regular } from '@expo-google-fonts/tiktok-sans/400Regular';
import { TikTokSans_500Medium } from '@expo-google-fonts/tiktok-sans/500Medium';
import { TikTokSans_600SemiBold } from '@expo-google-fonts/tiktok-sans/600SemiBold';
import { TikTokSans_700Bold } from '@expo-google-fonts/tiktok-sans/700Bold';

export const fonts = {
  sans: 'TikTokSans',
  brand: 'DMSans-ExtraBold',
  feedRegular: 'DMSans-Regular',
  feedSemiBold: 'DMSans-SemiBold',
  pen: 'Caveat',
  mono: 'DM Mono',
  body: 'TikTokSans',
} as const;

export const fontWeights = {
  sansMedium: 'TikTokSans-Medium',
  sansSemiBold: 'TikTokSans-SemiBold',
  sansBold: 'TikTokSans-Bold',
  sansHeadline: 'TikTokSans-Bold',
  penBold: 'Caveat-Bold',
  monoMedium: 'DM Mono-Medium',
} as const;

export const fonts2026 = { ...fonts, ...fontWeights } as const;

/** Default family for all app interface text. */
export const DEFAULT_UI_FONT_FAMILY = fonts.sans;

/** Every family name that resolves to TikTok Sans, including legacy aliases. */
export const TIKTOK_SANS_FONT_FAMILIES = [
  fonts.sans, fonts.body,
  fontWeights.sansMedium, fontWeights.sansSemiBold, fontWeights.sansBold, fontWeights.sansHeadline,
  'Poppins-Regular', 'Poppins-Medium', 'Poppins-SemiBold', 'Poppins-Bold', 'Poppins_700Bold',
  'Inter-Regular', 'Inter-Medium', 'Inter-SemiBold', 'Inter-Bold', 'Inter_400Regular',
  'Roboto', 'Roboto-Medium', 'Roboto-SemiBold', 'Roboto-Bold', 'Roboto-ExtraBold',
] as const;

const regular = TikTokSans_400Regular;
const medium = TikTokSans_500Medium;
const semiBold = TikTokSans_600SemiBold;
const bold = TikTokSans_700Bold;

/** Legacy names remain registered so older routes never fall back to another font. */
export const legacyFontAliases = {
  'Poppins-Regular': regular, 'Poppins-Medium': medium,
  'Poppins-SemiBold': semiBold, 'Poppins-Bold': bold,
  'Inter-Regular': regular, 'Inter-Medium': medium,
  'Inter-SemiBold': semiBold, 'Inter-Bold': bold,
  Poppins_700Bold: bold, Inter_400Regular: regular,
  Roboto: regular, 'Roboto-Medium': medium,
  'Roboto-SemiBold': semiBold, 'Roboto-Bold': bold,
  'Roboto-ExtraBold': bold,
} as const;

/** All interface faces are loaded once at the app root before splash dismissal. */
export const fonts2026Assets = {
  [fonts.sans]: regular,
  [fontWeights.sansMedium]: medium,
  [fontWeights.sansSemiBold]: semiBold,
  [fontWeights.sansBold]: bold,
  [fonts.brand]: DMSans_800ExtraBold,
  [fonts.feedRegular]: DMSans_400Regular,
  [fonts.feedSemiBold]: DMSans_600SemiBold,
  [fontWeights.penBold]: Caveat_700Bold,
  [fonts.mono]: DMMono_400Regular,
  [fontWeights.monoMedium]: DMMono_500Medium,
  ...legacyFontAliases,
} as const;
