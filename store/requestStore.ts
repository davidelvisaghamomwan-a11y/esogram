/**
 * Message requests — the Requests-named door to the one DM store.
 *
 * A request is not a second kind of object: it is a thread in
 * `store/dmStore.ts` with `request: true`. Accept flips that flag, so the very
 * same thread appears in the inbox (and opens at `/direct/t/:id`). Decline and
 * Block delete the thread. Spam and Hidden are two more flags on the thread.
 *
 * Keeping one copy means the badge on the Inbox tab, the row in Requests and
 * the chat screen can never disagree. This file adds:
 *   - the three lists: `requests`, `hiddenRequests`, `spamRequests`
 *   - the actions the brief names: acceptRequest, declineRequest, blockRequest,
 *     markSpam, unspam, plus hide and unhide
 *   - one view model per row: name, mutual followers, preview, count
 */
import { useMemo } from 'react';
import type { DmMessage, DmThread, SpamReason } from '@/lib/dmData';
import { previewLabel, threadHasLink, looksLikeSpam } from '@/data/mockRequests';
import { useDmStore } from '@/store/dmStore';
import { useBlockedStore } from '@/store/blockedStore';
import { useProfileStore } from '@/store/profileStore';

export type RequestView = {
  thread: DmThread;
  /** Username of the sender. */
  username: string;
  /** Username, or the private nickname you gave them. */
  name: string;
  /** "Followed by jordan_hikes", or ''. */
  mutual: string;
  /** Preview text: a sentence, or "Sent a photo". */
  preview: string;
  messageCount: number;
  unread: number;
  spamReason: SpamReason;
  /** The first link in the request, for the unsafe-link warning. */
  link?: string;
};

function usernameOf(thread: DmThread, me: string): string {
  return thread.members.find((member) => member !== me) ?? thread.members[0] ?? '';
}

/** "Followed by jordan_hikes and maya.films". */
function mutualOf(username: string, me: string, following: Record<string, string[]>): string {
  const mine = following[me] ?? [];
  const shared = mine.filter((person) => (following[person] ?? []).includes(username));
  if (shared.length === 0) return '';
  if (shared.length === 1) return `Followed by ${shared[0]}`;
  if (shared.length === 2) return `Followed by ${shared[0]} and ${shared[1]}`;
  return `Followed by ${shared[0]} and ${shared.length - 1} others`;
}

function toView(
  thread: DmThread,
  messages: DmMessage[],
  me: string,
  following: Record<string, string[]>
): RequestView {
  const username = usernameOf(thread, me);
  const last = messages[messages.length - 1];
  const raw = previewLabel(last);
  const preview = raw.length > 90 ? `${raw.slice(0, 90).trimEnd()}…` : raw;
  return {
    thread,
    username,
    name: thread.nickname || username,
    mutual: mutualOf(username, me, following),
    preview,
    messageCount: messages.length,
    unread: thread.unread,
    spamReason: looksLikeSpam({ thread, messages, hasLink: threadHasLink(messages) }),
    link: messages.map((message) => (message.text ?? '').match(/https?:\/\/\S+/i)?.[0]).find(Boolean),
  };
}

/**
 * The three lists, newest first. Unknown senders with a link or a burst of
 * messages fall into Spam even when the thread itself is not flagged.
 */
export function useRequestLists(): {
  requests: RequestView[];
  spamRequests: RequestView[];
  hiddenRequests: RequestView[];
} {
  const threads = useDmStore((state) => state.threads);
  const messages = useDmStore((state) => state.messages);
  const me = useProfileStore((state) => state.me);
  const following = useProfileStore((state) => state.following);

  return useMemo(() => {
    const byNewest = (a: DmThread, b: DmThread) =>
      new Date(b.lastActivity).getTime() - new Date(a.lastActivity).getTime();
    const pending = threads.filter((thread) => thread.request);
    const build = (thread: DmThread) => toView(thread, messages[thread.id] ?? [], me, following);
    return {
      requests: pending
        .filter((thread) => !thread.hiddenRequest && !thread.spam)
        .sort(byNewest)
        .map(build),
      spamRequests: pending
        .filter((thread) => thread.spam && !thread.hiddenRequest)
        .sort(byNewest)
        .map(build),
      hiddenRequests: pending.filter((thread) => thread.hiddenRequest).sort(byNewest).map(build),
    };
  }, [following, me, messages, threads]);
}

/** Counts for the tabs, the inbox badge and the Requests row. */
export function useRequestCounts(): { requests: number; spam: number; hidden: number; total: number } {
  const { requests, spamRequests, hiddenRequests } = useRequestLists();
  return {
    requests: requests.length,
    spam: spamRequests.length,
    hidden: hiddenRequests.length,
    total: requests.length + spamRequests.length + hiddenRequests.length,
  };
}

export type RequestActions = {
  /** Move the request to Primary. Returns the thread id. */
  acceptRequest: (threadId: string) => string;
  /** Delete the request. The sender is not told. */
  declineRequest: (threadId: string) => void;
  /** Block the sender, then delete the request. */
  blockRequest: (threadId: string, username: string) => void;
  markSpam: (threadId: string, reason?: SpamReason) => void;
  unspam: (threadId: string) => void;
  hide: (threadId: string) => void;
  unhide: (threadId: string) => void;
};

/** Actions only: a screen that needs data uses `useRequestLists`. */
export function useRequestActions(): RequestActions {
  return {
    acceptRequest: (threadId) => {
      const store = useDmStore.getState();
      store.acceptRequest(threadId);
      // The brief asks for a short note in the new chat, so the sender sees
      // that the request was accepted in the conversation itself.
      store.send(threadId, { kind: 'text', text: 'I accepted your message request.' });
      return threadId;
    },
    declineRequest: (threadId) => {
      useDmStore.getState().declineRequest(threadId);
    },
    blockRequest: (threadId, username) => {
      useBlockedStore.getState().blockUser(username);
      useDmStore.getState().declineRequest(threadId);
    },
    markSpam: (threadId, reason) => {
      useDmStore.getState().markRequestSpam(threadId, reason);
    },
    unspam: (threadId) => {
      useDmStore.getState().unspamRequest(threadId);
    },
    hide: (threadId) => {
      useDmStore.getState().hideRequest(threadId);
    },
    unhide: (threadId) => {
      useDmStore.getState().unhideRequest(threadId);
    },
  };
}
