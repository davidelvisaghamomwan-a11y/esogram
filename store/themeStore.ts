/**
 * Chat themes, wallpapers and quick reactions — the Theme door to the DM store.
 *
 * One copy of the state: the values live on the thread in
 * `store/dmStore.ts`, so the chat, the details screen and the three pickers
 * cannot disagree.
 *
 *   theme       shared by both people; a change writes a system line in the chat
 *   wallpaper   yours only; sits over the theme background
 *   quickEmoji  yours only; the emoji a double-tap sends
 *
 * The brief's `themes: { [threadId]: Theme }` is `useChatTheme(threadId)`.
 */
import { useDmStore } from '@/store/dmStore';
import { useProfileStore } from '@/store/profileStore';
import {
  themeById,
  suggestedEmoji,
  type ChatTheme,
  type ThemeId,
  type WallpaperConfig,
} from '@/data/mockThemes';
import type { DmThread } from '@/lib/dmData';

/** The theme of one chat, with the Default fallback. */
export function useChatTheme(threadId: string): ChatTheme {
  const id = useDmStore((state) => state.threads.find((item) => item.id === threadId)?.theme);
  return themeById(id);
}

/** The wallpaper of one chat, or undefined. */
export function useChatWallpaper(threadId: string): WallpaperConfig | undefined {
  return useDmStore((state) => state.threads.find((item) => item.id === threadId)?.wallpaper);
}

/** The emoji a double-tap sends here: your pick, else the theme's. */
export function useQuickEmoji(threadId: string): string {
  return useDmStore((state) => {
    const thread = state.threads.find((item) => item.id === threadId);
    return suggestedEmoji(thread?.theme, thread?.quickEmoji);
  });
}

export type ThemeActions = {
  /** Applies for both people and writes the system line. */
  setTheme: (threadId: string, theme: ChatTheme) => void;
  setWallpaper: (threadId: string, wallpaper: WallpaperConfig | null) => void;
  removeWallpaper: (threadId: string) => void;
  setEmoji: (threadId: string, emoji: string) => void;
};

export function useThemeActions(): ThemeActions {
  return {
    setTheme: (threadId, theme) => {
      const thread: DmThread | undefined = useDmStore
        .getState()
        .threads.find((item) => item.id === threadId);
      const me = useProfileStore.getState().me;
      const other = thread?.members.find((member) => member !== me);
      useDmStore.getState().applyTheme(threadId, theme.id as ThemeId, theme.name, me);
      // The other person's app receives the same event over the socket.
      void other;
    },
    setWallpaper: (threadId, wallpaper) => {
      useDmStore.getState().setWallpaper(threadId, wallpaper);
    },
    removeWallpaper: (threadId) => {
      useDmStore.getState().setWallpaper(threadId, null);
    },
    setEmoji: (threadId, emoji) => {
      useDmStore.getState().setQuickEmoji(threadId, emoji);
    },
  };
}
