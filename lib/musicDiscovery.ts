/** Audius genres and catalogue searches for styles across regions. */
export const MUSIC_CATEGORIES = [
  { label: 'Trending', mode: 'trending', value: '' },
  { label: 'Pop', mode: 'trending', value: 'Pop' },
  { label: 'Hip-hop', mode: 'trending', value: 'Hip-Hop/Rap' },
  { label: 'Latin', mode: 'trending', value: 'Latin' },
  { label: 'R&B / Soul', mode: 'trending', value: 'R&B/Soul' },
  { label: 'Electronic', mode: 'trending', value: 'Electronic' },
  { label: 'Reggae', mode: 'trending', value: 'Reggae' },
  { label: 'Rock', mode: 'trending', value: 'Rock' },
  { label: 'Jazz', mode: 'trending', value: 'Jazz' },
  { label: 'Classical', mode: 'trending', value: 'Classical' },
  { label: 'Country', mode: 'trending', value: 'Country' },
  { label: 'World', mode: 'trending', value: 'World' },
  { label: 'K-pop', mode: 'search', value: 'K-pop' },
  { label: 'Bollywood', mode: 'search', value: 'Bollywood' },
  { label: 'Arabic', mode: 'search', value: 'Arabic' },
  { label: 'Gospel', mode: 'search', value: 'Gospel' },
  { label: 'Afrobeat', mode: 'search', value: 'Afrobeat' },
  { label: 'Afrobeats', mode: 'search', value: 'Afrobeats' },
  { label: 'Afro fusion', mode: 'search', value: 'Afro fusion' },
  { label: 'Amapiano', mode: 'trending', value: 'Amapiano' },
] as const;

export type MusicCategory = (typeof MUSIC_CATEGORIES)[number];
