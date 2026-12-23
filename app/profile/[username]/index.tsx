import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ProfileScreen } from '@/components/profile/ProfileScreen';
import { ProfileBoundary } from '@/components/profile/ProfileBoundary';
import { UserNotFound } from '@/components/profile/UserNotFound';
import { refreshOtherAvatar } from '@/lib/profileAvatar';
import {
  peekCachedCharacterProfile,
  peekCachedProfile,
  peekCachedSummary,
  readCachedCharacterProfile,
  readCachedProfile,
  readCachedSummary,
} from '@/lib/profileCache';
import { sameProfileHandle } from '@/lib/profileFast';
import { partialProfileFromParams, seedProfileQueryCache, type PartialProfile } from '@/lib/profileQueries';
import type { ProfileUser } from '@/lib/profileData';
import { useProfileStore } from '@/store/profileStore';
import { goBack } from '@/utils/navigation';

/**
 * /profile/:username — another account, your own handle, an AI character, or a
 * direct link whose path value is a user id.
 *
 * There is no loading screen here. The route params seed the store at once (the
 * profile screen also paints them as placeholderData), disk copies warm the
 * header when available, and the profile screen's React Query hooks fetch the
 * slim metadata and 12-tile grid pages. A direct link with no extra params
 * shows the skeleton header until the metadata query answers.
 */

function cleanHandle(value?: string | null): string {
  return String(value ?? '').trim().replace(/^@+/, '');
}

function currentUserRecords() {
  return useProfileStore.getState().users;
}

function findCached(handle: string, me: string): ProfileUser | null {
  return (
    peekCachedSummary(me, handle) ??
    peekCachedProfile(me, handle)?.profile ??
    peekCachedCharacterProfile(handle) ??
    null
  );
}

function findStored(handle: string): ProfileUser | undefined {
  const users = currentUserRecords();
  if (users[handle]) return users[handle];
  const lower = handle.toLowerCase();
  if (users[lower]) return users[lower];
  return Object.values(users).find(
    (user) => user.id === handle || user.username.toLowerCase() === lower
  );
}

/** Merge a partial row into profileStore without discarding richer fields. */
function seedAccount(partial: ProfileUser): void {
  const state = useProfileStore.getState();
  const existing = findStored(partial.username) ?? (partial.id ? findStored(partial.id) : undefined);
  const key = existing?.username ?? partial.username;
  if (!key) return;
  const base: ProfileUser = existing ?? {
    id: partial.id || partial.username,
    username: key,
    displayName: '',
    avatar: '',
    bio: '',
    website: null,
    pronouns: '',
    gender: '',
    isPrivate: false,
    isVerified: false,
    links: [],
  };
  const next: ProfileUser = {
    ...base,
    id: partial.id || base.id,
    username: key,
    displayName: partial.displayName || base.displayName,
    avatar: partial.avatar || base.avatar,
    bio: partial.bio || base.bio,
    website: partial.website ?? base.website,
    pronouns: partial.pronouns || base.pronouns,
    gender: partial.gender || base.gender,
    isPrivate: partial.isPrivate ?? base.isPrivate,
    isVerified: partial.isVerified ?? base.isVerified,
    links: partial.links?.length ? partial.links : base.links,
  };
  const changed =
    !existing ||
    base.id !== next.id ||
    base.displayName !== next.displayName ||
    base.avatar !== next.avatar ||
    base.bio !== next.bio ||
    base.isPrivate !== next.isPrivate ||
    base.isVerified !== next.isVerified;
  if (changed) {
    useProfileStore.setState({ users: { ...state.users, [key]: next } });
  }
}

function accountFromPartial(partial: PartialProfile, handle: string): ProfileUser {
  return {
    id: partial.userId || handle,
    username: partial.username || handle,
    displayName: partial.displayName || '',
    avatar: partial.avatarUrl || '',
    bio: '',
    website: null,
    pronouns: '',
    gender: '',
    isPrivate: false,
    isVerified: Boolean(partial.isVerified),
    links: [],
  };
}

export default function ProfileByUsernameScreen() {
  const params = useLocalSearchParams<{
    username?: string;
    user?: string;
    userId?: string;
    user_id?: string;
    id?: string;
    displayName?: string;
    display_name?: string;
    avatarUrl?: string;
    avatar_url?: string;
    isVerified?: string;
  }>();
  const requested = params.username ?? params.user;
  const handle = cleanHandle(requested) || cleanHandle(params.userId) || cleanHandle(params.user_id) || cleanHandle(params.id);
  const me = useProfileStore((state) => state.me);
  const viewer = me;

  // Synchronous first paint: seed the store and query cache from memory or
  // the route params before the screen mounts, so no loading state appears.
  useState(() => {
    if (!handle) return true;
    const viewerNow = useProfileStore.getState().me;
    const cachedPage = peekCachedProfile(viewerNow, handle);
    const cached = findCached(handle, viewerNow);
    if (cached) seedAccount(cached);
    const partial = partialProfileFromParams(params as Record<string, unknown>);
    if (!partial.username && handle) partial.username = handle;
    seedAccount(accountFromPartial(partial, handle));
    seedProfileQueryCache(partial, handle, cached ?? cachedPage?.profile ?? null, cachedPage);
    return true;
  });

  useEffect(() => {
    if (!handle) return;
    let alive = true;
    // Cold start: read the small disk copies so the header fills before network.
    const routePartial = partialProfileFromParams(params as Record<string, unknown>);
    if (!routePartial.username && handle) routePartial.username = handle;
    void readCachedSummary(viewer, handle)
      .then((user) => {
        if (!alive || !user) return;
        seedAccount(user);
        seedProfileQueryCache(routePartial, handle, user);
      })
      .catch(() => {});
    void readCachedProfile(viewer, handle)
      .then((page) => {
        if (!alive || !page) return;
        if (page.profile) seedAccount(page.profile);
        seedProfileQueryCache(routePartial, handle, page.profile ?? null, page);
      })
      .catch(() => {});
    void readCachedCharacterProfile(handle)
      .then((user) => {
        if (!alive || !user) return;
        seedAccount(user);
        seedProfileQueryCache(routePartial, handle, user);
      })
      .catch(() => {});
    if (viewer && !sameProfileHandle(handle, viewer)) {
      void refreshOtherAvatar(handle, () => alive).catch(() => {});
    }
    return () => { alive = false; };
  }, [handle, params, viewer]);

  if (!handle) {
    return <UserNotFound onBack={() => goBack('/home')} />;
  }

  return (
    <ProfileBoundary>
      <ProfileScreen />
    </ProfileBoundary>
  );
}
