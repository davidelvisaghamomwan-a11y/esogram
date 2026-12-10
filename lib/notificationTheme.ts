/**
 * Activity colours.
 *
 * Instagram's Activity screen uses a pure black word on pure white, #F5F5F5 for
 * an unread row, #0095F6 for the dot and the Follow button. The app theme keeps
 * softer greys for other screens, so Activity gets its own small palette. Dark
 * mode keeps the same layout with #000 / #262626, so the screen never shows
 * black text on a black row.
 */
import { useTheme } from './theme';

export type NotificationPalette = {
  isDark: boolean;
  background: string;
  text: string;
  secondary: string;
  border: string;
  unread: string;
  blue: string;
  onBlue: string;
  greyButton: string;
  skeleton: string;
  danger: string;
  dangerSoft: string;
};

export function useNotificationPalette(): NotificationPalette {
  const theme = useTheme();
  return {
    isDark: theme.isDark,
    background: theme.isDark ? '#000000' : '#FFFFFF',
    text: theme.isDark ? '#FFFFFF' : '#000000',
    secondary: theme.isDark ? '#A8A8A8' : '#737373',
    border: theme.isDark ? '#262626' : '#DBDBDB',
    unread: theme.isDark ? '#1A1A1A' : '#F5F5F5',
    blue: '#0095F6',
    onBlue: '#FFFFFF',
    greyButton: theme.isDark ? '#262626' : '#EFEFEF',
    skeleton: theme.isDark ? '#1A1A1A' : '#EFEFEF',
    danger: '#ED4956',
    dangerSoft: theme.isDark ? 'rgba(237, 73, 86, 0.2)' : 'rgba(237, 73, 86, 0.1)',
  };
}
