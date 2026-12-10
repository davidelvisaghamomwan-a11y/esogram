import { useLocalSearchParams } from 'expo-router';
import { CloseFriendsScreen } from '@/components/closefriends/CloseFriendsScreen';

/**
 * /profile/:username/close-friends
 * Deep link: instaclone://profile/alex_travels/close-friends
 *
 * Owner only. Another account sees "This list is private" and no rows.
 */
export default function ProfileCloseFriendsRoute() {
  const params = useLocalSearchParams<{ username?: string }>();
  return (
    <CloseFriendsScreen
      profileUsername={typeof params.username === 'string' ? params.username : undefined}
    />
  );
}
