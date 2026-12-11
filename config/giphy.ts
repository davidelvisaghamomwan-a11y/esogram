/**
 * The colour and size tokens the GIPHY design fixes.
 *
 * They sit here, not in `lib/theme.tsx`, because the picker keeps the same
 * white look in light and dark mode, like Instagram does.
 */
export const GIPHY_COLORS = {
  background: '#FFFFFF',
  editorBackground: '#000000',
  searchBg: '#F2F2F2',
  text: '#000000',
  muted: '#737373',
  selected: '#0095F6',
  trendingBg: '#FF6B00',
  badgeBg: '#000000',
  stickerBg: 'transparent',
} as const;

export const GIPHY_SIZES = {
  sheetHeight: '70%',
  sheetPadding: 12,
  gridGap: 6,
  radius: 12,
  stickerHeight: 120,
  dmHeight: 180,
  liveCommentSize: 80,
  chipGap: 8,
} as const;

export const GIPHY_CREDIT = 'GIPHY';
