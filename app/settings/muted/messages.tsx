/**
 * Muted messages — /settings/muted/messages
 *
 * Deep link: instaclone://settings/muted/messages
 *
 * This is the "Muted notifications" sub-link from Settings → Notifications.
 * Their DMs move to the General tab and send no push notification. The thread
 * itself is not deleted.
 */
import { MutedSubList } from '@/components/settings/MutedSubList';

export default function MutedMessagesScreen() {
  return (
    <MutedSubList
      kind="messages"
      title="Muted messages"
      info="Their DMs go to the General tab and send no push notification. You can still open the chat."
    />
  );
}
