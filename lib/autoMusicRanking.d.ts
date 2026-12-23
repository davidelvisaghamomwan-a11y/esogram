export type AutoMusicContext = {
  userId: string;
  mediaType: 'image' | 'video';
  durationSec: number;
  dominantMood?: string;
  tags?: string[];
  locale: string;
  recentAudioIds?: string[];
  recentArtists?: string[];
  affinityAudioIds?: string[];
  affinityArtists?: string[];
};

export type AutoMusicCandidate = {
  id: string;
  title: string;
  artist: string;
  durationSec: number;
  tags?: string[];
  dominantMood?: string;
  postsCount?: number;
  playCount?: number;
};

export type AutoMusicResult<T> = {
  primaryTrack: T | null;
  alternatives: T[];
  reasonTag: 'no_match' | 'limited_catalog' | 'mood_match' | 'affinity' | 'creator_trend' | 'exploration';
  confidence: number;
};

export const AUTO_MUSIC_HISTORY_LIMIT: number;
export const AUTO_MUSIC_TTL_MS: number;
export function rankAutoMusic<T extends AutoMusicCandidate>(tracks: T[], context: AutoMusicContext, dismissed?: { id: string; artist: string }[]): AutoMusicResult<T>;
