/**
 * Settings palette.
 *
 * The brief fixes the Settings colours, so this file owns them instead of the
 * global theme:
 *   page #F2F2F2, row #FFFFFF, text #000000, secondary #737373,
 *   destructive #FF3040, toggle on #0095F6, border #DBDBDB.
 *
 * Dark mode keeps the same layout with Instagram's dark values. Every settings
 * screen takes colours from `useSettingsPalette()`, never from a local hex.
 */
import { useTheme } from '@/lib/theme';

export type SettingsPalette = {
  /** Page behind the groups. */
  background: string;
  /** A group of rows. */
  row: string;
  /** Row title. */
  text: string;
  /** Subtitle, section title, chevron. */
  secondary: string;
  /** Log out, delete, unblock. */
  danger: string;
  /** Toggle on, links, links in a row. */
  accent: string;
  /** Hairline between rows and around a group. */
  border: string;
  /** The 28-pixel circle behind a row icon. */
  iconBackground: string;
  /** Row background while a finger is down. */
  pressed: string;
  /** Text field fill. */
  input: string;
  /** Small pill background: "New", "On". */
  pill: string;
};

const LIGHT: SettingsPalette = {
  background: '#F2F2F2',
  row: 'rgba(255, 255, 255, 0.8)',
  text: '#000000',
  secondary: '#737373',
  danger: '#FF3040',
  accent: '#0095F6',
  border: '#DBDBDB',
  iconBackground: '#EFEFEF',
  pressed: '#F2F2F2',
  input: 'rgba(255, 255, 255, 0.8)',
  pill: '#EFEFEF',
};

const DARK: SettingsPalette = {
  background: '#000000',
  row: 'rgba(18, 18, 18, 0.8)',
  text: '#F5F5F5',
  secondary: '#A8A8A8',
  danger: '#FF453A',
  accent: '#0095F6',
  border: '#262626',
  iconBackground: '#1C1C1C',
  pressed: '#1C1C1C',
  input: 'rgba(18, 18, 18, 0.8)',
  pill: '#262626',
};

export function useSettingsPalette(): SettingsPalette {
  const { isDark } = useTheme();
  return isDark ? DARK : LIGHT;
}
