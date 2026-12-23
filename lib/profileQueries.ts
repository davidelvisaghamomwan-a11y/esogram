/**
 * Profile query layer.
 *
 * Shared by the profile screen, the press-in prefetch hook and the optimistic
 * mutations. The header query and the grid query use stable keys derived from
 * the user id when it is known, and fall back to the username for direct links.
 */
import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import {
  fetchProfileGridPage,
  fetchProfileMetadata,
  type ProfileGridItem,
  type ProfileGridPage,
  type ProfileMetadata,
} from '@/lib/api';
import type { CachedProfilePage } from '@/lib/profileFast';
import type { ProfileUser } from '@/lib/profileData';
import { queryClient } from '@/lib/queryClient';

export const PROFILE_GRID_LIMIT = 12;
export const PROFILE_STALE_MS = 60_000;

/** Route params and placeholder seed for the profile header. */
export type PartialProfile = {
  userId?: string;
  username?: string;
  displayName?: string;
  avatarUrl?: string;
  isVerified?: boolean;
};

/** Cache data for ['profile', userId]. It can start as a PartialProfile. */
export type ProfileQueryData = Partial<Omit<ProfileMetadata, 'username'>> &
  PartialProfile & {
    isBlockedByMe?: boolean;
    website?: string | null;
  };

export const profileQueryKey = (id: string) => ['profile', id] as const;
export const profilePostsQueryKey = (id: string) => ['profile-posts', id] as const;

const clean = (value: unknown) => String(value ?? '').trim().replace(/^@+/, '');

export function profileKeyFor(profile?: Partial<PartialProfile> | null): string {
  const userId = clean(profile?.userId);
  if (userId) return userId;
  return clean(profile?.username).toLowerCase();
}

export function profileLookup(profile?: Partial<PartialProfile> | null): string {
  return clean(profile?.username) || clean(profile?.userId);
}

/** Normalizes loose route params or author objects into a PartialProfile. */
export function normalizePartialProfile(input?: Partial<PartialProfile> | null): PartialProfile | undefined {
  if (!input) return undefined;
  const userId = clean(input.userId) || undefined;
  const username = clean(input.username) || undefined;
  const displayName = clean(input.displayName) || undefined;
  const avatarUrl = clean(input.avatarUrl) || undefined;
  const isVerified = typeof input.isVerified === 'boolean' ? input.isVerified : undefined;
  if (!userId && !username && !displayName && !avatarUrl && isVerified === undefined) return undefined;
  return { userId, username, displayName, avatarUrl, isVerified };
}

/** Reads PartialProfile fields from expo-router params. */
export function partialProfileFromParams(params: Record<string, unknown> | null | undefined): PartialProfile {
  const read = (key: string): string | undefined => {
    const value = params?.[key];
    if (Array.isArray(value)) return clean(value[0]) || undefined;
    return clean(value) || undefined;
  };
  const verified = params?.isVerified;
  const isVerified =
    verified === true || verified === '1' || verified === 'true'
      ? true
      : verified === false || verified === '0' || verified === 'false'
        ? false
        : undefined;
  const profile: PartialProfile = {};
  const userId = read('userId') ?? read('user_id') ?? read('id');
  const username = read('username');
  const displayName = read('displayName') ?? read('display_name');
  const avatarUrl = read('avatarUrl') ?? read('avatar_url');
  if (userId) profile.userId = userId;
  if (username) profile.username = username;
  if (displayName) profile.displayName = displayName;
  if (avatarUrl) profile.avatarUrl = avatarUrl;
  if (isVerified !== undefined) profile.isVerified = isVerified;
  return profile;
}

/** Builds the profile route with the partial header fields as query params. */
export function profileRoute(
  profile: Partial<PartialProfile> | null | undefined,
  options?: { tab?: string; publishedPostId?: string; extra?: Record<string, string | undefined> }
): string {
  const handle = clean(profile?.username) || clean(profile?.userId);
  if (!handle) return '/profile';
  const parts: string[] = [];
  const add = (key: string, value: string | undefined) => {
    if (value) parts.push(`${key}=${encodeURIComponent(value)}`);
  };
  add('userId', clean(profile?.userId));
  add('username', clean(profile?.username));
  add('displayName', clean(profile?.displayName));
  add('avatarUrl', clean(profile?.avatarUrl));
  if (profile?.isVerified === true) add('isVerified', '1');
  add('tab', options?.tab);
  add('publishedPostId', options?.publishedPostId);
  for (const [key, value] of Object.entries(options?.extra ?? {})) add(key, value);
  const query = parts.join('&');
  return `/profile/${encodeURIComponent(handle)}${query ? `?${query}` : ''}`;
}

/** Extracts an http(s) URL from a FeedUser-like avatar field. */
export function avatarUrlFrom(value: unknown): string | undefined {
  if (typeof value === 'string') {
    const url = value.trim();
    return /^(https?:)?\/\//i.test(url) || url.startsWith('data:') ? url : undefined;
  }
  if (value && typeof value === 'object' && 'uri' in value) {
    const uri = String((value as { uri?: unknown }).uri ?? '').trim();
    return /^(https?:)?\/\//i.test(uri) || uri.startsWith('data:') ? uri : undefined;
  }
  return undefined;
}

/** PartialProfile from feed/comment/search author rows. */
export function partialProfileFromAuthor(author?: {
  id?: string | null;
  userId?: string | null;
  username?: string | null;
  displayName?: string | null;
  name?: string | null;
  avatar?: unknown;
  avatarUrl?: string | null;
  avatar_url?: string | null;
  isVerified?: boolean | null;
  verified?: boolean | null;
} | null): PartialProfile {
  if (!author) return {};
  const profile: PartialProfile = {};
  const userId = clean(author.userId ?? author.id);
  const username = clean(author.username);
  const displayName = clean(author.displayName ?? author.name);
  const avatarUrl = avatarUrlFrom(author.avatarUrl ?? author.avatar_url ?? author.avatar);
  if (userId) profile.userId = userId;
  if (username) profile.username = username;
  if (displayName) profile.displayName = displayName;
  if (avatarUrl) profile.avatarUrl = avatarUrl;
  if (typeof author.isVerified === 'boolean') profile.isVerified = author.isVerified;
  else if (typeof author.verified === 'boolean') profile.isVerified = author.verified;
  return profile;
}

/** Placeholder data seeded from route params, so the header paints at once. */
export function profilePlaceholder(profile?: Partial<PartialProfile> | null): ProfileQueryData | undefined {
  const partial = normalizePartialProfile(profile);
  if (!partial) return undefined;
  return {
    ...partial,
    ...(partial.userId ? { id: partial.userId } : {}),
  };
}

export function profileToQueryData(metadata: ProfileMetadata): ProfileQueryData {
  return { ...metadata, userId: metadata.id };
}

function gridPageFromCachedProfile(page: CachedProfilePage): ProfileGridPage {
  return {
    items: page.tiles.map((tile): ProfileGridItem => {
      const image = tile.image;
      const thumbUrl = typeof image === 'string'
        ? image
        : image && typeof image === 'object' && 'uri' in image ? String(image.uri ?? '') : '';
      return {
        id: tile.id,
        thumbUrl,
        type: tile.mediaType === 'video' ? 'video' : 'image',
        duration: null,
      };
    }).filter((item) => Boolean(item.id)),
    nextCursor: page.cursor ?? null,
  };
}

/**
 * Puts a cached header and first grid page into the shared query cache before
 * the screen mounts. The data paints at once and stays stale, so the network
 * refresh still runs in the background without a loading state.
 */
export function seedProfileQueryCache(
  profile: Partial<PartialProfile> | null | undefined,
  fallbackHandle: string,
  summary?: ProfileUser | null,
  page?: CachedProfilePage | null
): void {
  const partial = normalizePartialProfile(profile) ?? {};
  const keyId = profileKeyFor(partial) || clean(fallbackHandle).toLowerCase();
  if (!keyId) return;
  const handle = clean(summary?.username) || partial.username || clean(fallbackHandle);
  const fromSummary: ProfileQueryData = summary
    ? {
        id: summary.id || partial.userId || handle,
        userId: summary.id || partial.userId || handle,
        username: summary.username || partial.username || handle,
        displayName: summary.displayName || partial.displayName || summary.username || handle,
        avatarUrl: summary.avatar || partial.avatarUrl || '',
        bio: summary.bio,
        website: summary.website ?? null,
        isPrivate: Boolean(summary.isPrivate),
        isVerified: Boolean(summary.isVerified),
        ...(typeof summary.postsCount === 'number' ? { postsCount: summary.postsCount } : {}),
        ...(typeof summary.followersCount === 'number' ? { followersCount: summary.followersCount } : {}),
        ...(typeof summary.followingCount === 'number' ? { followingCount: summary.followingCount } : {}),
        ...(partial.userId ? { id: partial.userId, userId: partial.userId } : {}),
        ...(partial.username ? { username: partial.username } : {}),
        ...(partial.displayName ? { displayName: partial.displayName } : {}),
        ...(partial.avatarUrl ? { avatarUrl: partial.avatarUrl } : {}),
      }
    : { ...partial, ...(partial.userId ? { id: partial.userId } : {}) };
  const existing = queryClient.getQueryData<ProfileQueryData>(profileQueryKey(keyId));
  const hasFreshHeader = Boolean(existing && typeof existing.bio === 'string');
  if (!hasFreshHeader) {
    queryClient.setQueryData<ProfileQueryData>(profileQueryKey(keyId), { ...fromSummary, ...existing }, { updatedAt: 0 });
  }
  if (page && page.tiles.length) {
    const id = profilePostsQueryKey(keyId);
    const existingGrid = queryClient.getQueryData<{ pages?: ProfileGridPage[]; pageParams?: unknown[] }>(id);
    if (!existingGrid?.pages?.some((entry) => entry.items?.length)) {
      queryClient.setQueryData(id, {
        pages: [gridPageFromCachedProfile(page), ...(existingGrid?.pages?.slice(1) ?? [])],
        pageParams: [null, ...(existingGrid?.pageParams?.slice(1) ?? [])],
      }, { updatedAt: 0 });
    }
  }
}

/** Reads the active profile view model from cache, including optimistic edits. */
export function peekProfileQuery(profile?: Partial<PartialProfile> | null): ProfileQueryData | undefined {
  const id = profileKeyFor(profile);
  if (!id) return undefined;
  return queryClient.getQueryData<ProfileQueryData>(profileQueryKey(id));
}

export function prefetchGridThumbnails(items: ProfileGridItem[]): void {
  const urls = (items ?? [])
    .map((item) => String(item?.thumbUrl ?? '').trim())
    .filter((url, index, list) => /^https?:\/\//i.test(url) && list.indexOf(url) === index);
  if (!urls.length) return;
  try {
    void Promise.resolve(Image.prefetch(urls)).catch(() => {});
  } catch {
    // Prefetch is an optimization; failures never block the grid.
  }
}

export async function fetchProfileMetadataFor(profile: Partial<PartialProfile>): Promise<ProfileQueryData> {
  const lookup = profileLookup(profile);
  if (!lookup) throw new Error('Profile lookup is missing');
  return profileToQueryData(await fetchProfileMetadata(lookup));
}

export async function fetchProfileGridPageFor(
  profile: Partial<PartialProfile>,
  cursor: string | null,
  options?: { prefetchThumbs?: boolean }
): Promise<ProfileGridPage> {
  const lookup = profileLookup(profile);
  if (!lookup) return { items: [], nextCursor: null };
  const page = await fetchProfileGridPage(lookup, cursor, PROFILE_GRID_LIMIT, 'posts');
  if (options?.prefetchThumbs) prefetchGridThumbnails(page.items);
  return page;
}

/**
 * Starts the header query and the first grid page as soon as a press begins.
 * The profile screen reads the same keys, so its request joins or hits cache.
 */
export function usePrefetchProfile(): (profile?: Partial<PartialProfile> | null) => void {
  const client = useQueryClient();
  return useCallback(
    (profile?: Partial<PartialProfile> | null) => {
      const partial = normalizePartialProfile(profile);
      const keyId = profileKeyFor(partial);
      const lookup = profileLookup(partial);
      if (!partial || !keyId || !lookup) return;

      const prefetchGrid = () => client.prefetchInfiniteQuery({
        queryKey: profilePostsQueryKey(keyId),
        initialPageParam: null as string | null,
        queryFn: ({ pageParam }) =>
          fetchProfileGridPageFor(partial, pageParam, { prefetchThumbs: pageParam === null }),
        getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
        staleTime: PROFILE_STALE_MS,
      });

      const metadataPromise = client
        .prefetchQuery({
          queryKey: profileQueryKey(keyId),
          queryFn: () => fetchProfileMetadataFor(partial),
          staleTime: PROFILE_STALE_MS,
        })
        .catch(() => {});

      const known = client.getQueryData<ProfileQueryData>(profileQueryKey(keyId));
      // A private account the viewer does not follow never opens the grid.
      if (known) {
        if (known.isPrivate && !known.isFollowing) return;
        void prefetchGrid().catch(() => {});
        return;
      }
      // Start the grid on press-in only after the header confirms the account
      // is public (or already followed); private profiles skip the grid call.
      void metadataPromise.then(() => {
        const data = client.getQueryData<ProfileQueryData>(profileQueryKey(keyId));
        if (!data || (data.isPrivate && !data.isFollowing)) return;
        return prefetchGrid();
      }).catch(() => {});
    },
    [client]
  );
}

/** First page plus any prefetched pages, deduplicated by post id. */
export function flattenProfileGridPages(pages?: ProfileGridPage[] | null): ProfileGridItem[] {
  const seen = new Set<string>();
  const items: ProfileGridItem[] = [];
  for (const page of pages ?? []) {
    for (const item of page?.items ?? []) {
      if (!item?.id || seen.has(item.id)) continue;
      seen.add(item.id);
      items.push(item);
    }
  }
  return items;
}

/* -------------------------------------------------------------------------- */
/* Optimistic cache helpers                                                   */
/* -------------------------------------------------------------------------- */

type ProfileTarget = { userId?: string | null; username?: string | null };

type CacheSnapshot = {
  queryKey: readonly unknown[];
  hadData: boolean;
  data: unknown;
};

const lower = (value: unknown) => clean(value).toLowerCase();

function matchesProfileQuery(
  key: readonly unknown[],
  data: ProfileQueryData | undefined,
  target: ProfileTarget
): boolean {
  const keyId = lower(key[1]);
  const wantedId = lower(target.userId);
  const wantedUsername = lower(target.username);
  const dataId = lower(data?.id ?? data?.userId);
  const dataUsername = lower(data?.username);
  return Boolean(
    (wantedId && (keyId === wantedId || dataId === wantedId)) ||
      (wantedUsername && (keyId === wantedUsername || dataUsername === wantedUsername))
  );
}

function keyMatchesTarget(key: readonly unknown[], target: ProfileTarget): boolean {
  const keyId = lower(key[1]);
  return Boolean(
    (target.userId && keyId === lower(target.userId)) ||
      (target.username && keyId === lower(target.username))
  );
}

/**
 * Applies an updater to every cached ['profile', ...] entry for the target and
 * returns a rollback function that restores the exact previous snapshots.
 */
export function updateProfileQueries(
  target: ProfileTarget,
  updater: (previous: ProfileQueryData | undefined) => ProfileQueryData | undefined,
  seed?: ProfileQueryData
): () => void {
  const snapshots: CacheSnapshot[] = [];
  const queries = queryClient.getQueryCache().findAll({ queryKey: ['profile'] });
  for (const query of queries) {
    const previous = query.state.data as ProfileQueryData | undefined;
    if (!matchesProfileQuery(query.queryKey, previous, target)) continue;
    snapshots.push({ queryKey: query.queryKey, hadData: previous !== undefined, data: previous });
    const next = updater(previous);
    if (next !== undefined) queryClient.setQueryData(query.queryKey, next);
  }

  const seedKeyId = profileKeyFor({ userId: target.userId ?? undefined, username: target.username ?? undefined });
  if (!snapshots.length && seed && seedKeyId) {
    const key = profileQueryKey(seedKeyId);
    const next = updater(undefined) ?? updater(seed);
    if (next) {
      snapshots.push({ queryKey: key, hadData: false, data: undefined });
      queryClient.setQueryData(key, next);
    }
  }

  return () => {
    for (const snapshot of snapshots) {
      if (snapshot.hadData) queryClient.setQueryData(snapshot.queryKey, snapshot.data);
      else queryClient.removeQueries({ queryKey: snapshot.queryKey, exact: true });
    }
  };
}

/** Optimistically toggles isFollowing and follower count; returns rollback. */
export function optimisticallyUpdateFollow(
  target: ProfileTarget,
  following: boolean,
  seed?: ProfileQueryData
): () => void {
  return updateProfileQueries(
    target,
    (previous) => {
      const base = previous ?? seed;
      if (!base) return undefined;
      const wasFollowing = Boolean(base.isFollowing);
      if (wasFollowing === following) return previous ?? base;
      const delta = following ? 1 : -1;
      return {
        ...base,
        isFollowing: following,
        followersCount:
          typeof base.followersCount === 'number'
            ? Math.max(0, base.followersCount + delta)
            : base.followersCount,
      };
    },
    seed
  );
}

/** Optimistically marks a profile blocked and drops a follow edge; returns rollback. */
export function optimisticallyUpdateBlock(
  target: ProfileTarget,
  blocked: boolean,
  seed?: ProfileQueryData
): () => void {
  return updateProfileQueries(
    target,
    (previous) => {
      const base = previous ?? seed;
      if (!base) return undefined;
      if (!blocked) return { ...base, isBlockedByMe: false };
      const next: ProfileQueryData = { ...base, isBlockedByMe: true };
      if (base.isFollowing) {
        next.isFollowing = false;
        if (typeof base.followersCount === 'number') {
          next.followersCount = Math.max(0, base.followersCount - 1);
        }
      }
      return next;
    },
    seed
  );
}

export type ProfileEditPatch = {
  displayName?: string;
  bio?: string;
  username?: string;
  avatarUrl?: string;
  isPrivate?: boolean;
  website?: string | null;
};

/** Optimistically applies edit-profile fields to matching cached headers. */
export function optimisticallyUpdateProfileEdit(
  target: ProfileTarget,
  patch: ProfileEditPatch,
  seed?: ProfileQueryData
): () => void {
  return updateProfileQueries(
    target,
    (previous) => {
      const base = previous ?? seed;
      if (!base) return undefined;
      const next: ProfileQueryData = { ...base };
      if (patch.displayName !== undefined) next.displayName = patch.displayName;
      if (patch.bio !== undefined) next.bio = patch.bio;
      if (patch.username !== undefined) next.username = patch.username;
      if (patch.avatarUrl !== undefined) next.avatarUrl = patch.avatarUrl;
      if (patch.isPrivate !== undefined) next.isPrivate = patch.isPrivate;
      if (patch.website !== undefined) next.website = patch.website;
      return next;
    },
    seed
  );
}

/** Refetches active headers after a successful profile mutation. */
export function invalidateProfileQueries(): void {
  void queryClient.invalidateQueries({ queryKey: ['profile'], refetchType: 'active' });
}

/** Refetches active grids (after a mutation that can change visibility). */
export function invalidateProfileGridQueries(): void {
  void queryClient.invalidateQueries({ queryKey: ['profile-posts'], refetchType: 'active' });
}

/** Drops cached grid pages for one profile, e.g. after unfollowing a private account. */
export function clearProfileGridQueries(target: ProfileTarget): void {
  for (const query of queryClient.getQueryCache().findAll({ queryKey: ['profile-posts'] })) {
    if (keyMatchesTarget(query.queryKey, target)) {
      queryClient.removeQueries({ queryKey: query.queryKey, exact: true });
    }
  }
}
