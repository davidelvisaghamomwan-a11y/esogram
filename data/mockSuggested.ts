/**
 * Suggested / Discover People data.
 *
 * The Worker has no suggestion endpoint yet, so this file is the local graph:
 *  - `SUGGESTED_SEEDS` is the 20-row page the screens read.
 *  - `reasonLabel()` is the one place that turns `reason` into Instagram copy.
 *  - `SUGGESTED_PROFILE_CATEGORY` keeps the profile section relevant: a Travel
 *    profile suggests Travel accounts, an Artist profile suggests artists.
 *  - `toProfileUser()` adds new seed accounts to `profileStore`, so a tap on
 *    Follow or on the handle opens a real profile instead of a dead end.
 *
 * Every reason follows the brief:
 *   mutual   -> Followed by john + 11 others.
 *   contacts -> From your contacts.
 *   similar  -> Because you like Travel.
 *   new      -> New to Instagram.
 *   popular  -> Popular in Italy / Lives near you · Naples.
 *   follows you takes priority over all of them.
 */
import type { ProfileUser } from '@/lib/profileData';

export type SuggestedReason = 'mutual' | 'contacts' | 'similar' | 'new' | 'popular';

export type SuggestedCategory =
  | 'Creator'
  | 'Artist'
  | 'Travel'
  | 'Food'
  | 'Fitness'
  | 'Fashion'
  | 'Music'
  | 'Photography';

export type SuggestedUser = {
  id: string;
  username: string;
  name: string;
  avatarUrl: string;
  isVerified: boolean;
  reason: SuggestedReason;
  mutualNames: string[];
  mutualCount: number;
  followersCount: number;
  isFollowing: boolean;
  isRequested: boolean;
  category: SuggestedCategory;
  /** Extra row facts. */
  bio: string;
  isPrivate: boolean;
  followsYou: boolean;
  city?: string;
  country?: string;
  nearby?: boolean;
  /** Exact copy when the reason needs a place name. */
  reasonOverride?: string;
};

export type SuggestedTab =
  | 'all'
  | 'mutual'
  | 'new'
  | 'popular'
  | 'nearby'
  | 'creators'
  | 'artists';

export const SUGGESTED_TABS: { id: SuggestedTab; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'mutual', label: 'Mutual' },
  { id: 'new', label: 'New' },
  { id: 'popular', label: 'Popular' },
  { id: 'nearby', label: 'Near You' },
  { id: 'creators', label: 'Creators' },
  { id: 'artists', label: 'Artists' },
];

export const SUGGESTED_LIMIT = 20;
export const SUGGESTED_PAGE_SIZE = 10;
export const SUGGESTED_DISMISS_DAYS = 30;

/** No rows: the app shows only accounts that exist on the API. */
export const SUGGESTED_SEEDS: SuggestedUser[] = [];

/** The profile section uses the same category as the profile it sits under. */
export const SUGGESTED_PROFILE_CATEGORY: Record<string, SuggestedCategory> = {
  alex_travels: 'Travel',
  jordan_hikes: 'Travel',
  theo_wanders: 'Travel',
  sam_surfs: 'Travel',
  'maya.films': 'Artist',
  nora_shoots: 'Artist',
  lina_bakes: 'Food',
  kai_eats: 'Food',
  'elena.roams': 'Travel',
  'marco.naples': 'Travel',
  'sofia.paints': 'Artist',
  'liam.frames': 'Photography',
  'aria.kitchen': 'Food',
  'noah.runs': 'Fitness',
  'zara.styles': 'Fashion',
  'yuki.tokyo': 'Travel',
  'ines.lisbon': 'Travel',
  'omar.music': 'Music',
  'priya.creates': 'Creator',
  'diego.skate': 'Creator',
  'hana.ceramics': 'Artist',
  'luca.photo': 'Photography',
  'freya.fjords': 'Travel',
  'mateo.moto': 'Creator',
  'amara.art': 'Artist',
};

export function categoryForProfile(username: string | undefined): SuggestedCategory {
  if (!username) return 'Travel';
  return SUGGESTED_PROFILE_CATEGORY[username] ?? 'Travel';
}

export function compactSuggestedCount(value: number): string {
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(value % 1_000_000 === 0 ? 0 : 1)}M`;
  }
  if (value >= 1_000) {
    return `${(value / 1_000).toFixed(value % 1_000 === 0 ? 0 : 1)}K`;
  }
  return `${value}`;
}

/** "Followed by john + 11 others", "Because you like Travel", "Follows you". */
export function reasonLabel(user: SuggestedUser): string {
  if (user.followsYou) return 'Follows you';
  if (user.reasonOverride) return user.reasonOverride;
  if (user.reason === 'mutual') {
    const first = user.mutualNames[0];
    if (!first) return 'Followed by people you follow';
    const others = Math.max(user.mutualCount - 1, 0);
    return `Followed by ${first}${others > 0 ? ` + ${others} other${others === 1 ? '' : 's'}` : ''}`;
  }
  if (user.reason === 'contacts') return 'From your contacts';
  if (user.reason === 'similar') {
    const interest: Record<SuggestedCategory, string> = {
      Artist: 'art',
      Travel: 'Travel',
      Photography: 'photography',
      Food: 'food',
      Fashion: 'fashion',
      Music: 'music',
      Fitness: 'fitness',
      Creator: 'creator content',
    };
    return `Because you like ${interest[user.category]}`;
  }
  if (user.reason === 'new') return 'New to Instagram';
  return user.country ? `Popular in ${user.country}` : 'Popular creator';
}

export function categoryLabel(user: SuggestedUser): string {
  if (user.category === 'Travel') return 'Travel Creator';
  if (user.category === 'Creator') return 'Creator';
  return user.category;
}

export function matchesSuggestedTab(user: SuggestedUser, tab: SuggestedTab): boolean {
  if (tab === 'all') return true;
  if (tab === 'mutual') return user.mutualCount > 0;
  if (tab === 'new') return user.reason === 'new';
  if (tab === 'popular') return user.reason === 'popular';
  if (tab === 'nearby') return Boolean(user.nearby);
  if (tab === 'creators') return user.category === 'Creator';
  if (tab === 'artists') return user.category === 'Artist';
  return true;
}

export function toProfileUser(user: SuggestedUser): ProfileUser {
  return {
    id: user.id.replace(/^suggested-/, 'u-'),
    username: user.username,
    displayName: user.name,
    avatar: user.avatarUrl,
    bio: user.bio,
    website: null,
    pronouns: '',
    gender: '',
    isPrivate: user.isPrivate,
    isVerified: user.isVerified,
    links: [],
  };
}

/** A contact picker needs only these facts; no device permission is requested. */
export type SuggestedContact = {
  id: string;
  name: string;
  phone: string;
  username?: string;
  invited?: boolean;
};

export const SUGGESTED_CONTACTS: SuggestedContact[] = [
  { id: 'c-1', name: 'Ana Martins', phone: '+351 912 000 111', username: 'ana.martins' },
  { id: 'c-2', name: 'Ben Okafor', phone: '+44 7700 900 321', username: 'ben.okafor' },
  { id: 'c-3', name: 'Carla Silva', phone: '+351 913 000 222', username: 'carla.silva' },
  { id: 'c-4', name: 'Dev Patel', phone: '+44 7700 900 654', invited: true },
  { id: 'c-5', name: 'Eva Rossi', phone: '+39 320 000 333', username: 'eva.rossi' },
  { id: 'c-6', name: 'Farah Nasser', phone: '+961 3 000 444', invited: true },
];

/** Fisher–Yates shuffle for pull-to-refresh. Returns a new array. */
export function shuffleSuggested<T>(rows: T[]): T[] {
  const next = [...rows];
  for (let index = next.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1));
    [next[index], next[swap]] = [next[swap], next[index]];
  }
  return next;
}
