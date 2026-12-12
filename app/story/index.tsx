/**
 * /story and /story?user=NAME — the old link shape.
 *
 * The viewer is `/story/:name` (a story id or a username). Links made by the
 * home feed and by older notifications carried the name in `?user=`, so this
 * screen forwards them to the real route instead of showing "Unmatched Route".
 */
import { Redirect, useLocalSearchParams } from 'expo-router';
import { useProfileStore } from '@/store/profileStore';
import { storyViewerParam } from '@/utils/storyDeepLink';

export default function StoryRedirectScreen() {
  const params = useLocalSearchParams<{
    user?: string;
    username?: string;
    id?: string;
    storyId?: string;
  }>();
  const me = useProfileStore((state) => state.me);
  const target = storyViewerParam(params) || me;
  if (!target) return <Redirect href={'/home' as never} />;
  return <Redirect href={`/story/${encodeURIComponent(target)}` as never} />;
}
