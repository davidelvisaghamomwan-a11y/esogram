import { AppState, Platform } from 'react-native';
import type { UserProfile } from './api';
import { loadHomeFeed, type FeedPage, type FeedViewKey } from './feed';
import { auth } from './firebase';
import { readLocalFeedView } from '@/store/feedViewStore';
import { profileStoreReady, useProfileStore } from '@/store/profileStore';

const PAGE_SIZE = 10;
const HANDOFF_MS = 10_000;
type WarmPage = { view: FeedViewKey; result: FeedPage } | null;
type Launch = {
  user: NonNullable<NonNullable<typeof auth>['currentUser']>;
  expiresAt: number;
  profile: UserProfile | null;
  page: Promise<WarmPage> | null;
};

let attempted = false;
let launch: Launch | null = null;

function isForeground() {
  return AppState.currentState === 'active' || AppState.currentState == null;
}

/**
 * Overlap Home's first read with the existing server session check. Only a
 * verified session can hand the response to Home. Nothing is kept on disk.
 */
export async function restoreAndroidHome(
  verifyProfile: () => Promise<UserProfile | null>,
  isCurrent: () => boolean
): Promise<UserProfile | null> {
  const firebase = auth;
  if (attempted || !firebase || !isForeground()) return verifyProfile();
  attempted = true;
  await firebase.authStateReady().catch(() => {});
  const user = firebase.currentUser;
  if (!isCurrent()) return null;
  if (!user) return verifyProfile();

  const profileRequest = verifyProfile();
  const page = readLocalFeedView().then(async ({ view }) => {
    if (firebase.currentUser !== user || !isCurrent() || !isForeground()) return null;
    return { view, result: await loadHomeFeed(null, PAGE_SIZE, view) };
  }).catch(() => null);
  const profile = await profileRequest;
  if (profile && !profile.usernameNeedsChange) {
    // Load the same account's local preferences before setting its verified identity.
    await profileStoreReady.catch(() => {});
    if (firebase.currentUser !== user || !isCurrent()) return null;
    useProfileStore.getState().setAuthenticatedProfile({
      id: profile.id, username: profile.username, displayName: profile.displayName,
      avatar: typeof profile.avatar === 'string' ? profile.avatar : '',
      bio: profile.bio, website: profile.website,
      gender: profile.gender, pronouns: profile.pronouns, isVerified: profile.isVerified,
    });
    launch = { user, expiresAt: Date.now() + HANDOFF_MS, profile, page };
  }
  return firebase.currentUser === user ? profile : null;
}

function currentLaunch(): Launch | null {
  if (Platform.OS !== 'android' || !launch) return null;
  if (Date.now() >= launch.expiresAt || auth?.currentUser !== launch.user) launch = null;
  return launch;
}

export function takeAndroidHomeProfile(): Promise<UserProfile> | null {
  const entry = currentLaunch();
  if (!entry?.profile) return null;
  const profile = entry.profile;
  entry.profile = null;
  if (!entry.page) launch = null;
  return Promise.resolve(profile);
}

export function takeAndroidHomePage(view: FeedViewKey, limit: number): Promise<FeedPage> | null {
  const entry = currentLaunch();
  if (!entry?.page || limit !== PAGE_SIZE) return null;
  const page = entry.page;
  entry.page = null;
  if (!entry.profile) launch = null;
  return page.then((warm) => warm?.view === view && !warm.result.error && auth?.currentUser === entry.user
    ? warm.result
    : loadHomeFeed(null, limit, view));
}
