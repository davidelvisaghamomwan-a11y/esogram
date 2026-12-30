/**
 * Feed state (Zustand + AsyncStorage).
 *
 * This is the one place a feed screen reads posts, likes, saves and comments
 * from. The shape is `FeedPost` from `lib/feed.ts`, so the same card works with
 * the Worker (`GET /api/home`) and with the accounts already on the device.
 *
 * Like and save are optimistic: the heart turns red on the same frame, then
 * `lib/feed.ts` sends POST /api/posts/:id/like. If the request fails the heart
 * goes back. The demo profile store mirrors every write, so a like here shows
 * on the profile, the saved grid and the post detail too.
 *
 * `AsyncStorage` keeps the "not interested" list: a hidden post stays hidden
 * after a relaunch.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useMemo } from 'react';
import { create } from 'zustand';
import {
  isFeedApiConfigured,
  loadHomeFeed,
  setPostLiked,
  setPostSaved,
  loadSavedPosts as fetchSavedPosts,
  type FeedComment,
  type FeedPost,
  setPostReposted,
} from '@/lib/feed';
import type { ProfilePost } from '@/lib/profileData';
import { canSeeCloseFriendsContent } from '@/store/closeFriendsStore';
import { useProfileStore } from '@/store/profileStore';
import { guardRestrictedAction } from '@/lib/restrictedActions';
import { likeCommentRequest } from '@/lib/commentApi';
import { markLocalLikeChange } from '@/lib/liveCounts';

/** Page size for the first load and for "load more". */
export const FEED_PAGE_SIZE = 10;

export type FeedSource = 'd1' | 'demo' | 'empty';

export type FeedToast = {
  id: number;
  text: string;
  /** Present when the toast offers "View saved". */
  savedPostId?: string;
};

export type FeedState = {
  posts: FeedPost[];
  /** Posts dismissed with "Not interested"; never shown again. */
  hiddenIds: string[];
  /** Temporarily hidden while the server confirms deletion. */
  pendingDeleteIds: string[];
  /** postId -> true when the signed-in user likes it. */
  likedIds: Record<string, boolean>;
  /** postId list, newest first. */
  savedIds: string[];
  /** postId -> its comments, oldest first. */
  comments: Record<string, FeedComment[]>;
  /** postId -> caption edited on this device, so a screen that keeps its own
   *  list of posts still shows the new words after an edit. */
  captions: Record<string, string>;
  /** commentId -> true when the signed-in user likes that comment. */
  commentLikes: Record<string, boolean>;
  status: 'idle' | 'loading' | 'ready';
  refreshing: boolean;
  loadingMore: boolean;
  cursor: string | null;
  page: number;
  source: FeedSource;
  toast: FeedToast | null;
  lastError: string | null;

  load: () => Promise<void>;
  refresh: () => Promise<void>;
  loadMore: () => Promise<void>;
  loadSaved: () => Promise<void>;
  toggleLike: (postId: string) => void;
  toggleSave: (postId: string) => void;
  /** Create or remove a repost. Updates the count and the home feed at once. */
  toggleRepost: (postId: string) => void;
  addComment: (postId: string, text: string) => void;
  /** Replace a post's canonical comment list so preview, count and sheet match. */
  setPostComments: (postId: string, comments: FeedComment[]) => void;
  toggleCommentLike: (commentId: string) => void;
  /** Write a new caption into the device copy of a post. */
  updateCaption: (postId: string, caption: string) => void;
  /** Keep caption, tags and location in step after an edit. */
  updatePostEdits: (
    postId: string,
    patch: Partial<Pick<FeedPost, 'caption' | 'location' | 'locationId' | 'taggedUsers'>>
  ) => void;
  hidePost: (postId: string) => void;
  /** Clear the mark that kept a post out of the feed, after a restore. */
  unhide: (postId: string) => void;
  removePost: (postId: string) => void;
  /** Show a post the user just made at the top of the feed at once. */
  prependPost: (post: FeedPost) => void;
  /** Id and time of the last post added with `prependPost`, kept at the top. */
  lastPrepend: { id: string; at: number } | null;
  showToast: (text: string, savedPostId?: string) => void;
  clearToast: () => void;
};

/* -------------------------------------------------------------------------- */
/* Demo posts: the seeded accounts on the device                              */
/* -------------------------------------------------------------------------- */

function toComment(comment: {
  id: string;
  username: string;
  text: string;
  createdAt: string;
}): FeedComment {
  return {
    id: comment.id,
    userId: comment.username,
    username: comment.username,
    text: comment.text,
    createdAt: comment.createdAt,
  };
}

/** Turns one seeded profile post into the same shape the Worker returns. */
export function mapProfilePost(
  post: ProfilePost,
  options: {
    liked?: boolean;
    saved?: boolean;
    comments?: FeedComment[];
    author?: { id: string; avatar: string; isVerified: boolean };
  } = {}
): FeedPost {
  const base: FeedPost = {
    id: post.id,
    author: {
      id: options.author?.id ?? post.username,
      username: post.username,
      avatar: options.author?.avatar ?? post.image,
      isVerified: options.author?.isVerified,
    },
    media: post.media?.length
      ? post.media.map((media, index) => ({ ...media, id: `${post.id}-media-${index}` }))
      : [{
        id: `${post.id}-media-0`,
        type: 'image',
        url: post.image,
        width: 1080,
        // A post photo is shown at 4:5, not a square.
        height: 1350,
        altText: `${post.username}: ${post.caption}`,
      }],
    image: post.image,
    caption: post.caption,
    tags: post.hashtags,
    mentions: (post.caption.match(/@[\w.]+/g) ?? []).map((value) => value.slice(1)),
    taggedUsers: post.tagged,
    createdAt: post.createdAt,
    likes: post.likes,
    likedByMe: Boolean(options.liked),
    savedByMe: Boolean(options.saved),
    comments: options.comments ?? [],
    location: post.locationName,
    locationId: post.locationId,
    audience: post.audience,
    gifts: Number(post.gifts ?? 0),
  };
  return base;
}

/** All seeded posts, newest first, as feed posts. */
export function demoFeedPosts(): FeedPost[] {
  const profile = useProfileStore.getState();
  return [...profile.posts]
    .filter(
      (post) =>
        post.audience !== 'close_friends' ||
        canSeeCloseFriendsContent(post.username, profile.me)
    )
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .map((post) => {
      const user = profile.users[post.username];
      const comments = (profile.comments[post.id] ?? []).map(toComment);
      return mapProfilePost(post, {
        liked: Boolean(profile.likedPosts[post.id]),
        saved: profile.savedPostIds.includes(post.id),
        comments,
        author: user
          ? { id: user.id, avatar: user.avatar, isVerified: user.isVerified }
          : undefined,
      });
    });
}

/** One post by id, from the feed or from the seeded accounts. */
export function findPost(post: FeedPost[], postId: string): FeedPost | undefined {
  const local = post.find((item) => item.id === postId);
  if (local) return local;
  return demoFeedPosts().find((item) => item.id === postId);
}

/* -------------------------------------------------------------------------- */
/* Store                                                                      */
/* -------------------------------------------------------------------------- */

function mergeRemote(posts: FeedPost[], hiddenIds: string[]): FeedPost[] {
  return posts
    .filter((post) => !hiddenIds.includes(post.id))
    .map((post) => ({
      ...post,
      likes: Number(post.likes ?? 0),
      // Keep the canonical comments returned with the feed post.
      comments: Array.isArray(post.comments) ? post.comments : [],
    }));
}

export const useFeedStore = create<FeedState>()((set, get) => ({
  posts: [],
  lastPrepend: null,
  hiddenIds: [],
  pendingDeleteIds: [],
  likedIds: {},
  savedIds: [],
  comments: {},
  commentLikes: {},
  captions: {},
  status: 'idle',
  refreshing: false,
  loadingMore: false,
  cursor: null,
  page: 0,
  source: 'empty',
  toast: null,
  lastError: null,

  load: async () => {
    if (get().status === 'loading') return;
    set({ status: 'loading', lastError: null });

    const profile = useProfileStore.getState();
    let savedIds = [...profile.savedPostIds];
    const likedIds: Record<string, boolean> = { ...profile.likedPosts };
    const comments: Record<string, FeedComment[]> = {};

    for (const post of profile.posts) {
      const list = profile.comments[post.id];
      if (list?.length) comments[post.id] = list.map(toComment);
    }

    let page: Awaited<ReturnType<typeof loadHomeFeed>> | null = null;
    if (isFeedApiConfigured) {
      try {
        page = await loadHomeFeed(null, FEED_PAGE_SIZE);
      } catch {
        page = null;
      }
    }

    const hidden = get().hiddenIds;

    if (page && page.source === 'd1') {
      const posts = mergeRemote(page.posts, hidden).map((post) => ({
        ...post,
        likedByMe: Boolean(likedIds[post.id] ?? post.likedByMe),
        savedByMe: savedIds.includes(post.id) || post.savedByMe,
      }));
      for (const post of posts) {
        if (post.comments.length) comments[post.id] = post.comments;
      }
      savedIds = [...new Set([...savedIds, ...posts.filter((post) => post.savedByMe).map((post) => post.id)])];
      set({
        posts,
        savedIds,
        likedIds,
        comments,
        status: 'ready',
        source: posts.length ? 'd1' : 'empty',
        cursor: page.cursor,
        page: 1,
      });
      return;
    }

    const demo = demoFeedPosts().filter((post) => !hidden.includes(post.id));
    set({
      posts: demo,
      savedIds,
      likedIds,
      comments,
      status: 'ready',
      source: demo.length ? 'demo' : 'empty',
      cursor: null,
      page: 1,
    });
  },

  prependPost: (post) =>
    set((state) => ({
      posts: [post, ...state.posts.filter((item) => item.id !== post.id)],
      lastPrepend: { id: post.id, at: Date.now() },
    })),

  refresh: async () => {
    set({ refreshing: true });
    await get().load();
    set({ refreshing: false });
  },

  loadMore: async () => {
    const { cursor, loadingMore, source, posts } = get();
    if (loadingMore || !cursor || source !== 'd1') return;
    set({ loadingMore: true });
    try {
      const page = await loadHomeFeed(cursor, FEED_PAGE_SIZE);
      const hidden = get().hiddenIds;
      const incoming = mergeRemote(page.posts, hidden).filter(
        (post) => !posts.some((item) => item.id === post.id)
      );
      set((state) => {
        const comments = { ...state.comments };
        for (const post of incoming) {
          if (post.comments.length) comments[post.id] = post.comments;
        }
        return {
          posts: [...state.posts, ...incoming],
          comments,
          cursor: page.cursor,
          page: state.page + 1,
        };
      });
    } catch {
      // Keep the cursor so the next scroll tries again.
    } finally {
      set({ loadingMore: false });
    }
  },

  loadSaved: async () => {
    if (!isFeedApiConfigured) return;
    try {
      const savedPosts = await fetchSavedPosts();
      const savedIds = savedPosts.map((post) => post.id);
      set((state) => ({
        savedIds,
        posts: [
          ...savedPosts,
          ...state.posts.filter((post) => !savedIds.includes(post.id)),
        ],
        lastError: null,
      }));
      useProfileStore.setState({ savedPostIds: savedIds });
    } catch (error) {
      set({ lastError: error instanceof Error ? error.message : 'Could not load saved posts' });
    }
  },

  toggleLike: (postId) => {
    if (!guardRestrictedAction('like')) return;
    markLocalLikeChange(postId);
    const state = get();
    const wasLiked = state.likedIds[postId] ?? state.posts.find((post) => post.id === postId)?.likedByMe ?? false;
    const liked = !wasLiked;
    const before = get().posts;

    set((state) => ({
      likedIds: { ...state.likedIds, [postId]: liked },
      posts: state.posts.map((post) =>
        post.id === postId
          ? {
              ...post,
              likedByMe: liked,
              likes: Math.max(0, post.likes + (liked ? 1 : -1)),
            }
          : post
      ),
    }));

    // Keep the profile, saved grid and post detail on the same number.
    const profile = useProfileStore.getState();
    if (profile.posts.some((post) => post.id === postId)) {
      const already = Boolean(profile.likedPosts[postId]);
      if (already !== liked) profile.toggleLikePost(postId);
    }

    if (!isFeedApiConfigured) return;
    setPostLiked(postId, liked).catch(() => {
      set({ posts: before, likedIds: { ...get().likedIds, [postId]: !liked } });
    });
  },

  toggleSave: (postId) => {
    const current = get();
    const wasSaved = current.savedIds.includes(postId) || Boolean(current.posts.find((post) => post.id === postId)?.savedByMe);
    const saved = !wasSaved;
    const before = current.savedIds;

    set((state) => ({
      savedIds: saved ? [postId, ...state.savedIds] : state.savedIds.filter((id) => id !== postId),
      posts: state.posts.map((post) =>
        post.id === postId ? { ...post, savedByMe: saved } : post
      ),
      toast: {
        id: Date.now(),
        text: saved ? 'Saved to Saved' : 'Removed from saved',
        savedPostId: saved ? postId : undefined,
      },
    }));

    const profile = useProfileStore.getState();
    if (profile.savedPostIds.includes(postId) !== saved) profile.toggleSave(postId);

    if (!isFeedApiConfigured) return;
    setPostSaved(postId, saved).catch(() => {
      set({ savedIds: before });
      const currentProfile = useProfileStore.getState();
      if (currentProfile.savedPostIds.includes(postId) !== wasSaved) currentProfile.toggleSave(postId);
    });
  },

  toggleRepost: (postId) => {
    const state = get();
    const target = state.posts.find((post) => post.id === postId);
    if (!target) return;
    const profile = useProfileStore.getState();
    const username = profile.me;
    const account = profile.users[username];
    const next = !target.repostedByMe;
    const before = state.posts;

    set({
      posts: next
        ? [
            {
              ...target,
              repostedByMe: true,
              reposts: (target.reposts ?? 0) + (target.repostedByMe ? 0 : 1),
              repostedBy: { username, avatar: account?.avatar, repostedAt: new Date().toISOString() },
            },
            ...state.posts.map((post) =>
              post.id === postId
                ? { ...post, repostedByMe: true, reposts: (post.reposts ?? 0) + (post.repostedByMe ? 0 : 1) }
                : post
            ),
          ]
        : state.posts
            .filter((post) => !(post.id === postId && post.repostedBy?.username === username && post.repostedByMe !== false))
            .map((post) =>
              post.id === postId
                ? { ...post, repostedByMe: false, reposts: Math.max(0, (post.reposts ?? 0) - (post.repostedByMe ? 1 : 0)) }
                : post
            ),
      toast: next
        ? { id: Date.now(), text: 'Reposted! This post is now in your feed.' }
        : { id: Date.now(), text: 'Repost removed' },
    });

    if (!isFeedApiConfigured) return;
    setPostReposted(postId, next).catch(() => {
      set({ posts: before, toast: { id: Date.now(), text: 'Could not update repost' } });
    });
  },

  addComment: (postId, text) => {
    if (!guardRestrictedAction('comment')) return;
    const body = text.trim();
    if (!body) return;
    useProfileStore.getState().addComment(postId, body);
    const list = useProfileStore.getState().comments[postId] ?? [];
    set((state) => ({
      comments: { ...state.comments, [postId]: list.map(toComment) },
      posts: state.posts.map((post) =>
        post.id === postId ? { ...post, comments: list.map(toComment) } : post
      ),
    }));
  },

  setPostComments: (postId, list) =>
    set((state) => {
      const existing = state.comments[postId];
      const same =
        existing &&
        existing.length === list.length &&
        existing.every((comment, index) => {
          const next = list[index];
          return (
            comment.id === next.id &&
            comment.username === next.username &&
            comment.text === next.text &&
            (comment.parentId ?? null) === (next.parentId ?? null) &&
            (comment.avatarUrl ?? '') === (next.avatarUrl ?? '')
          );
        });
      if (same) return state;
      return {
        comments: { ...state.comments, [postId]: list },
        posts: state.posts.map((post) =>
          post.id === postId ? { ...post, comments: list } : post
        ),
      };
    }),

  toggleCommentLike: (commentId) => {
    if (!guardRestrictedAction('like')) return;
    const liked = !get().commentLikes[commentId];
    set((state) => ({
      commentLikes: { ...state.commentLikes, [commentId]: liked },
    }));
    likeCommentRequest(commentId, liked).catch(() => {});
  },

  updateCaption: (postId, caption) =>
    set((state) => ({
      captions: { ...state.captions, [postId]: caption },
      posts: state.posts.map((post) =>
        post.id === postId ? { ...post, caption } : post
      ),
    })),

  updatePostEdits: (postId, patch) =>
    set((state) => ({
      captions: patch.caption !== undefined ? { ...state.captions, [postId]: patch.caption } : state.captions,
      posts: state.posts.map((post) =>
        post.id === postId ? { ...post, ...patch } : post
      ),
    })),

  hidePost: (postId) =>
    set((state) => ({
      hiddenIds: state.hiddenIds.includes(postId)
        ? state.hiddenIds
        : [...state.hiddenIds, postId],
      posts: state.posts.filter((post) => post.id !== postId),
      toast: { id: Date.now(), text: 'Post hidden. You will see fewer posts like this.' },
    })),

  removePost: (postId) =>
    set((state) => ({
      posts: state.posts.filter((post) => post.id !== postId),
      hiddenIds: [...state.hiddenIds, postId],
      toast: { id: Date.now(), text: 'Post deleted.' },
    })),

  unhide: (postId) =>
    set((state) => ({
      hiddenIds: state.hiddenIds.filter((id) => id !== postId),
    })),

  showToast: (text, savedPostId) =>
    set({ toast: { id: Date.now(), text, savedPostId } }),

  clearToast: () => set({ toast: null }),
}));

/* -------------------------------------------------------------------------- */
/* AsyncStorage: the hidden list survives a relaunch                          */
/* -------------------------------------------------------------------------- */

const STORAGE_KEY = 'instaclone.feed.v1';
const canPersist = typeof window !== 'undefined';
let hydrated = false;

async function hydrateHidden() {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (raw) {
      const saved = JSON.parse(raw) as { hiddenIds?: string[] };
      if (Array.isArray(saved.hiddenIds)) {
        useFeedStore.setState((state) => ({
          hiddenIds: saved.hiddenIds ?? [],
          posts: state.posts.filter((post) => !(saved.hiddenIds ?? []).includes(post.id)),
        }));
      }
    }
  } catch {
    // A corrupt value simply starts with nothing hidden.
  } finally {
    hydrated = true;
  }
}

if (canPersist) {
  void hydrateHidden();
  useFeedStore.subscribe((state) => {
    if (!hydrated) return;
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ hiddenIds: state.hiddenIds })).catch(
      () => {}
    );
  });
}

/* -------------------------------------------------------------------------- */
/* Hooks                                                                      */
/* -------------------------------------------------------------------------- */

/** One post by id, from the feed first and the seeded accounts second. */
export function usePost(postId: string | undefined): FeedPost | undefined {
  const feedPosts = useFeedStore((state) => state.posts);
  const profilePosts = useProfileStore((state) => state.posts);
  const users = useProfileStore((state) => state.users);
  const likedPosts = useProfileStore((state) => state.likedPosts);
  const savedPostIds = useProfileStore((state) => state.savedPostIds);
  const commentMap = useProfileStore((state) => state.comments);

  return useMemo(() => {
    if (!postId) return undefined;
    const fromFeed = feedPosts.find((post) => post.id === postId);
    if (fromFeed) return fromFeed;
    const seeded = profilePosts.find((post) => post.id === postId);
    if (!seeded) return undefined;
    if (
      seeded.audience === 'close_friends' &&
      !canSeeCloseFriendsContent(seeded.username, useProfileStore.getState().me)
    ) {
      return undefined;
    }
    const user = users[seeded.username];
    return mapProfilePost(seeded, {
      liked: Boolean(likedPosts[postId]),
      saved: savedPostIds.includes(postId),
      comments: (commentMap[postId] ?? []).map(toComment),
      author: user
        ? { id: user.id, avatar: user.avatar, isVerified: user.isVerified }
        : undefined,
    });
  }, [postId, feedPosts, profilePosts, users, likedPosts, savedPostIds, commentMap]);
}

/** The comments of one post, oldest first. */
export function usePostComments(postId: string | undefined): FeedComment[] {
  const fromStore = useFeedStore((state) => (postId ? state.comments[postId] : undefined));
  const fromProfile = useProfileStore((state) => (postId ? state.comments[postId] : undefined));
  return useMemo(() => {
    if (fromStore?.length) return fromStore;
    if (fromProfile?.length) return fromProfile.map(toComment);
    return [];
  }, [fromStore, fromProfile]);
}
