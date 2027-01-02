/**
 * /story/viewer — your own story, opened after Done on the audience screens.
 * Now opens the Instagram-style viewer for your own username.
 */
import { Redirect } from 'expo-router';
import { useProfileStore } from '@/store/profileStore';

export default function StoryViewerRoute() {
  const me = useProfileStore((state) => state.me);
  if (!me) return <Redirect href={'/home' as never} />;
  return <Redirect href={{ pathname: '/story/ig-preview', params: { username: me } } as never} />;
}
