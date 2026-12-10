/**
 * /profile/highlight/create — the short form of the highlight create link.
 * The real screen needs a username, so this route sends the signed-in account
 * to /profile/:me/highlight/create.
 */
import { Redirect } from 'expo-router';
import { useProfileStore } from '@/store/profileStore';

export default function ShortHighlightCreateRoute() {
  const me = useProfileStore((state) => state.me);
  return <Redirect href={`/profile/${me}/highlight/create` as never} />;
}
