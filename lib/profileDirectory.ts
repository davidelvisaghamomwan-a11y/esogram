/**
 * Fill the local profile directory from the Worker directory endpoints.
 *
 * The profile store persists the signed-in account and any accounts opened or
 * followed on this device. On a fresh web login that can leave it with only
 * your own row, so pickers that read `users` (New message, Share to friends)
 * find nobody. These helpers merge server search results into the store.
 */
import { fetchSearchSuggestions, searchAll, type SearchUser } from '@/lib/api';
import type { ProfileUser } from '@/lib/profileData';
import { useProfileStore } from '@/store/profileStore';

function toProfileUser(user: SearchUser): ProfileUser {
  const avatar = typeof user.avatar === 'string' ? user.avatar : '';
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName || user.username,
    avatar,
    bio: '',
    website: null,
    pronouns: '',
    gender: '',
    isPrivate: false,
    isVerified: Boolean(user.isVerified),
    links: [],
  };
}

/** Add server users that are missing, and refresh public details of known ones. */
export function mergeDirectoryUsers(list: SearchUser[]): void {
  if (!list.length) return;
  const state = useProfileStore.getState();
  const next = { ...state.users };
  let changed = false;
  for (const user of list) {
    if (!user?.username) continue;
    const existing = next[user.username];
    if (!existing) {
      next[user.username] = toProfileUser(user);
      changed = true;
      continue;
    }
    const avatar = typeof user.avatar === 'string' && user.avatar ? user.avatar : existing.avatar;
    const displayName = user.displayName || existing.displayName;
    const isVerified = Boolean(user.isVerified) || existing.isVerified;
    if (
      avatar !== existing.avatar ||
      displayName !== existing.displayName ||
      isVerified !== existing.isVerified
    ) {
      next[user.username] = { ...existing, avatar, displayName, isVerified };
      changed = true;
    }
  }
  if (changed) useProfileStore.setState({ users: next });
}

/** People suggestions shown before a search term is typed. */
export async function syncDirectorySuggestions(): Promise<void> {
  try {
    const result = await fetchSearchSuggestions();
    mergeDirectoryUsers(result.users);
  } catch {
    // Keep the local directory when the network is unavailable.
  }
}

/** Search the Worker directory and merge the people into the profile store. */
export async function searchDirectoryUsers(query: string): Promise<void> {
  try {
    const result = await searchAll(query);
    mergeDirectoryUsers(result.users);
  } catch {
    // Keep the local directory when the network is unavailable.
  }
}
