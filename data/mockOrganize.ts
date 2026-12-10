/**
 * Chats you organise: pinned, archived, muted.
 *
 * Instagram keeps three small controls on a conversation, and each one answers
 * a different need:
 *   Pinned  -> "I need this at the top"   (max 3, so the top stays readable)
 *   Muted   -> "I still want it, quietly" (stays in the inbox, no push)
 *   Archived-> "I want it gone, not lost" (own screen, no badge, no push)
 *
 * This file holds the numbers and the words the screens share. The state lives
 * in `store/dmStore.ts` on each thread; `store/chatOrganizeStore.ts` is the
 * branded door to it.
 */
import type { DmThread } from '@/lib/dmData';

/** Instagram allows three pinned chats. A fourth asks you to unpin one. */
export const MAX_PINNED = 3;

export type MuteDuration = '8h' | '1w' | '1y' | 'forever';

export const MUTE_OPTIONS: { key: MuteDuration; label: string; toast: string }[] = [
  { key: '8h', label: 'Mute for 8 hours', toast: 'Muted for 8 hours' },
  { key: '1w', label: 'Mute for 1 week', toast: 'Muted for 1 week' },
  { key: '1y', label: 'Mute for 1 year', toast: 'Muted for 1 year' },
  { key: 'forever', label: 'Mute forever', toast: 'Muted' },
];

/** How long each choice lasts, in milliseconds. `forever` has no end. */
export function muteLength(duration: MuteDuration): number | null {
  switch (duration) {
    case '8h':
      return 8 * 60 * 60 * 1000;
    case '1w':
      return 7 * 24 * 60 * 60 * 1000;
    case '1y':
      return 365 * 24 * 60 * 60 * 1000;
    default:
      return null;
  }
}

/** The line under the mute switch: "Muted until 4:30 PM" or "Muted forever". */
export function muteUntilLabel(thread: DmThread): string {
  if (!thread.muted) return '';
  if (!thread.mutedUntil) return 'Muted forever';
  const until = new Date(thread.mutedUntil);
  return `Muted until ${until.toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  })}`;
}

/** Newest pin first — the order the Pinned section uses, not message time. */
export function pinnedOrder(a: DmThread, b: DmThread): number {
  const left = a.pinnedAt ? new Date(a.pinnedAt).getTime() : 0;
  const right = b.pinnedAt ? new Date(b.pinnedAt).getTime() : 0;
  return right - left;
}

/** Unread first, then the newest message. The normal inbox order. */
export function inboxOrder(a: DmThread, b: DmThread): number {
  if ((a.unread > 0) !== (b.unread > 0)) return a.unread > 0 ? -1 : 1;
  return new Date(b.lastActivity).getTime() - new Date(a.lastActivity).getTime();
}

/** A muted thread's badge is grey, so it never pulls the eye like an unread one. */
export function badgeTone(thread: DmThread): 'blue' | 'grey' | 'none' {
  if (thread.unread <= 0) return 'none';
  return thread.muted ? 'grey' : 'blue';
}

/** Archive, mute and pin together in one sentence, for a details row. */
export function organizeSummary(thread: DmThread): string {
  const parts: string[] = [];
  if (thread.pinned) parts.push('Pinned');
  if (thread.muted) parts.push(thread.mutedUntil ? 'Muted' : 'Muted forever');
  if (thread.archived) parts.push('Archived');
  return parts.join(' · ');
}
