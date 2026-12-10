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

const photo = (seed: string) =>
  `https://picsum.photos/seed/${encodeURIComponent(seed)}/240/240`;

const seed = (
  input: Omit<SuggestedUser, 'id' | 'avatarUrl' | 'isFollowing' | 'isRequested' | 'mutualNames' | 'mutualCount' | 'followersCount' | 'isVerified' | 'isPrivate' | 'followsYou' | 'bio'> & {
    id?: string;
    avatarUrl?: string;
    mutualNames?: string[];
    mutualCount?: number;
    followersCount?: number;
    isVerified?: boolean;
    isPrivate?: boolean;
    followsYou?: boolean;
    bio?: string;
  }
): SuggestedUser => ({
  id: input.id ?? `suggested-${input.username}`,
  username: input.username,
  name: input.name,
  avatarUrl: input.avatarUrl ?? photo(`avatar-${input.username}`),
  isVerified: input.isVerified ?? false,
  reason: input.reason,
  mutualNames: input.mutualNames ?? [],
  mutualCount: input.mutualCount ?? 0,
  followersCount: input.followersCount ?? 0,
  isFollowing: false,
  isRequested: false,
  category: input.category,
  bio: input.bio ?? '',
  isPrivate: input.isPrivate ?? false,
  followsYou: input.followsYou ?? false,
  city: input.city,
  country: input.country,
  nearby: input.nearby,
  reasonOverride: input.reasonOverride,
});

export const SUGGESTED_SEEDS: SuggestedUser[] = [
  seed({
    username: 'theo_wanders',
    name: 'Theo Martins',
    reason: 'mutual',
    mutualNames: ['jordan_hikes'],
    mutualCount: 1,
    followersCount: 18400,
    category: 'Travel',
    isPrivate: true,
    bio: 'Slow travel, long walks, small towns.',
    country: 'Portugal',
  }),
  seed({
    username: 'nora_shoots',
    name: 'Nora Silva',
    reason: 'similar',
    mutualNames: ['maya.films'],
    mutualCount: 1,
    followersCount: 42100,
    category: 'Artist',
    bio: 'Portraits in natural light.',
    country: 'Portugal',
  }),
  seed({
    username: 'kai_eats',
    name: 'Kai Nakamura',
    reason: 'contacts',
    followersCount: 8900,
    category: 'Creator',
    bio: 'One bowl at a time.',
    city: 'Lisbon',
    country: 'Portugal',
  }),
  seed({
    username: 'elena.roams',
    name: 'Elena Ricci',
    reason: 'popular',
    followersCount: 128000,
    isVerified: true,
    category: 'Travel',
    bio: 'Naples-born. Train windows and old streets.',
    city: 'Naples',
    country: 'Italy',
    nearby: true,
    reasonOverride: 'Lives near you · Naples',
  }),
  seed({
    username: 'marco.naples',
    name: 'Marco Esposito',
    reason: 'popular',
    followersCount: 96700,
    category: 'Travel',
    bio: 'Weekend walks on the Amalfi coast.',
    city: 'Naples',
    country: 'Italy',
    nearby: true,
    reasonOverride: 'Lives near you · Naples',
  }),
  seed({
    username: 'sofia.paints',
    name: 'Sofia Conti',
    reason: 'new',
    followersCount: 642,
    category: 'Artist',
    bio: 'New here. Watercolour and quiet mornings.',
    city: 'Florence',
    country: 'Italy',
    mutualNames: ['maya.films'],
    mutualCount: 1,
  }),
  seed({
    username: 'liam.frames',
    name: 'Liam Carter',
    reason: 'similar',
    followersCount: 23800,
    category: 'Photography',
    bio: '35mm street frames. Lisbon based.',
    mutualNames: ['maya.films', 'nora_shoots'],
    mutualCount: 2,
    country: 'Portugal',
  }),
  seed({
    username: 'aria.kitchen',
    name: 'Aria Bianchi',
    reason: 'mutual',
    mutualNames: ['lina_bakes'],
    mutualCount: 1,
    followersCount: 31200,
    category: 'Food',
    bio: 'Pasta, market days and a very small kitchen.',
    city: 'Bologna',
    country: 'Italy',
  }),
  seed({
    username: 'noah.runs',
    name: 'Noah Bennett',
    reason: 'contacts',
    followersCount: 12400,
    category: 'Fitness',
    bio: 'Morning miles and race-day nerves.',
    city: 'Lisbon',
    country: 'Portugal',
  }),
  seed({
    username: 'zara.styles',
    name: 'Zara Haddad',
    reason: 'popular',
    followersCount: 214000,
    isVerified: true,
    category: 'Fashion',
    bio: 'Thrift finds, tailoring and colour.',
    city: 'Milan',
    country: 'Italy',
  }),
  seed({
    username: 'yuki.tokyo',
    name: 'Yuki Sato',
    reason: 'mutual',
    mutualNames: ['maya.films', 'jordan_hikes'],
    mutualCount: 12,
    followersCount: 187000,
    isVerified: true,
    category: 'Travel',
    bio: 'Tokyo alleys, mountain trains, film cameras.',
    city: 'Tokyo',
    country: 'Japan',
  }),
  seed({
    username: 'ines.lisbon',
    name: 'Inês Ferreira',
    reason: 'similar',
    followersCount: 15800,
    category: 'Travel',
    bio: 'Tram 28 at sunrise. Lisbon is a habit.',
    mutualNames: ['jordan_hikes'],
    mutualCount: 1,
    city: 'Lisbon',
    country: 'Portugal',
  }),
  seed({
    username: 'omar.music',
    name: 'Omar Nasser',
    reason: 'popular',
    followersCount: 74200,
    isVerified: true,
    category: 'Music',
    bio: 'Bedroom producer. New EP on Friday.',
    city: 'Beirut',
    country: 'Lebanon',
  }),
  seed({
    username: 'priya.creates',
    name: 'Priya Shah',
    reason: 'new',
    followersCount: 914,
    category: 'Creator',
    bio: 'Sketchbook tours and studio corners.',
    city: 'London',
    country: 'United Kingdom',
  }),
  seed({
    username: 'diego.skate',
    name: 'Diego Alvarez',
    reason: 'mutual',
    mutualNames: ['jordan_hikes'],
    mutualCount: 1,
    followersCount: 22600,
    category: 'Creator',
    bio: 'Skate spots and city loops.',
    followsYou: true,
    city: 'Barcelona',
    country: 'Spain',
  }),
  seed({
    username: 'hana.ceramics',
    name: 'Hana Mori',
    reason: 'contacts',
    followersCount: 4600,
    category: 'Artist',
    bio: 'Clay, glaze and slow afternoons.',
    city: 'Kyoto',
    country: 'Japan',
  }),
  seed({
    username: 'luca.photo',
    name: 'Luca Romano',
    reason: 'mutual',
    mutualNames: ['maya.films'],
    mutualCount: 1,
    followersCount: 33800,
    category: 'Photography',
    bio: 'Available light. No flash.',
    city: 'Rome',
    country: 'Italy',
  }),
  seed({
    username: 'freya.fjords',
    name: 'Freya Larsen',
    reason: 'popular',
    followersCount: 156000,
    isVerified: true,
    category: 'Travel',
    bio: 'Cold water, long roads, northern light.',
    city: 'Bergen',
    country: 'Norway',
  }),
  seed({
    username: 'mateo.moto',
    name: 'Mateo Silva',
    reason: 'new',
    followersCount: 1280,
    category: 'Creator',
    bio: 'Two wheels and a camera.',
    city: 'Porto',
    country: 'Portugal',
  }),
  seed({
    username: 'amara.art',
    name: 'Amara Okafor',
    reason: 'mutual',
    mutualNames: ['maya.films', 'nora_shoots'],
    mutualCount: 3,
    followersCount: 58200,
    category: 'Artist',
    bio: 'Large canvases and louder colour.',
    city: 'Lagos',
    country: 'Nigeria',
  }),
];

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
