/**
 * /create — the Create action as a route.
 *
 * `instaclone://create` and `https://instaclone.app/create` have no screen of
 * their own: Create is a sheet, not a tab. This route opens the sheet over the
 * Home tab, so a link behaves like the big + in the bar.
 *
 * The four real steps keep their routes: /create/post, /create/reel,
 * /create/story and /live/go.
 */
import { Redirect } from 'expo-router';
import { useEffect } from 'react';
import { useTabStore } from '@/store/tabStore';

export default function CreateRoute() {
  const openCreateSheet = useTabStore((state) => state.openCreateSheet);

  useEffect(() => {
    openCreateSheet();
  }, [openCreateSheet]);

  return <Redirect href="/home" />;
}
