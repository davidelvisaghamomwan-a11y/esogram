/**
 * An archived conversation — instaclone://direct/archived/t/:threadId
 *
 * Opens the normal chat with the archived banner: it stays archived while you
 * read and reply, and Unarchive is one tap. The route is separate so a link
 * that starts in Archived can say so.
 */
import ChatScreen from '@/app/direct/t/[threadId]/index';

export default function ArchivedChatRoute() {
  return <ChatScreen archivedOverride />;
}
