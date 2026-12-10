/**
 * What another account sees when it opens a deactivated profile.
 *
 * There is no header, no grid, no Follow button and no Message button. The page
 * matches the soft account-deactivated language, with the one useful action:
 * log in again (which only works for the owner; a stranger will sign in to
 * their own account and come back to this same screen).
 */
import {
  DeletedBody,
  DeletedButton,
  DeletedScreen,
  DeletedTitle,
  GoneIllustration,
} from '@/components/deleted/ui';
import { go, goBack } from '@/utils/navigation';

export function GoneProfile({ username }: { username: string }) {
  return (
    <DeletedScreen>
      <GoneIllustration kind="deactivated" />
      <DeletedTitle>This account is deactivated</DeletedTitle>
      <DeletedBody>
        @{username} has deactivated their account. Their profile, photos, comments and likes are
        hidden right now.
      </DeletedBody>
      <DeletedButton
        label="Log In Again"
        variant="primary"
        icon="log-in-outline"
        onPress={() => go(`/login?username=${encodeURIComponent(username)}&reactivate=1`)}
      />
      <DeletedButton label="Go Back" variant="grey" onPress={() => goBack('/home')} />
      <DeletedBody>
        If this is your account, log in to reactivate it and bring your posts back.
      </DeletedBody>
    </DeletedScreen>
  );
}
