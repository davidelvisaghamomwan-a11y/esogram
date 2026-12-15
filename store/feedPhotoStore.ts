/**
 * Photo feed state (Zustand + AsyncStorage).
 *
 * Likes and saves already have one owner: `feedStore`. This store keeps the
 * photo-only UI state around them, so there is still one source of truth:
 *   - `posts`          a session cache of the photo cards the feed rendered
 *   - `likedIds`/`savedIds` mirrors of feedStore, kept in step by a subscription
 *   - `showTags`       which post is showing its tag chips
 *   - `altPostId`      which post has the Alt Text sheet open
 *   - `carouselIndex`  the slide each carousel is on
 *
 * Photo settings:
 *   - High Quality Upload: keep the original file, do not downscale on upload.
 *   - Auto Alt Text: ask for generated alt text when the file has none.
 * The Hide Like Counts switch stays in `settingsStore`, with the rest of the
 * privacy choices, so the whole app reads the same value.
 */
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { loadAccountState, saveAccountState } from '@/lib/accountPersistence';
import { create } from 'zustand';
import type { FeedPost } from '@/lib/feed';
import { useFeedStore } from '@/store/feedStore';

type FeedPhotoState = {
  posts: FeedPost[];
  likedIds: Record<string, boolean>;
  savedIds: string[];
  /** Post id with visible tag chips, or null. */
  showTags: string | null;
  /** Post id whose Alt Text sheet is open, or null. */
  altPostId: string | null;
  carouselIndex: Record<string, number>;
  highQualityUpload: boolean;
  autoAltText: boolean;

  rememberPosts: (posts: FeedPost[]) => void;
  toggleTags: (postId: string) => void;
  openAltText: (postId: string | null) => void;
  setCarouselIndex: (postId: string, index: number) => void;
  setHighQualityUpload: (value: boolean) => void;
  setAutoAltText: (value: boolean) => void;
  hydrate: () => Promise<void>;
  reset: () => void;
};

function save(state: FeedPhotoState) {
  void saveAccountState('feedPhotoPreferences', {
    highQualityUpload: state.highQualityUpload,
    autoAltText: state.autoAltText,
  });
}

export const useFeedPhotoStore = create<FeedPhotoState>((set, get) => ({
  posts: [],
  likedIds: {},
  savedIds: [],
  showTags: null,
  altPostId: null,
  carouselIndex: {},
  highQualityUpload: false,
  autoAltText: true,

  rememberPosts: (posts) => {
    if (!posts.length) return;
    set((state) => {
      const next = new Map(state.posts.map((post) => [post.id, post]));
      posts.forEach((post) => next.set(post.id, post));
      return { posts: [...next.values()] };
    });
  },

  toggleTags: (postId) => {
    set((state) => ({ showTags: state.showTags === postId ? null : postId }));
  },

  openAltText: (altPostId) => {
    set({ altPostId });
  },

  setCarouselIndex: (postId, index) => {
    set((state) => ({ carouselIndex: { ...state.carouselIndex, [postId]: index } }));
  },

  setHighQualityUpload: (highQualityUpload) => {
    set({ highQualityUpload });
    save(get());
  },

  setAutoAltText: (autoAltText) => {
    set({ autoAltText });
    save(get());
  },

  hydrate: async () => {
    const result = await loadAccountState<Partial<Pick<FeedPhotoState, 'highQualityUpload' | 'autoAltText'>>>('feedPhotoPreferences', {});
    if (result.uid && auth?.currentUser?.uid !== result.uid) return;
    set({
      highQualityUpload: result.value.highQualityUpload ?? false,
      autoAltText: result.value.autoAltText ?? true,
    });
  },

  reset: () => {
    set({
      posts: [],
      likedIds: {},
      savedIds: [],
      showTags: null,
      altPostId: null,
      carouselIndex: {},
      highQualityUpload: false,
      autoAltText: true,
    });
    // Account preferences remain saved in D1 for the next login.
  },
}));

/*
 * One like store, one save store. The photo store only mirrors them for the
 * cards that read photo state directly.
 */
function syncFromFeed() {
  const feed = useFeedStore.getState();
  useFeedPhotoStore.setState({ likedIds: { ...feed.likedIds }, savedIds: [...feed.savedIds] });
}

syncFromFeed();
useFeedStore.subscribe((state, previous) => {
  if (state.likedIds === previous.likedIds && state.savedIds === previous.savedIds) return;
  useFeedPhotoStore.setState({ likedIds: { ...state.likedIds }, savedIds: [...state.savedIds] });
});

/** Delegates: likes and saves still write to feedStore, which calls the API. */
export const feedPhotoActions = {
  toggleLike: (postId: string) => useFeedStore.getState().toggleLike(postId),
  toggleSave: (postId: string) => useFeedStore.getState().toggleSave(postId),
};


if (auth) {
  onAuthStateChanged(auth, () => {
    useFeedPhotoStore.setState({ posts: [], likedIds: {}, savedIds: [], showTags: null, altPostId: null, carouselIndex: {}, highQualityUpload: false, autoAltText: true });
    void useFeedPhotoStore.getState().hydrate();
  });
}
