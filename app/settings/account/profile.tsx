/**
 * Account profile — /settings/account/profile
 *
 * Deep link: instaclone://settings/account/profile
 *
 * The brief maps this name to `settings/account/profile`. The profile lives at
 * `/profile/:username`, so this route reads the active handle and replaces
 * itself with the real profile. A cold start lands on the same screen.
 */
import { useEffect } from 'react';
import { Redirect } from 'expo-router';
import { useProfileStore } from '@/store/profileStore';

export default function AccountProfileRedirect() {
  const me = useProfileStore((state) => state.me);
  const ready = useProfileStore((state) => Boolean(state.users[state.me]));

  useEffect(() => {
    // Nothing to fetch: the profile store is already seeded or restored.
  }, []);

  if (!me || !ready) {
    return <Redirect href="/settings/account" />;
  }
  return <Redirect href={`/profile/${me}`} />;
}
