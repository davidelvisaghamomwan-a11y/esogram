/**
 * Esogram AI chat state (Zustand + AsyncStorage).
 *
 * One conversation, kept on the device. `send()` adds your message, shows the
 * typing dots, then adds the written reply from `lib/aiChat.ts` after a short
 * pause so the chat reads like a conversation. A prompt that starts with
 * "imagine" goes to the image generator (`lib/aiImage.ts`) instead.
 *
 * `agentSeen` remembers that the AI-agent interstitial was shown, so it is not
 * shown again on this device.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { type AiChatMessage, isImagePrompt, messageId, reply } from '@/lib/aiChat';
import { ImageError, generateAiImage } from '@/lib/aiImage';

const STORAGE_KEY = 'esogram.aiChat.v1';
const SEEN_KEY = 'esogram.aiAgentIntro.v1';
/** Old messages are dropped, so the stored list cannot grow without end. */
const MAX_MESSAGES = 200;
/** How long the dots show before the reply lands. */
const REPLY_DELAY_MS = 700;

type AiChatState = {
  messages: AiChatMessage[];
  /** True while the dots show. */
  replying: boolean;
  hydrated: boolean;
  /** False until the AI-agent interstitial has been read on this device. */
  agentSeen: boolean;
  send: (text: string) => void;
  /** Drops the newest reply and answers the same prompt again. */
  regenerate: () => void;
  markAgentSeen: () => void;
  clear: () => void;
  hydrate: () => Promise<void>;
};

function save(messages: AiChatMessage[]) {
  AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(messages)).catch(() => {});
}

export const useAiChatStore = create<AiChatState>((set, get) => ({
  messages: [],
  replying: false,
  hydrated: false,
  agentSeen: false,

  /** Adds your message, then the reply or the picture. Empty text is ignored. */
  send: (text) => {
    const body = text.trim();
    if (!body || get().replying) return;
    const now = new Date().toISOString();
    const mine: AiChatMessage = { id: messageId(), role: 'user', text: body, createdAt: now };
    const messages = [...get().messages, mine].slice(-MAX_MESSAGES);
    set({ messages, replying: true });
    save(messages);

    const addAnswer = (answer: AiChatMessage) => {
      const next = [...get().messages, answer].slice(-MAX_MESSAGES);
      set({ messages: next, replying: false });
      save(next);
    };

    if (isImagePrompt(body)) {
      void generateAiImage(body)
        .then((url) => {
          addAnswer({
            id: messageId(),
            role: 'ai',
            text: 'Here is your picture.',
            imageUrl: url,
            prompt: body,
            createdAt: new Date().toISOString(),
          });
        })
        .catch((error: unknown) => {
          addAnswer({
            id: messageId(),
            role: 'ai',
            text:
              error instanceof ImageError && error.reason === 'no-key'
                ? 'The image generator is not connected in this build yet.\nWhen it is, "imagine me" will use your profile photo as the starting point.'
                : error instanceof ImageError
                  ? error.message
                  : 'I could not make that picture. Check the connection and try again.',
            createdAt: new Date().toISOString(),
          });
        });
      return;
    }

    const lastReply = [...get().messages].reverse().find((row) => row.role === 'ai')?.text ?? '';
    setTimeout(() => {
      addAnswer({
        id: messageId(),
        role: 'ai',
        text: reply(body, lastReply),
        createdAt: new Date().toISOString(),
      });
    }, REPLY_DELAY_MS);
  },

  regenerate: () => {
    const messages = get().messages;
    const lastUser = [...messages].reverse().find((row) => row.role === 'user');
    if (!lastUser || get().replying) return;
    // Drop everything after that prompt, then answer it again.
    const cut = messages.findIndex((row) => row.id === lastUser.id);
    const kept = messages.slice(0, cut + 1);
    set({ messages: kept, replying: true });
    save(kept);

    const addAnswer = (answer: AiChatMessage) => {
      const next = [...get().messages, answer].slice(-MAX_MESSAGES);
      set({ messages: next, replying: false });
      save(next);
    };

    if (isImagePrompt(lastUser.text)) {
      void generateAiImage(lastUser.text)
        .then((url) =>
          addAnswer({
            id: messageId(),
            role: 'ai',
            text: 'Here is your picture.',
            imageUrl: url,
            prompt: lastUser.text,
            createdAt: new Date().toISOString(),
          })
        )
        .catch((error: unknown) =>
          addAnswer({
            id: messageId(),
            role: 'ai',
            text:
              error instanceof ImageError
                ? error.message
                : 'I could not make that picture this time. Try again.',
            createdAt: new Date().toISOString(),
          })
        );
      return;
    }

    setTimeout(() => {
      addAnswer({
        id: messageId(),
        role: 'ai',
        text: reply(lastUser.text),
        createdAt: new Date().toISOString(),
      });
    }, REPLY_DELAY_MS);
  },

  markAgentSeen: () => {
    set({ agentSeen: true });
    AsyncStorage.setItem(SEEN_KEY, '1').catch(() => {});
  },

  clear: () => {
    set({ messages: [], replying: false });
    AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
  },

  hydrate: async () => {
    if (get().hydrated) return;
    try {
      const [raw, seen] = await Promise.all([
        AsyncStorage.getItem(STORAGE_KEY),
        AsyncStorage.getItem(SEEN_KEY),
      ]);
      const parsed = raw ? (JSON.parse(raw) as AiChatMessage[]) : [];
      const messages = Array.isArray(parsed)
        ? parsed.filter((row) => row && typeof row.text === 'string' && (row.role === 'user' || row.role === 'ai'))
        : [];
      set({ messages: messages.slice(-MAX_MESSAGES), hydrated: true, agentSeen: seen === '1' });
    } catch {
      set({ hydrated: true });
    }
  },
}));
