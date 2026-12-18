export const esogramMediaTheme = {
  colors: {
    background: '#08070D',
    surface: '#15121E',
    surfaceRaised: '#211B2D',
    border: '#30283D',
    text: '#FFFFFF',
    muted: '#A49AAF',
    violet: '#8B3DFF',
    magenta: '#E33DBB',
    accent: '#A855F7',
    track: '#342B43',
    success: '#35C98A',
  },
  radius: { sm: 10, md: 16, lg: 24, pill: 999 },
  spacing: { xs: 6, sm: 10, md: 16, lg: 22, xl: 30 },
} as const;

export type EsogramMediaTheme = typeof esogramMediaTheme;
