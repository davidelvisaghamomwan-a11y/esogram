/**
 * Search data layer.
 *
 * One place answers every Search question: who, which tag, which place, which
 * sound. It reads the accounts, posts and reels already on the device and adds
 * the tag and place catalogues below, so every row opens a real screen.
 *
 * The result shape is the brief's:
 *   GET /search?q=alex&type=all        → people + tags + places + audio
 *   GET /search?q=alex&type=accounts   → people only
 *
 * `buildSearchResults` is pure. The live screen and the fixed-query pages call
 * it with the same input, so a tab only decides what is drawn, never what is
 * fetched. Search is 300 ms behind the keyboard (see the screen), not here.
 *
 * The reason line ("Followed by john + 11 others", "Because you like Travel")
 * comes from `data/mockSuggested.ts`, which already owns those seeds, so the
 * two discovery surfaces cannot disagree about the same account.
 */
import {
  SUGGESTED_SEEDS,
  SUGGESTED_CONTACTS,
  type SuggestedCategory,
  type SuggestedReason,
} from '@/data/mockSuggested';
import {
  EXPLORE_LOCATIONS,
  hashtagPostCount,
  trendingAudio,
  type ExploreTile,
} from '@/lib/exploreData';
import type { MediaSource } from '@/lib/feed';
import { matchRank } from '@/lib/mockSearch';
import { MOCK_AUDIO } from '@/lib/mockAll';
import type { ProfileReel } from '@/lib/profileData';

/* -------------------------------------------------------------------------- */
/* Types                                                                      */
/* -------------------------------------------------------------------------- */

export type SearchKind = 'user' | 'tag' | 'place' | 'audio';

/** One row in Recent searches. Stored as an object, so a tap can go straight. */
export type RecentSearch = {
  /** `user:maya.films`, `tag:napoli`, `place:naples`, `audio:123`. */
  id: string;
  kind: SearchKind;
  /** Username, `#tag`, place name or song title. */
  label: string;
  /** Name, "Hashtag", city or artist. */
  subtitle: string;
  image?: string;
  username?: string;
  tag?: string;
  placeId?: string;
  audioId?: string;
  /** When it was opened. Newest first. */
  at: number;
};

export type SearchPerson = {
  id: string;
  username: string;
  name: string;
  avatar: MediaSource;
  isVerified: boolean;
  isPrivate: boolean;
  isFollowing: boolean;
  isRequested: boolean;
  followersCount: number;
  mutualNames: string[];
  mutualCount: number;
  followsYou: boolean;
  category: SuggestedCategory;
  bio?: string;
  city?: string;
  country?: string;
  /** The line under the name: "Followed by john + 11 others". */
  reason: string;
};

export type SearchTag = {
  tag: string;
  postsCount: number;
  /** Top post for the tile. Empty string draws the grey # tile. */
  image: string;
  isFollowing: boolean;
};

export type SearchPlace = {
  id: string;
  name: string;
  city: string;
  country: string;
  postsCount: number;
  image: string;
};

export type SearchAudio = {
  id: string;
  name: string;
  artist: string;
  uses: number;
  cover: string;
  /** 15-second preview. Empty string when no track matches. */
  previewUrl: string;
};

export type SearchReel = {
  id: string;
  caption: string;
  image: string;
  username: string;
  isVerified: boolean;
  views: number;
  /** The hashtags in the caption, without the #. */
  tags: string[];
};

export type SearchResults = {
  people: SearchPerson[];
  tags: SearchTag[];
  places: SearchPlace[];
  audio: SearchAudio[];
  reels: SearchReel[];
};

export const EMPTY_SEARCH_RESULTS: SearchResults = {
  people: [],
  tags: [],
  places: [],
  audio: [],
  reels: [],
};

/* -------------------------------------------------------------------------- */
/* Catalogues                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * The tag catalogue. The numbers come from `hashtagPostCount`, the same
 * counter the hashtag page uses, so #napoli reads 1.2M in both places.
 */
export const TAG_SEEDS: string[] = [
  'napoli',
  'italy',
  'travel',
  'photography',
  'streetphotography',
  'architecture',
  'food',
  'kyoto',
  'lisbon',
  'lagos',
  'art',
  'sunset',
  'slowliving',
  'bakery',
  'mountains',
  'portrait',
];

/** A stable number for a word, used where the backend would return a count. */
function hash(text: string): number {
  let value = 0;
  for (let index = 0; index < text.length; index += 1) {
    value = (value * 31 + text.charCodeAt(index)) % 100_000;
  }
  return value;
}

export function tagPostsCount(tag: string, tiles: ExploreTile[]): number {
  return hashtagPostCount(tiles, normalise(tag));
}

/** Tag rows: the seeds first, then tags that only the device's posts carry. */
export function tagCatalogue(tiles: ExploreTile[]): { tag: string; postsCount: number }[] {
  const counts = new Map<string, number>();
  for (const tile of tiles) {
    for (const tag of tile.tags) {
      const key = normalise(tag);
      if (!key) continue;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  const rows = TAG_SEEDS.map((tag) => ({ tag, postsCount: hashtagPostCount(tiles, tag) }));
  for (const [tag, local] of counts) {
    const row = rows.find((item) => item.tag === tag);
    if (row) {
      row.postsCount += local * 317;
      continue;
    }
    rows.push({ tag, postsCount: local * 317 + 4_800 });
  }
  return rows;
}

/** The image on a hashtag tile: the best post that carries the tag. */
export function tagImage(tiles: ExploreTile[], tag: string): string {
  const needle = normalise(tag);
  let best: ExploreTile | undefined;
  for (const tile of tiles) {
    const has =
      tile.tags.some((item) => normalise(item) === needle) ||
      tile.caption.toLowerCase().includes(`#${needle}`);
    if (!has) continue;
    if (!best || tile.likes > best.likes) best = tile;
  }
  return typeof best?.image === 'string' ? best.image : '';
}

/** A place image: the best post from that place, else a stable photo. */
export function placeImage(tiles: ExploreTile[], placeId: string): string {
  const row = tiles.find((tile) => tile.locationId === placeId && typeof tile.image === 'string');
  if (row && typeof row.image === 'string') return row.image;
  return `https://picsum.photos/seed/place-${encodeURIComponent(placeId)}/240/240`;
}

/** A sound cover: the first reel that uses it. */
function audioCover(reels: ProfileReel[], audioId: string): string {
  const reel = reels.find((item) => item.audioId === audioId);
  return reel && typeof reel.image === 'string' ? reel.image : '';
}

/** The 15-second preview. A real track id wins; otherwise a stable mock. */
export function audioPreviewUrl(audioId: string): string {
  const track =
    MOCK_AUDIO.find((item) => item.id === audioId) ??
    MOCK_AUDIO[hash(audioId) % Math.max(1, MOCK_AUDIO.length)];
  return track?.previewUrl ?? '';
}

/* -------------------------------------------------------------------------- */
/* People                                                                     */
/* -------------------------------------------------------------------------- */

const SEED_BY_USERNAME = new Map(SUGGESTED_SEEDS.map((seed) => [seed.username, seed]));
const CONTACT_USERNAMES = new Set(
  SUGGESTED_CONTACTS.map((contact) => contact.username).filter(
    (username): username is string => Boolean(username)
  )
);

const INTEREST: Record<SuggestedCategory, string> = {
  Artist: 'art',
  Travel: 'Travel',
  Photography: 'photography',
  Food: 'food',
  Fashion: 'fashion',
  Music: 'music',
  Fitness: 'fitness',
  Creator: 'creator content',
};

type ProfileUserLike = {
  username: string;
  displayName: string;
  avatar: MediaSource;
  isVerified: boolean;
  isPrivate: boolean;
  bio?: string;
};

export type BuildPeopleInput = {
  users: Record<string, ProfileUserLike>;
  /** username -> accounts they follow. */
  following: Record<string, string[]>;
  me: string;
  requested: string[];
  blocked: string[];
};

/** "Travel" from a bio, so a cold account still gets a sensible category. */
export function categoryFromBio(bio: string | undefined): SuggestedCategory {
  const text = (bio ?? '').toLowerCase();
  if (/art|paint|draw|sculpt|gallery/.test(text)) return 'Artist';
  if (/food|bak|cook|kitchen|recipe|coffee/.test(text)) return 'Food';
  if (/fitness|run|gym|train|yoga/.test(text)) return 'Fitness';
  if (/fashion|style|outfit|thread/.test(text)) return 'Fashion';
  if (/music|sound|song|dj|guitar/.test(text)) return 'Music';
  if (/photo|film|camera|35mm|shoot|lens/.test(text)) return 'Photography';
  if (/travel|wander|roam|surf|hike|road|nomad|city/.test(text)) return 'Travel';
  return 'Creator';
}

/** The line that explains a suggestion, from the shared seeds when present. */
function reasonFor(input: {
  username: string;
  meta?: (typeof SUGGESTED_SEEDS)[number];
  mutualNames: string[];
  followsYou: boolean;
  isContact: boolean;
  category: SuggestedCategory;
  country?: string;
}): { reason: string; kind: SuggestedReason } {
  if (input.followsYou) return { reason: 'Follows you', kind: 'mutual' };
  if (input.mutualNames.length) {
    const first = input.mutualNames[0];
    const others = Math.max(input.mutualNames.length - 1, 0);
    return {
      reason: `Followed by ${first}${others ? ` + ${others} other${others === 1 ? '' : 's'}` : ''}`,
      kind: 'mutual',
    };
  }
  if (input.isContact) return { reason: 'From your contacts', kind: 'contacts' };
  const seedReason = input.meta?.reason;
  if (seedReason === 'new') return { reason: 'New to Instagram', kind: 'new' };
  if (seedReason === 'popular') {
    return {
      reason: input.country ? `Popular in ${input.country}` : 'Popular creator',
      kind: 'popular',
    };
  }
  if (seedReason === 'similar') {
    return { reason: `Because you like ${INTEREST[input.category]}`, kind: 'similar' };
  }
  if ((input.meta?.followersCount ?? 0) >= 500_000) {
    return { reason: 'Popular creator', kind: 'popular' };
  }
  return { reason: 'Suggested for you', kind: 'similar' };
}

export function buildPeople(input: BuildPeopleInput): SearchPerson[] {
  const myFollowing = input.following[input.me] ?? [];
  const rows: SearchPerson[] = [];

  for (const user of Object.values(input.users)) {
    if (user.username === input.me) continue;
    if (input.blocked.includes(user.username)) continue;
    const meta = SEED_BY_USERNAME.get(user.username);
    // Mutual names: accounts I follow that also follow this person.
    const mutualNames = meta?.mutualNames?.length
      ? meta.mutualNames
      : myFollowing
          .filter((handle) => (input.following[handle] ?? []).includes(user.username))
          .slice(0, 3);
    const followersCount =
      meta?.followersCount ??
      Object.keys(input.following).filter((handle) =>
        (input.following[handle] ?? []).includes(user.username)
      ).length;
    const followsYou = meta?.followsYou ?? (input.following[user.username] ?? []).includes(input.me);
    const category = meta?.category ?? categoryFromBio(user.bio);
    const isContact = CONTACT_USERNAMES.has(user.username);
    const { reason } = reasonFor({
      username: user.username,
      meta,
      mutualNames,
      followsYou,
      isContact,
      category,
      country: meta?.country,
    });

    rows.push({
      id: meta?.id ?? `user-${user.username}`,
      username: user.username,
      name: user.displayName,
      avatar: user.avatar,
      isVerified: user.isVerified,
      isPrivate: user.isPrivate,
      isFollowing: myFollowing.includes(user.username),
      isRequested: input.requested.includes(user.username),
      followersCount,
      mutualNames,
      mutualCount: mutualNames.length,
      followsYou,
      category,
      bio: user.bio,
      city: meta?.city,
      country: meta?.country,
      reason,
    });
  }

  return rows.sort(
    (a, b) =>
      Number(b.isFollowing) - Number(a.isFollowing) ||
      Number(b.followsYou) - Number(a.followsYou) ||
      b.followersCount - a.followersCount
  );
}

/* -------------------------------------------------------------------------- */
/* Tags, places, audio                                                        */
/* -------------------------------------------------------------------------- */

/**
 * The line under a tag's post count.
 *
 *   "Followed by 2 people you follow"   when accounts you follow use the tag
 *   "Trending in Italy"                for the places the catalogue knows
 *   "Trending in your area"            everything else
 */
export function tagSubtitleFor(
  tag: string,
  tiles: ExploreTile[],
  following: Record<string, string[]>,
  me: string
): string {
  const needle = normalise(tag);
  const myFollowing = following[me] ?? [];
  const handles = new Set<string>();
  for (const tile of tiles) {
    const has =
      tile.tags.some((item) => normalise(item) === needle) ||
      tile.caption.toLowerCase().includes(`#${needle}`);
    if (!has) continue;
    if (myFollowing.includes(tile.username)) handles.add(tile.username);
  }
  const count = handles.size;
  if (count > 0) {
    return `Followed by ${count} ${count === 1 ? 'person' : 'people'} you follow`;
  }
  if (['napoli', 'italy', 'rome'].includes(needle)) return 'Trending in Italy';
  if (['kyoto', 'osaka', 'japan'].includes(needle)) return 'Trending in Japan';
  if (['lisbon', 'portugal', 'algarve', 'madeira', 'evora'].includes(needle)) {
    return 'Trending in Portugal';
  }
  if (['lagos'].includes(needle)) return 'Trending in Nigeria';
  return 'Trending in your area';
}

export function buildTags(tiles: ExploreTile[], followedTags: string[]): SearchTag[] {
  return tagCatalogue(tiles).map((row) => ({
    tag: row.tag,
    postsCount: row.postsCount,
    image: tagImage(tiles, row.tag),
    isFollowing: followedTags.includes(row.tag),
  }));
}

export function buildPlaces(tiles: ExploreTile[]): SearchPlace[] {
  return EXPLORE_LOCATIONS.map((place) => ({
    id: place.id,
    name: place.name,
    city: place.city,
    country: place.city,
    postsCount: place.basePosts + tiles.filter((tile) => tile.locationId === place.id).length * 41,
    image: placeImage(tiles, place.id),
  }));
}

/** Every reel on the device, as a search row: the caption says what it is. */
export function buildReels(reels: ProfileReel[]): SearchReel[] {
  return reels.map((reel) => ({
    id: reel.id,
    caption: reel.caption,
    image: reel.image,
    username: reel.username,
    isVerified: Boolean(reel.isVerified),
    views: reel.views,
    tags: Array.from(reel.caption.matchAll(/#([a-zA-Z0-9_]+)/g)).map((match) =>
      normalise(match[1])
    ),
  }));
}

export function buildAudio(reels: ProfileReel[]): SearchAudio[] {
  return trendingAudio(reels).map((item) => ({
    id: item.id,
    name: item.name,
    artist: item.artist,
    uses: item.reels,
    cover: audioCover(reels, item.id),
    previewUrl: audioPreviewUrl(item.id),
  }));
}

/* -------------------------------------------------------------------------- */
/* Matching                                                                   */
/* -------------------------------------------------------------------------- */

function normalise(value: string): string {
  return value.trim().toLowerCase().replace(/^#/, '');
}

function bestRank(fields: string[], needle: string): number | null {
  let best: number | null = null;
  for (const field of fields) {
    const rank = matchRank(field ?? '', needle);
    if (rank === null) continue;
    if (best === null || rank < best) best = rank;
  }
  return best;
}

/**
 * One sort rule for every group: an exact or prefix hit first, then a word hit,
 * then a loose hit; ties break on the group's own popularity number.
 */
function rankRows<T>(
  rows: T[],
  fields: (row: T) => string[],
  score: (row: T) => number,
  needle: string
): T[] {
  return rows
    .map((row) => ({ row, rank: bestRank(fields(row), needle), score: score(row) }))
    .filter((entry): entry is { row: T; rank: number; score: number } => entry.rank !== null)
    .sort((a, b) => a.rank - b.rank || b.score - a.score)
    .map((entry) => entry.row);
}

export function searchPeople(people: SearchPerson[], query: string): SearchPerson[] {
  const needle = normalise(query);
  if (!needle) return people;
  // The reason line is never matched: "Followed by maya.films" would pull in
  // every account maya follows, not the accounts named maya.
  return rankRows(
    people,
    (person) => [person.username, person.name, person.category, person.bio ?? ''],
    (person) => person.followersCount,
    needle
  );
}

export function searchTags(tags: SearchTag[], query: string): SearchTag[] {
  const needle = normalise(query);
  if (!needle) return tags;
  return rankRows(tags, (tag) => [tag.tag], (tag) => tag.postsCount, needle);
}

export function searchPlaces(places: SearchPlace[], query: string): SearchPlace[] {
  const needle = normalise(query);
  if (!needle) return places;
  return rankRows(
    places,
    // The id is a field too, so "napoli" finds Naples and "kyoto" finds Kyoto.
    (place) => [place.name, place.city, place.country, place.id],
    (place) => place.postsCount,
    needle
  );
}

export function searchAudioRows(audio: SearchAudio[], query: string): SearchAudio[] {
  const needle = normalise(query);
  if (!needle) return audio;
  return rankRows(audio, (item) => [item.name, item.artist], (item) => item.uses, needle);
}

/** A reel matches on its caption or on any hashtag it carries. */
export function searchReels(reels: SearchReel[], query: string): SearchReel[] {
  const needle = normalise(query);
  if (!needle) return reels;
  return rankRows(reels, (reel) => [reel.caption, ...reel.tags], (reel) => reel.views, needle);
}

/** The full answer for one query. Every group is filtered, never re-fetched. */
export function buildSearchResults(input: {
  query: string;
  people: SearchPerson[];
  tags: SearchTag[];
  places: SearchPlace[];
  audio: SearchAudio[];
  /** Reels are optional: the older search page does not show them. */
  reels?: SearchReel[];
}): SearchResults {
  const query = input.query.trim();
  if (!query) return EMPTY_SEARCH_RESULTS;
  return {
    people: searchPeople(input.people, query),
    tags: searchTags(input.tags, query),
    places: searchPlaces(input.places, query),
    audio: searchAudioRows(input.audio, query),
    reels: searchReels(input.reels ?? [], query),
  };
}

export function hasSearchResults(results: SearchResults): boolean {
  return Boolean(
    results.people.length ||
      results.tags.length ||
      results.places.length ||
      results.audio.length ||
      results.reels.length
  );
}

/** The four rows the empty field can offer while there is no history. */
export function suggestedPeople(people: SearchPerson[], limit = 4): SearchPerson[] {
  return people.filter((person) => !person.isFollowing && !person.isRequested).slice(0, limit);
}

/* -------------------------------------------------------------------------- */
/* Recent rows                                                                */
/* -------------------------------------------------------------------------- */

export function mediaUri(value: MediaSource | undefined): string {
  if (!value) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return '';
  return value.uri;
}

export function recentFromPerson(person: SearchPerson): Omit<RecentSearch, 'at'> {
  return {
    id: `user:${person.username}`,
    kind: 'user',
    label: person.username,
    subtitle: person.name,
    image: mediaUri(person.avatar),
    username: person.username,
  };
}

export function recentFromTag(tag: SearchTag): Omit<RecentSearch, 'at'> {
  return {
    id: `tag:${tag.tag}`,
    kind: 'tag',
    label: `#${tag.tag}`,
    subtitle: 'Hashtag',
    image: tag.image,
    tag: tag.tag,
  };
}

export function recentFromPlace(place: SearchPlace): Omit<RecentSearch, 'at'> {
  return {
    id: `place:${place.id}`,
    kind: 'place',
    label: place.name,
    subtitle: place.city,
    image: place.image,
    placeId: place.id,
  };
}

export function recentFromAudio(audio: SearchAudio): Omit<RecentSearch, 'at'> {
  return {
    id: `audio:${audio.id}`,
    kind: 'audio',
    label: audio.name,
    subtitle: audio.artist,
    image: audio.cover,
    audioId: audio.id,
  };
}

/** Where a recent row or a result row goes. One table, one behaviour. */
export function routeForRecent(item: RecentSearch): string {
  if (item.kind === 'user' && item.username) return `/profile/${item.username}`;
  if (item.kind === 'tag' && item.tag) return `/explore/tag/${encodeURIComponent(item.tag)}`;
  if (item.kind === 'place' && item.placeId) {
    return `/explore/place/${encodeURIComponent(item.placeId)}`;
  }
  if (item.kind === 'audio' && item.audioId) {
    return `/reels/audio/${encodeURIComponent(item.audioId)}`;
  }
  return '/explore/search';
}
