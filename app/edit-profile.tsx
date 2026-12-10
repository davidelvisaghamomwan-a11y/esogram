import { Redirect } from 'expo-router';
import { useProfileStore } from '@/store/profileStore';

/**
 * Old route `/edit-profile` kept as a redirect, so any link written before the
 * profile system moved still opens the editor at `/profile/:username/edit`.
 */
export default function LegacyEditProfileRedirect() {
  const me = useProfileStore((state) => state.me);
  return <Redirect href={`/profile/${me}/edit` as never} />;
}
