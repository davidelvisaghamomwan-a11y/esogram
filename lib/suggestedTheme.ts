/**
 * Suggested / Discover People colour tokens.
 *
 * The brief fixes these values: white page, black text, #0095F6 Follow,
 * #EFEFEF Following, #DBDBDB borders and #737373 secondary text. They live here
 * so no suggested screen or card hardcodes a colour, and dark mode swaps to the
 * Instagram dark pair.
 */
import { useTheme } from '@/lib/theme';

export type SuggestedPalette = {
  isDark: boolean;
  background: string;
  card: string;
  text: string;
  secondary: string;
  border: string;
  follow: string;
  followText: string;
  following: string;
  followingText: string;
  dismiss: string;
  chip: string;
  chipText: string;
  chipActive: string;
  chipActiveText: string;
  search: string;
  skeleton: string;
  sheet: string;
  snackbar: string;
  snackbarText: string;
  snackbarAction: string;
};

export function useSuggestedPalette(): SuggestedPalette {
  const theme = useTheme();
  return {
    isDark: theme.isDark,
    background: theme.isDark ? '#000000' : '#FFFFFF',
    card: theme.isDark ? '#121212' : '#FFFFFF',
    text: theme.isDark ? '#FFFFFF' : '#000000',
    secondary: theme.isDark ? '#A8A8A8' : '#737373',
    border: theme.isDark ? '#262626' : '#DBDBDB',
    follow: '#0095F6',
    followText: '#FFFFFF',
    following: '#EFEFEF',
    followingText: '#000000',
    dismiss: '#737373',
    chip: '#EFEFEF',
    chipText: '#000000',
    chipActive: '#000000',
    chipActiveText: '#FFFFFF',
    search: '#EFEFEF',
    skeleton: theme.isDark ? '#1E1E1E' : '#EFEFEF',
    sheet: theme.isDark ? '#1E1E1E' : '#FFFFFF',
    snackbar: '#262626',
    snackbarText: '#FFFFFF',
    snackbarAction: '#FFFFFF',
  };
}
