import { create } from 'zustand';
import type { StorySticker } from '@/lib/storyData';

type MentionSticker = Extract<StorySticker, { type: 'mention' }>;
type Draft = { uri: string; isVideo: boolean; mentions: MentionSticker[] };
type State = {
  draft: Draft | null;
  completed: MentionSticker[] | null;
  begin: (draft: Draft) => void;
  finish: (mentions: MentionSticker[]) => void;
  discard: () => void;
  take: () => MentionSticker[] | null;
};

// Editor state is kept in memory while the native stack opens the picker.
export const useStoryMentionDraft = create<State>((set, get) => ({
  draft: null,
  completed: null,
  begin: (draft) => set({ draft, completed: null }),
  finish: (mentions) => set({ completed: mentions }),
  discard: () => set({ draft: null, completed: null }),
  take: () => {
    const completed = get().completed;
    set({ draft: null, completed: null });
    return completed;
  },
}));
