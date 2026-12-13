import { fetchProfile } from '@/lib/api';
import { isApiConfigured } from '@/lib/config';
import { profileStoreReady, useProfileStore } from '@/store/profileStore';

/** Refresh the owner's bio without overwriting edits or a different account. */
export async function refreshOwnBio(username: string, userId: string, isCurrent: () => boolean): Promise<void> {
  if (!isApiConfigured) return;
  await profileStoreReady;
  const initial = useProfileStore.getState();
  if (!isCurrent() || initial.me !== username || initial.users[username]?.id !== userId) return;
  const previousBio = initial.users[username].bio;
  const profile = await fetchProfile();
  const current = useProfileStore.getState();
  if (!isCurrent() || profile.id !== userId || current.me !== username ||
      current.users[username]?.id !== userId || current.users[username].bio !== previousBio) return;
  if (current.users[username].bio !== profile.bio) current.updateUser({ bio: profile.bio });
}
