/**
 * Media picker palette and measurements.
 *
 * The brief fixes two looks:
 *   Story / Reel -> black background, white text, #0095F6 check and Next.
 *   Post         -> white background, black text, same blue.
 *
 * Every picker screen and component reads these tokens, never a local hex, so
 * the three pickers share one look and one change updates all of them.
 */
import type { PickerKind } from './mediaPickerData';

export type PickerTokens = {
  background: string;
  /** Preview letterbox. Always black. */
  previewBackground: string;
  text: string;
  muted: string;
  border: string;
  surface: string;
  /** Header / tab bar / bottom bar. Same as background here. */
  bar: string;
  /** Inactive tab label. */
  tabInactive: string;
  dark: boolean;
};

export const PICKER_BLUE = '#0095F6';

export const PICKER_TOKENS: Record<PickerKind, PickerTokens> = {
  story: {
    background: '#000000',
    previewBackground: '#000000',
    text: '#FFFFFF',
    muted: '#737373',
    border: '#262626',
    surface: '#121212',
    bar: '#000000',
    tabInactive: '#737373',
    dark: true,
  },
  reel: {
    background: '#000000',
    previewBackground: '#000000',
    text: '#FFFFFF',
    muted: '#737373',
    border: '#262626',
    surface: '#121212',
    bar: '#000000',
    tabInactive: '#737373',
    dark: true,
  },
  post: {
    background: '#FFFFFF',
    previewBackground: '#000000',
    text: '#000000',
    muted: '#737373',
    border: '#DBDBDB',
    surface: '#FAFAFA',
    bar: '#FFFFFF',
    tabInactive: '#737373',
    dark: false,
  },
};

/** Layout numbers from the brief, in density-independent pixels. */
export const PICKER_LAYOUT = {
  header: 50,
  tabs: 40,
  albums: 44,
  gridGap: 1,
  /** Selected check / order badge. */
  check: 22,
  /** Share of the screen the preview may take. */
  previewShare: 0.5,
  bottomBar: 64,
} as const;
