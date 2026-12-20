/**
 * Feed video state (Zustand + AsyncStorage).
 *
 * One video plays at a time. `currentPlayingId` is the post id that owns the
 * visible video; the feed sets it from `onViewableItemsChanged`, and every
 * other card pauses. The mute choice is global on purpose: unmuting one feed
 * video unmutes the next one too.
 *
 * Settings saved on the device:
 *   autoplay   - ON: a visible video starts. OFF: a play button waits for a tap.
 *   dataSaver  - ON: ask for a lower quality source when the URL supports it.
 *   muted      - ON by default, so a feed never makes a sudden sound.
 *   videoHeaderOverlay - ON: draw the username and audio line over feed videos.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import type { FeedPost } from '@/lib/feed';

const STORAGE_KEY = 'instaclone.feedVideo.v1';

type FeedVideoState = {
  /** Post id of the one video allowed to play, or null when none is visible. */
  currentPlayingId: string | null;
  isMutedGlobal: boolean;
  autoplay: boolean;
  dataSaver: boolean;
  /** Optional preloads wait until the saved preferences have been read. */
  preferencesHydrated: boolean;
  /** Draw the clickable username and audio line over video clips in the feed. */
  showVideoHeaderOverlay: boolean;
  /** Feed posts seen this session, so a video deep link can open its card. */
  cachedPosts: Record<string, FeedPost>;

  setPlaying: (postId: string | null) => void;
  toggleMute: () => void;
  setMuted: (value: boolean) => void;
  setAutoplay: (value: boolean) => void;
  setDataSaver: (value: boolean) => void;
  setShowVideoHeaderOverlay: (value: boolean) => void;
  rememberPost: (post: FeedPost) => void;
  /** Stores a whole grid page in one update, for the viewers opened from it. */
  rememberPosts: (posts: FeedPost[]) => void;
  hydrate: () => Promise<void>;
  reset: () => void;
};

function save(state: FeedVideoState) {
  AsyncStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      isMutedGlobal: state.isMutedGlobal,
      autoplay: state.autoplay,
      dataSaver: state.dataSaver,
      showVideoHeaderOverlay: state.showVideoHeaderOverlay,
    })
  ).catch(() => {});
}

export const useFeedVideoStore = create<FeedVideoState>((set, get) => ({
  currentPlayingId: null,
  isMutedGlobal: true,
  autoplay: true,
  dataSaver: false,
  preferencesHydrated: false,
  showVideoHeaderOverlay: true,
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

  setShowVideoHeaderOverlay: (showVideoHeaderOverlay) => {
    set({ showVideoHeaderOverlay });
    save(get());
  },

  rememberPost: (post) => {
    set((state) =>
      state.cachedPosts[post.id] === post
        ? state
        : { cachedPosts: { ...state.cachedPosts, [post.id]: post } }
    );
  },

  rememberPosts: (posts) => {
    if (!posts.length) return;
    set((state) => {
      let changed = false;
      const cachedPosts = { ...state.cachedPosts };
      for (const post of posts) {
        if (cachedPosts[post.id] === post) continue;
        cachedPosts[post.id] = post;
        changed = true;
      }
      return changed ? { cachedPosts } : state;
    });
  },

  hydrate: async () => {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as Partial<{
        isMutedGlobal: boolean;
        autoplay: boolean;
        dataSaver: boolean;
        showVideoHeaderOverlay: boolean;
      }>;
      set({
        isMutedGlobal: saved.isMutedGlobal ?? true,
        autoplay: saved.autoplay ?? true,
        dataSaver: saved.dataSaver ?? false,
        showVideoHeaderOverlay: saved.showVideoHeaderOverlay ?? true,
      });
    } catch {
      // Broken storage keeps the defaults: muted, autoplay on, full quality.
    } finally {
      set({ preferencesHydrated: true });
    }
  },

  reset: () => {
    set({
      currentPlayingId: null,
      isMutedGlobal: true,
      autoplay: true,
      dataSaver: false,
      showVideoHeaderOverlay: true,
    });
    AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
  },
}));
