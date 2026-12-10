/**
 * Message request helpers: labels for the subtitles and the spam reasons.
 *
 * A request is a thread in `store/dmStore.ts` with `request: true`. This file
 * only adds the words the Requests screens show, and the rules the mock spam
 * filter uses. It never keeps a second copy of a thread.
 */
import type { DmMessage, DmThread, SpamReason } from '@/lib/dmData';

export type RequestTab = 'all' | 'spam' | 'hidden';

/** "Bulk messages", "Suspicious link", … */
export function spamReasonLabel(reason: SpamReason | undefined): string {
  switch (reason) {
    case 'bulk':
      return 'Bulk messages';
    case 'suspicious_link':
      return 'Suspicious link';
    case 'reported':
      return 'Reported by others';
    case 'new_account':
      return 'New account + Link';
    default:
      return 'Filtered';
  }
}

/**
 * The grey line under a request's preview.
 *
 * Order matters: a person you know is more useful than a message count, and
 * the spam reason is more useful than both inside the Spam tab.
 */
export function requestSubtitle({
  tab,
  thread,
  mutual,
  messageCount,
}: {
  tab: RequestTab;
  thread: DmThread;
  /** "Followed by jordan_hikes", or empty when you share no followers. */
  mutual: string;
  messageCount: number;
}): string {
  if (tab === 'spam') return spamReasonLabel(thread.spamReason);
  if (mutual) return mutual;
  if (messageCount > 1) return `${messageCount} messages`;
  return 'New account';
}

/** What the sender sent, in the words the row uses. */
export function previewLabel(message: DmMessage | undefined): string {
  if (!message) return 'Message request';
  switch (message.kind) {
    case 'photo':
      return 'Sent a photo';
    case 'video':
      return 'Sent a video';
    case 'voice':
      return 'Sent a voice message';
    case 'post':
      return 'Shared a post';
    case 'reel':
      return 'Shared a reel';
    case 'link':
      return message.text || 'Shared a link';
    case 'sticker':
      return 'Sent a sticker';
    case 'gif':
      return 'Sent a GIF';
    case 'story':
      return 'Replied to your story';
    case 'call':
      return 'Missed call';
    case 'disappearing':
      return 'Disappearing message';
    default:
      return message.text ?? 'Message request';
  }
}

/**
 * The mock auto-spam filter.
 *
 * Instagram moves a request to Spam when an unknown account looks like a
 * sender of bulk or unsafe messages. Here: a link from someone you do not
 * follow, five or more messages, or the demo reason on the thread.
 */
export function looksLikeSpam({
  thread,
  messages,
  hasLink,
}: {
  thread: DmThread;
  messages: DmMessage[];
  hasLink: boolean;
}): SpamReason {
  if (thread.spamReason && thread.spamReason !== 'none') return thread.spamReason;
  if (messages.length >= 5) return 'bulk';
  if (hasLink) return 'suspicious_link';
  return 'none';
}

/** True when any text of the thread carries a link. */
export function threadHasLink(messages: DmMessage[]): boolean {
  return messages.some((message) => /https?:\/\/|www\.|bit\.ly/i.test(message.text ?? ''));
}

/** The link in a request, if there is one. */
export function firstLink(messages: DmMessage[]): string | undefined {
  for (const message of messages) {
    const match = (message.text ?? '').match(/https?:\/\/\S+/i);
    if (match) return match[0];
  }
  return undefined;
}
