/**
 * Explore colour tokens.
 *
 * Explore follows Instagram's exact neutrals: pure white behind a pure black
 * word, #EFEFEF search field, #DBDBDB hairlines and #737373 secondary text.
 * `useTheme()` keeps the app's softer greys for the rest of the app, so the two
 * sets live side by side. Dark mode swaps to the #000 / #262626 pair the brief
 * asks for.
 */
import { useTheme } from './theme';

export type ExplorePalette = {
  isDark: boolean;
  background: string;
  text: string;
  secondary: string;
  border: string;
  searchBg: string;
  chipBg: string;
  chipText: string;
  chipActiveBg: string;
  chipActiveText: string;
  /** White icon and play glyph drawn on a photo. */
  onImage: string;
  /** Badge behind a view count on a photo. */
  viewBadge: string;
  skeleton: string;
};

export function useExplorePalette(): ExplorePalette {
  const theme = useTheme();
  return {
    isDark: theme.isDark,
    background: theme.isDark ? '#000000' : '#FFFFFF',
    text: theme.isDark ? '#FFFFFF' : '#000000',
    secondary: theme.isDark ? '#A8A8A8' : '#737373',
    border: theme.isDark ? '#262626' : '#DBDBDB',
    searchBg: theme.isDark ? '#262626' : '#EFEFEF',
    chipBg: theme.isDark ? '#262626' : '#EFEFEF',
    chipText: theme.isDark ? '#FFFFFF' : '#000000',
    chipActiveBg: theme.isDark ? '#FFFFFF' : '#000000',
    chipActiveText: theme.isDark ? '#000000' : '#FFFFFF',
    onImage: '#FFFFFF',
    viewBadge: 'rgba(0, 0, 0, 0.45)',
    skeleton: theme.isDark ? '#1A1A1A' : '#EFEFEF',
  };
}
