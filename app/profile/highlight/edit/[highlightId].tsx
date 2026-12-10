/**
 * /profile/highlight/edit/:highlightId — the short form of highlight edit.
 * Forwards to the owner route with the signed-in username.
 */
import { Redirect, useLocalSearchParams } from 'expo-router';
import { useProfileStore } from '@/store/profileStore';

export default function ShortHighlightEditRoute() {
  const me = useProfileStore((state) => state.me);
  const { highlightId } = useLocalSearchParams<{ highlightId?: string }>();
  return <Redirect href={`/profile/${me}/highlight/edit/${highlightId ?? ''}` as never} />;
}
