/**
 * Pin / Archive / Mute — the branded door to the one DM store.
 *
 * Everything that organises a conversation is a field on its thread in
 * `store/dmStore.ts`:
 *
 *   pinned + pinnedAt        pinned at the top of the inbox, max 3, newest pin first
 *   archived + archivedAt    hidden from the inbox, own screen, no badge
 *   muted + mutedUntil       stays in the inbox, grey badge, no push
 *
 * There is no second list, so the inbox row, the Archived screen, the Muted
 * screen and the chat header always agree. This file adds the lists the brief
 * asks for and the actions by their short names:
 *
 *   const { pinned, archived, muted } = useOrganizedThreads();
 *   const { pinChat, unpinChat, archiveChat, unarchiveChat, muteChat, unmuteChat } = useOrganizeActions();
 */
import type { DmThread } from '@/lib/dmData';
import { inboxOrder, pinnedOrder } from '@/data/mockOrganize';
import { useDmStore } from '@/store/dmStore';
import type { MuteDuration } from '@/data/mockOrganize';

export type OrganizedThreads = {
  /** Pinned chats, newest pin first. At most three. */
  pinned: DmThread[];
  /** Archived chats, newest archive first. */
  archived: DmThread[];
  /** Muted chats still in the inbox, newest message first. */
  muted: DmThread[];
};

export function useOrganizedThreads(): OrganizedThreads {
  const threads = useDmStore((state) => state.threads);
  return {
    pinned: threads.filter((thread) => thread.pinned && !thread.archived).sort(pinnedOrder),
    archived: [...threads]
      .filter((thread) => thread.archived)
      .sort(
        (a, b) =>
          new Date(b.archivedAt ?? b.lastActivity).getTime() -
          new Date(a.archivedAt ?? a.lastActivity).getTime()
      ),
    muted: threads.filter((thread) => thread.muted && !thread.archived).sort(inboxOrder),
  };
}

/** How many of the three slots are used, for the "2/3" label. */
export function usePinnedCount(): number {
  return useDmStore((state) => state.threads.filter((thread) => thread.pinned && !thread.archived).length);
}

export type OrganizeActions = {
  /** False when three chats are already pinned. */
  pinChat: (threadId: string) => boolean;
  unpinChat: (threadId: string) => void;
  archiveChat: (threadId: string) => void;
  unarchiveChat: (threadId: string) => void;
  muteChat: (threadId: string, duration?: MuteDuration) => void;
  unmuteChat: (threadId: string) => void;
  unpinAll: () => void;
  unarchiveAll: () => void;
  unmuteAll: () => void;
  /** Ends timed mutes that have run out. */
  refreshMutes: () => void;
};

export function useOrganizeActions(): OrganizeActions {
  return {
    pinChat: (threadId) => useDmStore.getState().pinThread(threadId),
    unpinChat: (threadId) => useDmStore.getState().unpinThread(threadId),
    archiveChat: (threadId) => useDmStore.getState().archiveChat(threadId),
    unarchiveChat: (threadId) => useDmStore.getState().unarchiveChat(threadId),
    muteChat: (threadId, duration = 'forever') =>
      useDmStore.getState().muteThreadFor(threadId, duration),
    unmuteChat: (threadId) => useDmStore.getState().unmuteThread(threadId),
    unpinAll: () => useDmStore.getState().unpinAll(),
    unarchiveAll: () => useDmStore.getState().unarchiveAll(),
    unmuteAll: () => useDmStore.getState().unmuteAll(),
    refreshMutes: () => useDmStore.getState().clearExpiredMutes(),
  };
}
