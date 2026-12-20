/**
 * Fast profile loading helpers (pure).
 *
 * Page size, cache merging and profile mappings live here without React Native
 * imports so scripts/profile-fast-load.test.cjs can load and time them.
 */
import type { UserProfile, UserPostTile } from './api';
import type { FeedPost } from './feed';
import type { ProfileUser } from './profileData';

/** Grid tiles per request; also the first batch drawn on a profile. */
export const PROFILE_PAGE_SIZE = 12;
/** A profile keeps at most this many tiles in its local cache. */
export const PROFILE_MAX_CACHED_TILES = 48;
/** Start loading the next page when the scroll is this close to the end. */
export const PROFILE_PREFETCH_THRESHOLD_PX = 900;

export type ProfilePageData = {
  tiles: UserPostTile[];
  posts: FeedPost[];
  cursor: string | null;
  total: number | null;
};

export type CachedProfilePage = ProfilePageData & {
  profile?: ProfileUser | null;
  savedAt: number;
};

const cleanHandle = (value: string) => value.trim().replace(/^@+/, '').toLowerCase();

/** Cache keys and comparisons ignore case and a leading @. */
export const profileHandleKey = (value: string) => cleanHandle(value);

export function sameProfileHandle(left: string | undefined | null, right: string | undefined | null): boolean {
  return Boolean(left && right && cleanHandle(left) === cleanHandle(right));
}

/** API profile -> store profile row. */
export function profileUserFromApi(profile: UserProfile): ProfileUser {
  return {
    id: profile.id,
    username: profile.username,
    displayName: profile.displayName,
    avatar: typeof profile.avatar === 'string' ? profile.avatar : '',
    bio: profile.bio ?? '',
    website: profile.website ?? null,
    pronouns: profile.pronouns ?? '',
    gender: profile.gender ?? '',
    isPrivate: Boolean(profile.isPrivate),
    isVerified: Boolean(profile.isVerified),
    links: [],
  };
}

/** AI character directory row -> store profile row (instant header). */
export function profileUserFromCharacter(character: {
  id: string;
  handle: string;
  name: string;
  bio?: string | null;
  avatar_url?: string | null;
}): ProfileUser {
  return {
    id: character.id,
    username: character.handle,
    displayName: character.name,
    avatar: character.avatar_url ?? '',
    bio: character.bio ?? '',
    website: null,
    pronouns: '',
    gender: '',
    isPrivate: false,
    isVerified: false,
    links: [],
  };
}

function uniqueById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const item of items) {
    if (!item || typeof item.id !== 'string' || seen.has(item.id)) continue;
    seen.add(item.id);
    result.push(item);
  }
  return result;
}

function normalizePage(page: Partial<ProfilePageData> | null | undefined): ProfilePageData {
  return {
    tiles: uniqueById(Array.isArray(page?.tiles) ? page.tiles : []).slice(0, PROFILE_MAX_CACHED_TILES),
    posts: uniqueById(Array.isArray(page?.posts) ? page.posts : []).slice(0, PROFILE_MAX_CACHED_TILES),
    cursor: typeof page?.cursor === 'string' && page.cursor ? page.cursor : null,
    total: typeof page?.total === 'number' && Number.isFinite(page.total) ? page.total : null,
  };
}

/** Add the next page at the end, newest first, without duplicates. */
export function appendProfilePage(
  current: Partial<ProfilePageData> | null | undefined,
  incoming: Partial<ProfilePageData> | null | undefined
): ProfilePageData {
  const base = normalizePage(current);
  const next = normalizePage(incoming);
  return {
    tiles: uniqueById([...base.tiles, ...next.tiles]).slice(0, PROFILE_MAX_CACHED_TILES),
    posts: uniqueById([...base.posts, ...next.posts]).slice(0, PROFILE_MAX_CACHED_TILES),
    cursor: next.cursor,
    total: next.total ?? base.total,
  };
}

/**
 * Fresh first page replaces the top; cached older pages stay in place so the
 * grid does not shrink while the background refresh finishes.
 */
export function refreshFirstProfilePage(
  cached: Partial<ProfilePageData> | null | undefined,
  fresh: Partial<ProfilePageData> | null | undefined
): ProfilePageData {
  const base = normalizePage(cached);
  const next = normalizePage(fresh);
  const freshTiles = new Set(next.tiles.map((tile) => tile.id));
  const freshPosts = new Set(next.posts.map((post) => post.id));
  return {
    tiles: [...next.tiles, ...base.tiles.filter((tile) => !freshTiles.has(tile.id))].slice(0, PROFILE_MAX_CACHED_TILES),
    posts: [...next.posts, ...base.posts.filter((post) => !freshPosts.has(post.id))].slice(0, PROFILE_MAX_CACHED_TILES),
    cursor: next.cursor,
    total: next.total ?? base.total,
  };
}

/** True when the next page can be fetched before the user reaches the grid end. */
export function shouldPrefetchNextProfilePage(
  cursor: string | null | undefined,
  loading: boolean,
  alreadyPrefetched: boolean
): boolean {
  return Boolean(cursor) && !loading && !alreadyPrefetched;
}

/** True when the scroll position is close enough to the end to ask for more tiles. */
export function isNearProfileGridEnd(offsetY: number, viewportHeight: number, contentHeight: number): boolean {
  return offsetY + viewportHeight >= contentHeight - PROFILE_PREFETCH_THRESHOLD_PX;
}
