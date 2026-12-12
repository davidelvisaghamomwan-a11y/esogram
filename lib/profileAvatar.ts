import type { ImagePickerAsset } from 'expo-image-picker';
import { fetchProfile } from '@/lib/api';
import { toPickedMedia, uploadAvatar, validateMedia } from '@/lib/uploads';
import { useAccountStore } from '@/store/accountStore';
import { useProfileStore } from '@/store/profileStore';

/** Upload the selected photo before changing the locally displayed avatar. */
export async function savePickedAvatar(asset: ImagePickerAsset, username: string, userId: string): Promise<'saved' | 'local' | 'changed'> {
  const current = () => {
    const state = useProfileStore.getState();
    return state.me === username && state.users[username]?.id === userId;
  };
  if (!current()) return 'changed';
  const media = toPickedMedia(asset, 'image');
  if (validateMedia(media) || !['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(media.mimeType)) {
    throw new Error('Choose a supported image under 8 MB.');
  }
  const result = await uploadAvatar(media);
  if (!current()) return 'changed';
  useProfileStore.getState().updateAvatar(result.url);
  const accounts = useAccountStore.getState();
  if (accounts.accounts.find((account) => account.id === accounts.activeId)?.username === username) {
    accounts.updateActive({ avatar: result.url });
  }
  return result.mocked ? 'local' : 'saved';
}

/** Refresh a cached profile photo without overwriting a newer local update. */
export async function refreshOtherAvatar(username: string, isCurrent: () => boolean): Promise<void> {
  const initial = useProfileStore.getState();
  const key = initial.users[username] ? username : username.toLowerCase();
  const before = initial.users[key];
  if (!before || initial.me === username) return;
  const profile = await fetchProfile(username);
  const current = useProfileStore.getState();
  const existing = current.users[key];
  if (!isCurrent() || current.me !== initial.me || !existing || existing.id !== before.id ||
      existing.avatar !== before.avatar || profile.id !== before.id ||
      profile.username.toLowerCase() !== username.toLowerCase() || typeof profile.avatar !== 'string') return;
  if (existing.avatar !== profile.avatar) {
    useProfileStore.setState((state) => ({ users: { ...state.users, [key]: { ...existing, avatar: profile.avatar as string } } }));
  }
}
