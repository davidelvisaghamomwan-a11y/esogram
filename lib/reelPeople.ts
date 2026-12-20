/**
 * Ensures a reel author or tagged person has a profile row in the local store.
 *
 * Reels arrive with their author and tagged people from the Worker. Adding a
 * small profile row makes the Follow button and the tagged-people sheet update
 * at once, before the network answers.
 */
import type { ProfileUser } from '@/lib/profileData';
import { useProfileStore } from '@/store/profileStore';

export type ReelPersonInput = {
  username?: string | null;
  userId?: string | null;
  displayName?: string | null;
  avatarUrl?: string | null;
  avatar?: unknown;
  isVerified?: boolean | null;
  isPrivate?: boolean | null;
  category?: string | null;
};

function avatarString(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object' && 'uri' in value) {
    return String((value as { uri?: unknown }).uri ?? '');
  }
  return '';
}

export function ensureReelProfile(person: ReelPersonInput): ProfileUser | undefined {
  const username = String(person.username ?? '').trim().replace(/^@/, '');
  if (!username) return undefined;
  const state = useProfileStore.getState();
  const existing = state.users[username];
  if (existing) return existing;
  const next: ProfileUser = {
    id: String(person.userId ?? username),
    username,
    displayName: String(person.displayName ?? person.category ?? username),
    avatar: avatarString(person.avatarUrl ?? person.avatar),
    bio: '',
    website: null,
    pronouns: '',
    gender: '',
    isPrivate: Boolean(person.isPrivate),
    isVerified: Boolean(person.isVerified),
    ...(person.category ? { verifiedLabel: String(person.category) } : {}),
    links: [],
  };
  useProfileStore.setState({ users: { ...state.users, [username]: next } });
  return next;
}
