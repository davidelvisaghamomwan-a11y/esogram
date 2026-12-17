/**
 * Old /create/edit links now go to the NEW Post flow.
 *
 * The old Post edit/filter page is removed. If a photo + crop are already in
 * the Post draft the link opens Filters / Edit; otherwise it opens the new
 * Post picker.
 */
import { Redirect } from 'expo-router';
import { peekPostDraft } from '@/src/navigation/PostFlow';

export default function CreateEditRedirect() {
  const hasDraft = Boolean(peekPostDraft().selectedPhoto);
  return <Redirect href={(hasDraft ? '/create-flow/filter' : '/create/post/picker') as never} />;
}
