/**
 * Automatic music for a new edit.
 *
 * Rule order:
 *   1. preference: a song the user used recently or saved/liked before;
 *   2. country: trending music for the user's region/locale;
 *   3. global: worldwide trending music.
 *
 * A track remembered from an earlier edit wins first (preference-recent), then
 * the newest saved/liked track (preference-saved). With no user history the
 * device region picks a regional category, so two users in different countries
 * can get different first songs. When the region has no category, or the
 * category returns nothing, the global trending list decides.
 */
import type { AudioTrack } from './globalMusic';

export type AutoMusicRule = 'preference-recent' | 'preference-saved' | 'country-trending' | 'global-trending';

export type AutoMusicCategory = {
  mode: 'trending' | 'search';
  value: string;
  label: string;
};

export type AutoMusicPick = { track: AudioTrack; rule: AutoMusicRule };

const regionGroups: { regions: string[]; category: AutoMusicCategory }[] = [
  { regions: ['NG', 'GH', 'KE', 'ZA', 'TZ', 'UG', 'CM', 'CI', 'SN'], category: { mode: 'search', value: 'Afrobeats', label: 'Afrobeats' } },
  { regions: ['BR', 'MX', 'AR', 'CO', 'CL', 'PE', 'VE', 'EC', 'ES', 'PT'], category: { mode: 'trending', value: 'Latin', label: 'Latin' } },
  { regions: ['KR'], category: { mode: 'search', value: 'K-pop', label: 'K-pop' } },
  { regions: ['IN', 'PK', 'BD', 'LK', 'NP'], category: { mode: 'search', value: 'Bollywood', label: 'Bollywood' } },
  { regions: ['AE', 'SA', 'EG', 'MA', 'DZ', 'TN', 'QA', 'KW', 'OM', 'JO', 'LB', 'IQ'], category: { mode: 'search', value: 'Arabic', label: 'Arabic' } },
  { regions: ['FR', 'DE', 'IT', 'NL', 'SE', 'NO', 'DK', 'FI', 'PL', 'AT', 'CH', 'BE'], category: { mode: 'trending', value: 'Electronic', label: 'Electronic' } },
  { regions: ['US', 'CA', 'GB', 'AU', 'IE', 'NZ'], category: { mode: 'trending', value: 'Hip-Hop/Rap', label: 'Hip-Hop/Rap' } },
  { regions: ['JP', 'CN', 'TW', 'HK', 'SG', 'MY', 'ID', 'PH', 'TH', 'VN'], category: { mode: 'trending', value: 'World', label: 'World' } },
];

/** Regional music category from an ISO region code, falling back to language. */
export function musicCategoryForRegion(regionCode?: string | null, languageCode?: string | null): AutoMusicCategory {
  const region = (regionCode ?? '').trim().toUpperCase();
  const language = (languageCode ?? '').trim().toLowerCase();
  const hit = regionGroups.find((group) => group.regions.includes(region));
  if (hit) return hit.category;
  // Some phones report only a language; use it for the few clear cases.
  const byLanguage: Record<string, AutoMusicCategory> = {
    pt: { mode: 'trending', value: 'Latin', label: 'Latin' },
    es: { mode: 'trending', value: 'Latin', label: 'Latin' },
    ko: { mode: 'search', value: 'K-pop', label: 'K-pop' },
    hi: { mode: 'search', value: 'Bollywood', label: 'Bollywood' },
    ar: { mode: 'search', value: 'Arabic', label: 'Arabic' },
    fr: { mode: 'trending', value: 'Electronic', label: 'Electronic' },
    de: { mode: 'trending', value: 'Electronic', label: 'Electronic' },
  };
  return byLanguage[language] ?? { mode: 'trending', value: '', label: 'Trending' };
}

/** True when a song has enough data to become the editor's first track. */
export function isPlayableCandidate(track: AudioTrack | null | undefined): track is AudioTrack {
  return Boolean(track && track.id && track.title && (track.previewUrl || track.id));
}

/** Rule 1: the newest song the user used, then the newest saved/liked song. */
export function choosePreferenceTrack(recent: AudioTrack[], saved: AudioTrack[]): AutoMusicPick | null {
  const recentTrack = recent.find(isPlayableCandidate);
  if (recentTrack) return { track: recentTrack, rule: 'preference-recent' };
  const savedTrack = saved.find(isPlayableCandidate);
  if (savedTrack) return { track: savedTrack, rule: 'preference-saved' };
  return null;
}

/** Pick a global trending song that is not one of the user's own picks, when possible. */
export function chooseTrendingTrack(rows: AudioTrack[], rule: AutoMusicRule, skipId?: string): AutoMusicPick | null {
  const track = rows.find((item) => isPlayableCandidate(item) && item.id !== skipId)
    ?? rows.find(isPlayableCandidate);
  return track ? { track, rule } : null;
}

/** One-line description used in the code report and diagnostics. */
export function describeAutoMusicPick(pick: AutoMusicPick): string {
  const reason = pick.rule === 'preference-recent'
    ? 'user preference (last used song)'
    : pick.rule === 'preference-saved'
      ? 'user preference (saved/liked song)'
      : pick.rule === 'country-trending'
        ? 'trending in the user country/region'
        : 'global latest trending';
  return `${pick.track.title} — picked by ${reason}`;
}
