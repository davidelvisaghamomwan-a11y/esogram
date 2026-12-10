/**
 * The Message store entry point.
 *
 * There is one store for direct messages, `store/dmStore.ts`, because a thread,
 * its bubbles, the inbox row and a call log must never disagree. This file is
 * the Message-named door to it: the brief's `messageStore` shape
 * (`threads`, `messages`, `typingUsers`, `onlineUsers`, `addMessage`,
 * `deleteMessage`, `reactToMessage`, `markSeen`) with no second copy of state.
 *
 * Use the hooks below in new screens. `useDmStore` still works and reads the
 * same values.
 *
 *   const messages = useMessageStore((state) => state.messages[threadId]);
 *   const { addMessage, reactToMessage, markSeen } = useMessageActions();
 */
import { DM_ONLINE, type DmMessage, type DmThread } from '@/lib/dmData';
import { useDmStore, type OutgoingMessage } from '@/store/dmStore';

export const useMessageStore = useDmStore;

export type MessageApi = {
  threads: () => DmThread[];
  messagesOf: (threadId: string) => DmMessage[];
  /** The brief's addMessage: `send` with a shorter name. */
  addMessage: (threadId: string, payload: OutgoingMessage) => string | null;
  /** Remove one message from the conversation. */
  deleteMessage: (threadId: string, messageId: string) => void;
  /** The brief's reactToMessage: one reaction per person. */
  reactToMessage: (threadId: string, messageId: string, emoji: string) => void;
  /** The reader saw the thread: clears the badge and marks own messages seen. */
  markSeen: (threadId: string, by: string) => void;
};

/** Actions only; a component that needs data should subscribe to it. */
export function useMessageActions(): MessageApi {
  return {
    threads: () => useDmStore.getState().threads,
    messagesOf: (threadId) => useDmStore.getState().messages[threadId] ?? [],
    addMessage: (threadId, payload) => useDmStore.getState().send(threadId, payload),
    deleteMessage: (threadId, messageId) =>
      useDmStore.getState().deleteMessage(threadId, messageId),
    reactToMessage: (threadId, messageId, emoji) =>
      useDmStore.getState().toggleReaction(threadId, messageId, emoji),
    markSeen: (threadId, by) => {
      const store = useDmStore.getState();
      store.markRead(threadId);
      store.markSeenBy(threadId, by);
    },
  };
}

const NOBODY: string[] = [];

/** Who is typing in this thread right now. */
export function useTypingUsers(threadId: string): string[] {
  return useDmStore((state) => state.typing[threadId]) ?? NOBODY;
}

/** Who is online right now. */
export function useOnlineUsers(): string[] {
  return useDmStore((state) => state.onlineUsers) ?? DM_ONLINE;
}
