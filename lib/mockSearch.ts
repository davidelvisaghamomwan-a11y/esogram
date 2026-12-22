/**
 * Search data and the one matching function.
 *
 * The app has no search Worker route yet, so the index is built on the device
 * from the accounts, posts and reels the store already holds, plus the tag and
 * place seeds below. That keeps search honest: every row opens a real screen.
 *
 * `buildSearchResults` is pure, so the live search and the fixed-query results
 * page share one answer and one sort. Tabs only decide what is shown, never
 * what is fetched.
 */
import type { MediaSource } from '@/lib/feed';
import type { ProfilePost, ProfileReel } from '@/lib/profileData';

export type SearchTab = 'top' | 'accounts' | 'audio' | 'tags' | 'places';

export const SEARCH_TABS: { id: SearchTab; label: string }[] = [
  { id: 'top', label: 'Top' },
  { id: 'accounts', label: 'Accounts' },
  { id: 'audio', label: 'Audio' },
  { id: 'tags', label: 'Tags' },
  { id: 'places', label: 'Places' },
];

export type SearchSort = 'relevance' | 'recent' | 'liked';
export type SearchType = 'all' | 'posts' | 'reels' | 'users';

export const SEARCH_SORTS: { id: SearchSort; label: string; body: string }[] = [
  { id: 'relevance', label: 'Relevance', body: 'Closest match first.' },
  { id: 'recent', label: 'Recent', body: 'Newest posts and reels first.' },
  { id: 'liked', label: 'Most liked', body: 'Most liked posts and reels first.' },
];

export const SEARCH_TYPES: { id: SearchType; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'posts', label: 'Posts' },
  { id: 'reels', label: 'Reels' },
  { id: 'users', label: 'Users' },
];

export type SearchUser = {
  username: string;
  displayName: string;
  avatar: MediaSource;
  verified: boolean;
  followers: number;
  bio: string;
};

export type SearchTag = { tag: string; posts: number };
export type SearchPlace = { id: string; name: string; city: string; posts: number };
export type SearchAudio = {
  id: string;
  name: string;
  artist: string;
  reels: number;
  cover?: MediaSource;
};
export type SearchPost = {
  id: string;
  kind: 'post' | 'reel';
  image: MediaSource;
  username: string;
  caption: string;
  likes: number;
  createdAt: string;
  locationName: string;
};

export type SearchResults = {
  users: SearchUser[];
  tags: SearchTag[];
  places: SearchPlace[];
  audio: SearchAudio[];
  posts: SearchPost[];
};

export const EMPTY_SEARCH_RESULTS: SearchResults = {
  users: [],
  tags: [],
  places: [],
  audio: [],
  posts: [],
};

/** The place ids the explore location screen already knows. */
export const SEARCH_PLACES: { id: string; name: string; city: string }[] = [
  { id: 'kyoto', name: 'Kyoto', city: 'Japan' },
  { id: 'lisbon', name: 'Lisbon', city: 'Portugal' },
  { id: 'algarve', name: 'Algarve', city: 'Portugal' },
  { id: 'madeira', name: 'Madeira', city: 'Portugal' },
  { id: 'evora', name: 'Évora', city: 'Portugal' },
  { id: 'paris', name: 'Paris', city: 'France' },
  { id: 'napoli', name: 'Naples', city: 'Italy' },
  { id: 'rome', name: 'Rome', city: 'Italy' },
  { id: 'milan', name: 'Milan', city: 'Italy' },
  { id: 'new-york', name: 'New York', city: 'USA' },
];

/** Tags that appear in captions often enough to count as trending. */
export const SEED_TAGS = [
  'travel',
  'photography',
  'kyoto',
  'japan',
  'film',
  'food',
  'roadtrip',
  'slowliving',
  'bakery',
  'mountains',
];

export type SearchInput = {
  query: string;
  users: Record<
    string,
    { username: string; displayName: string; avatar: MediaSource; isVerified: boolean; bio: string }
  >;
  posts: ProfilePost[];
  reels: ProfileReel[];
  /** username -> accounts they follow, for follower counts. */
  following: Record<string, string[]>;
  sort?: SearchSort;
  type?: SearchType;
};

function followersOf(following: Record<string, string[]>, username: string): number {
  return Object.keys(following).filter((handle) => (following[handle] ?? []).includes(username))
    .length;
}

function normalise(value: string): string {
  return value.trim().toLowerCase().replace(/^#/, '');
}

/** 0 for a prefix hit, 1 for a word hit, 2 for a loose hit. */
export function matchRank(haystack: string, needle: string): number | null {
  const value = haystack.toLowerCase();
  if (value === needle) return 0;
  if (value.startsWith(needle)) return 0;
  const at = value.indexOf(needle);
  if (at === 0) return 0;
  if (at > 0) return value[at - 1] === ' ' || value[at - 1] === '#' ? 1 : 2;
  return null;
}

/** Every tag on a post or reel, from the field and from the caption. */
function tagsOf(text: string, hashtags: string[] = []): string[] {
  const fromCaption = Array.from(text.matchAll(/#([a-zA-Z0-9_]+)/g)).map((match) =>
    match[1].toLowerCase()
  );
  return Array.from(new Set([...hashtags.map((tag) => tag.toLowerCase()), ...fromCaption]));
}

export function buildSearchResults(input: SearchInput): SearchResults {
  const needle = normalise(input.query);
  if (!needle) return EMPTY_SEARCH_RESULTS;

  const sort = input.sort ?? 'relevance';
  const type = input.type ?? 'all';

  const users: (SearchUser & { rank: number })[] = [];
  if (type === 'all' || type === 'users') {
    for (const user of Object.values(input.users)) {
      const rank = [user.username, user.displayName, user.bio]
        .map((field) => matchRank(field, needle))
        .filter((value): value is number => value !== null)
        .sort((a, b) => a - b)[0];
      if (rank === undefined) continue;
      users.push({
        username: user.username,
        displayName: user.displayName,
        avatar: user.avatar,
        verified: user.isVerified,
        followers: followersOf(input.following, user.username),
        bio: user.bio,
        rank,
      });
    }
  }

  // Posts and reels, as one list. A reel can carry a location on the reel only.
  const posts: (SearchPost & { rank: number })[] = [];
  if (type === 'all' || type === 'posts' || type === 'reels') {
    for (const post of input.posts) {
      if (type === 'reels') continue;
      const tags = tagsOf(post.caption, post.hashtags);
      const fields = [post.caption, post.username, post.locationName, ...tags];
      const rank = Math.min(
        ...fields
          .map((field) => matchRank(field, needle))
          .filter((value): value is number => value !== null),
        Infinity
      );
      if (!Number.isFinite(rank)) continue;
      posts.push({
        id: post.id,
        kind: 'post',
        image: post.image,
        username: post.username,
        caption: post.caption,
        likes: post.likes,
        createdAt: post.createdAt,
        locationName: post.locationName,
        rank,
      });
    }
    for (const reel of input.reels) {
      if (type === 'posts') continue;
      const tags = tagsOf(reel.caption);
      const fields = [reel.caption, reel.username, reel.audioName, reel.location ?? '', ...tags];
      const rank = Math.min(
        ...fields
          .map((field) => matchRank(field, needle))
          .filter((value): value is number => value !== null),
        Infinity
      );
      if (!Number.isFinite(rank)) continue;
      posts.push({
        id: reel.id,
        kind: 'reel',
        image: reel.image,
        username: reel.username,
        caption: reel.caption,
        likes: reel.likes,
        createdAt: reel.createdAt ?? '',
        locationName: reel.location ?? '',
        rank,
      });
    }
  }

  // Tags: the seed list plus every tag the visible posts carry.
  const tagCounts = new Map<string, number>();
  for (const tag of SEED_TAGS) tagCounts.set(tag, 0);
  for (const post of input.posts) {
    for (const tag of tagsOf(post.caption, post.hashtags)) {
      tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
    }
  }
  for (const reel of input.reels) {
    for (const tag of tagsOf(reel.caption)) {
      tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
    }
  }
  const tags: (SearchTag & { rank: number })[] = [];
  for (const [tag, count] of tagCounts) {
    const rank = matchRank(tag, needle);
    if (rank === null) continue;
    tags.push({ tag, posts: count, rank });
  }
  tags.sort((a, b) => a.rank - b.rank || b.posts - a.posts);

  // Places: the seeded ids, counted from real posts.
  const places: (SearchPlace & { rank: number })[] = [];
  for (const place of SEARCH_PLACES) {
    const rank = Math.min(
      ...[`${place.name}`, place.city, `${place.name}, ${place.city}`]
        .map((field) => matchRank(field, needle))
        .filter((value): value is number => value !== null),
      Infinity
    );
    if (!Number.isFinite(rank)) continue;
    const postsHere = input.posts.filter((post) => post.locationId === place.id).length;
    const reelsHere = input.reels.filter(
      (reel) => (reel.location ?? '').toLowerCase().startsWith(place.name.toLowerCase())
    ).length;
    places.push({ ...place, posts: postsHere + reelsHere, rank });
  }
  places.sort((a, b) => a.rank - b.rank || b.posts - a.posts);

  // Audio: one row per sound, with the first reel as the cover.
  const audioMap = new Map<string, SearchAudio>();
  for (const reel of input.reels) {
    const [name, artist] = reel.audioName.split('·').map((part) => part.trim());
    const current = audioMap.get(reel.audioId);
    if (current) {
      current.reels += 1;
      continue;
    }
    audioMap.set(reel.audioId, {
      id: reel.audioId,
      name: name || reel.audioName,
      artist: artist || reel.username,
      reels: 1,
      cover: reel.image,
    });
  }
  const audio: (SearchAudio & { rank: number })[] = [];
  for (const item of audioMap.values()) {
    const rank = matchRank(`${item.name} ${item.artist}`, needle);
    if (rank === null) continue;
    audio.push({ ...item, rank });
  }
  audio.sort((a, b) => a.rank - b.rank || b.reels - a.reels);

  const byRelevance = (a: { rank: number; likes?: number }, b: { rank: number; likes?: number }) =>
    a.rank - b.rank || (b.likes ?? 0) - (a.likes ?? 0);
  const byRecent = (a: SearchPost, b: SearchPost) =>
    new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  const byLiked = (a: SearchPost, b: SearchPost) => b.likes - a.likes;

  users.sort((a, b) => a.rank - b.rank || b.followers - a.followers);
  posts.sort(
    sort === 'recent' ? byRecent : sort === 'liked' ? byLiked : byRelevance
  );

  return {
    users: users.map(({ rank: _rank, ...user }) => user),
    tags: tags.map(({ rank: _rank, ...tag }) => tag),
    places: places.map(({ rank: _rank, ...place }) => place),
    audio: audio.map(({ rank: _rank, ...item }) => item),
    posts: posts.map(({ rank: _rank, ...post }) => post),
  };
}

export function hasResults(results: SearchResults): boolean {
  return (
    results.users.length > 0 ||
    results.tags.length > 0 ||
    results.places.length > 0 ||
    results.audio.length > 0 ||
    results.posts.length > 0
  );
}

/** "12.4K posts" — Instagram's short form. */
export function shortCount(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 10_000) return `${Math.round(value / 1000)}K`;
  if (value >= 1_000) return `${(value / 1000).toFixed(1)}K`;
  return String(value);
}

/** A readable date for a place or trending header, not used as a timestamp. */
export function formatSearchDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/** The four recent searches a first install starts with. */
export const SEED_SEARCH_HISTORY: string[] = [];

/** The https link the Share button copies. */
export function searchLink(query: string): string {
  return `https://esogram.com/search/${encodeURIComponent(query)}`;
}
