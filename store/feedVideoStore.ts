/**
 * Feed video preferences (Zustand + D1 account settings).
 *
 * One video plays at a time. `currentPlayingId` is the post id that owns the
 * visible video; the feed sets it from `onViewableItemsChanged`, and every
 * other card pauses. The mute choice is global on purpose: unmuting one feed
 * video unmutes the next one too.
 *
 * Preferences saved to the signed-in account:
 *   autoplay   - ON: a visible video starts. OFF: a play button waits for a tap.
 *   dataSaver  - ON: ask for a lower quality source when the URL supports it.
 *   muted      - ON by default, so a feed never makes a sudden sound.
 */
import { create } from 'zustand';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { loadAccountState, saveAccountState } from '@/lib/accountPersistence';
import type { FeedPost } from '@/lib/feed';

type FeedVideoState = {
  /** Post id of the one video allowed to play, or null when none is visible. */
  currentPlayingId: string | null;
  isMutedGlobal: boolean;
  autoplay: boolean;
  dataSaver: boolean;
  /** Feed posts seen this session, so a video deep link can open its card. */
  cachedPosts: Record<string, FeedPost>;

  setPlaying: (postId: string | null) => void;
  toggleMute: () => void;
  setMuted: (value: boolean) => void;
  setAutoplay: (value: boolean) => void;
  setDataSaver: (value: boolean) => void;
  rememberPost: (post: FeedPost) => void;
  hydrate: () => Promise<void>;
  reset: () => void;
};

function save(state: FeedVideoState) {
  void saveAccountState('feedVideoPreferences', {
    isMutedGlobal: state.isMutedGlobal,
    autoplay: state.autoplay,
    dataSaver: state.dataSaver,
  });
}

export const useFeedVideoStore = create<FeedVideoState>((set, get) => ({
  currentPlayingId: null,
  isMutedGlobal: true,
  autoplay: true,
  dataSaver: false,
  cachedPosts: {},

  setPlaying: (currentPlayingId) => {
    if (get().currentPlayingId === currentPlayingId) return;
    set({ currentPlayingId });
  },

  toggleMute: () => {
    const isMutedGlobal = !get().isMutedGlobal;
    set({ isMutedGlobal });
    save(get());
  },

  setMuted: (isMutedGlobal) => {
    set({ isMutedGlobal });
    save(get());
  },

  setAutoplay: (autoplay) => {
    set({ autoplay });
    save(get());
  },

  setDataSaver: (dataSaver) => {
    set({ dataSaver });
    save(get());
  },

  rememberPost: (post) => {
    set((state) =>
      state.cachedPosts[post.id] === post
        ? state
        : { cachedPosts: { ...state.cachedPosts, [post.id]: post } }
    );
  },

  hydrate: async () => {
    const result = await loadAccountState<Partial<Pick<FeedVideoState, 'isMutedGlobal' | 'autoplay' | 'dataSaver'>>>('feedVideoPreferences', {});
    if (result.uid && auth?.currentUser?.uid !== result.uid) return;
    set({
      isMutedGlobal: result.value.isMutedGlobal ?? true,
      autoplay: result.value.autoplay ?? true,
      dataSaver: result.value.dataSaver ?? false,
    });
  },

  reset: () => {
    set({ currentPlayingId: null, isMutedGlobal: true, autoplay: true, dataSaver: false, cachedPosts: {} });
  },
}));


if (auth) {
  onAuthStateChanged(auth, () => {
    useFeedVideoStore.getState().reset();
    void useFeedVideoStore.getState().hydrate();
  });
}
