/**
 * Profile state (Zustand + AsyncStorage).
 *
 * One store holds every profile the app can show, the follow graph, posts,
 * reels, highlights, saved items, collections and the archive. Screens read it
 * with selectors and call the actions below; a follow, save or edit shows on
 * every screen immediately because they all read the same store.
 *
 * `persist` keeps the state on the device, so a restart reopens the same saved
 * collection, follows and profile edits.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import {
  type ActivityItem,
  type ArchivePost,
  type ArchiveStory,
  type Highlight,
  type PostComment,
  type ProfileLink,
  type ProfilePost,
  type ProfileReel,
  type ProfileUser,
  type SavedCollection,
  type StorySlide,
} from '@/lib/profileData';
import { guardRestrictedAction } from '@/lib/restrictedActions';
import { isHeldByLocalChange, markLocalLikeChange, type LiveCounts } from '@/lib/liveCounts';

export type NotificationSettings = {
  likes: boolean;
  comments: boolean;
  follows: boolean;
  messages: boolean;
};

export type ProfileState = {
  /** Username of the signed-in account. */
  me: string;
  users: Record<string, ProfileUser>;
  /** username -> usernames it follows. */
  following: Record<string, string[]>;
  posts: ProfilePost[];
  reels: ProfileReel[];
  highlights: Highlight[];
  comments: Record<string, PostComment[]>;
  likedPosts: Record<string, boolean>;
  savedPostIds: string[];
  collections: SavedCollection[];
  archivePosts: ArchivePost[];
  archiveStories: ArchiveStory[];
  blocked: string[];
  activity: ActivityItem[];
  notifications: NotificationSettings;
  /** Saved profile link clicks, for GET /links/:id/stats later. */
  linkClicks: Record<string, number>;
  /** Story slides the viewer liked. */
  likedStories: Record<string, boolean>;
  likedReels: Record<string, boolean>;

  updateUser: (patch: Partial<ProfileUser>) => void;
  /** PUT /users/me/avatar — photo chosen in the picker. */
  updateAvatar: (uri: string) => void;
  replaceMe: (username: string) => void;
  setAuthenticatedProfile: (profile: { id: string; username: string; displayName: string; avatar: string; bio: string; website: string | null; gender?: string | null; pronouns?: string | null; isVerified?: boolean }) => void;
  /** Replaces the signed-in account's following list with the Worker answer. */
  syncFollowing: (username: string, usernames: string[]) => void;
  /** PUT /users/me { username }: moves every row that carries the handle. */
  renameMe: (nextUsername: string) => boolean;
  toggleFollow: (username: string) => void;
  /** DELETE /follow/:username from the other side (remove a follower). */
  removeFollower: (username: string) => void;
  /** Removes a username from a post's tagged list (tag privacy action). */
  removeTagFromPost: (postId: string, username: string) => void;
  addCollection: (name: string, cover: string, postIds?: string[]) => string;
  addToCollection: (collectionId: string, postId: string) => void;
  removeFromCollection: (collectionId: string, postId: string) => void;
  renameCollection: (collectionId: string, name: string) => void;
  deleteCollection: (collectionId: string) => void;
  toggleSave: (postId: string) => void;
  toggleLikePost: (postId: string) => void;
  /** Applies live like and comment counts; skips posts the viewer just changed. */
  applyLiveCounts: (counts: LiveCounts) => void;
  toggleLikeReel: (reelId: string) => void;
  toggleLikeStory: (storyId: string) => void;
  addComment: (postId: string, text: string) => void;
  /** POST /posts — used by the create flow. */
  addPost: (
    image: string,
    caption: string,
    meta?: {
      locationId?: string;
      locationName?: string;
      tagged?: string[];
      audience?: 'everyone' | 'close_friends' | 'friends' | 'subscribers' | 'only_me';
      media?: ProfilePost['media'];
    }
  ) => string;
  /** POST /reels — used by the create flow. */
  addReel: (
    image: string,
    caption: string,
    meta?: {
      video?: string;
      effectId?: string;
      audioId?: string;
      audioName?: string;
      videoVolume?: number;
      musicVolume?: number;
      tagged?: string[];
      location?: string;
      allowDownloads?: boolean;
      tagPins?: ProfileReel['tagPins'];
    }
  ) => string;
  /** Keeps the device copy in step after a caption edit. */
  updatePostCaption: (postId: string, caption: string) => void;
  updatePostEdits: (
    postId: string,
    patch: Partial<Pick<ProfilePost, 'caption' | 'locationName' | 'locationId'>>
  ) => void;
  updateReelCaption: (reelId: string, caption: string) => void;
  updateReelEdits: (
    reelId: string,
    patch: Partial<Pick<ProfileReel, 'caption' | 'tagPins' | 'tagged' | 'location' | 'locationId'>>
  ) => void;
  addLink: (title: string, url: string) => void;
  updateLink: (id: string, patch: Partial<ProfileLink>) => void;
  deleteLink: (id: string) => void;
  /** DELETE /users/me/links/:id, the name the edit screen uses. */
  removeLink: (id: string) => void;
  toggleLinkVisible: (id: string) => void;
  /** Moves a link one place up or down on the profile. */
  moveLink: (id: string, direction: -1 | 1) => void;
  trackLinkClick: (id: string) => void;
  addHighlight: (title: string, image: string, images?: string[]) => string;
  renameHighlight: (id: string, title: string) => void;
  deleteHighlight: (id: string) => void;
  /** POST /archive — the post leaves the profile and waits in the Archive. */
  /**
   * Moves a post into the archive. A Worker post is not in `posts`, so the
   * caller passes its picture and caption; without them the row would vanish
   * and the archive would stay empty.
   */
  archivePost: (
    postId: string,
    details?: { image?: string; caption?: string; username?: string }
  ) => void;
  restoreArchivePost: (id: string) => void;
  deleteArchivePost: (id: string) => void;
  /**
   * Removes the signed-in account's posts from this device. Pass the ids the
   * server confirmed, so a failed delete does not hide a post that still exists.
   */
  deleteAllPosts: (ids?: string[]) => void;
  blockUser: (username: string) => void;
  unblock: (username: string) => void;
  /**
   * Permanent deletion at the end of the 30-day window. It removes the profile,
   * posts, reels, highlights, comments and follow edges while keeping every
   * other account intact. Called by `accountDeleteStore` only after the window.
   */
  purgeDeletedUser: (username: string) => void;
  setNotification: (key: keyof NotificationSettings, value: boolean) => void;
  setPrivate: (value: boolean) => void;
  reset: () => void;
};

/** The state the store starts from; `reset` and the persist fallback use it. */
export function initialState() {
  return {
    me: '',
    users: {} as Record<string, ProfileUser>,
    following: {} as Record<string, string[]>,
    posts: [] as ProfilePost[],
    reels: [] as ProfileReel[],
    highlights: [] as Highlight[],
    comments: {} as Record<string, PostComment[]>,
    likedPosts: {} as Record<string, boolean>,
    savedPostIds: [] as string[],
    collections: [] as SavedCollection[],
    archivePosts: [] as ArchivePost[],
    archiveStories: [] as ArchiveStory[],
    blocked: [] as string[],
    activity: [] as ActivityItem[],
    notifications: { likes: true, comments: true, follows: true, messages: false },
    linkClicks: {} as Record<string, number>,
    likedStories: {} as Record<string, boolean>,
    likedReels: {} as Record<string, boolean>,
  };
}

/** Usernames that follow `username`, derived so a follow updates both lists. */
export function followersOf(state: Pick<ProfileState, 'users' | 'following'>, username: string): string[] {
  return Object.keys(state.users).filter(
    (candidate) => candidate !== username && (state.following[candidate] ?? []).includes(username)
  );
}

/** All post ids tagged with `tag`, including the seeded hashtag library. */
export function postsForHashtag(state: Pick<ProfileState, 'posts'>, tag: string): ProfilePost[] {
  const needle = tag.toLowerCase();
  return state.posts.filter(
    (post) => post.hashtags.some((item) => item.toLowerCase() === needle) || post.caption.toLowerCase().includes(`#${needle}`)
  );
}

export function postsForLocation(state: Pick<ProfileState, 'posts'>, locationId: string): ProfilePost[] {
  return state.posts.filter((post) => post.locationId === locationId);
}

export function reelsForAudio(state: Pick<ProfileState, 'reels'>, audioId: string): ProfileReel[] {
  return state.reels.filter((reel) => reel.audioId === audioId);
}

export const useProfileStore = create<ProfileState>()(
    (set, get) => ({
      ...initialState(),

      updateUser: (patch) =>
        set((state) => ({
          users: {
            ...state.users,
            [state.me]: { ...state.users[state.me], ...patch },
          },
        })),

      /** PUT /users/me/avatar: one field, so the screen updates immediately. */
      updateAvatar: (uri) =>
        set((state) => ({
          users: {
            ...state.users,
            [state.me]: { ...state.users[state.me], avatar: uri },
          },
        })),

      /** Switch Account: every profile screen reads `me`, so one write is enough. */
      replaceMe: (username) =>
        set((state) =>
          state.users[username] ? { me: username } : {}
        ),

      /** Bind profile state to the authenticated server identity. */
      setAuthenticatedProfile: (profile) => {
        const username = profile.username.trim().toLowerCase();
        if (!username) return;
        const current = get();
        const previous = current.users[current.me];
        // A local rename keeps the same account id, so it is not a switch:
        // the Worker still owns the handle and its data has to stay.
        const sameAccount = Boolean(previous?.id && previous.id === profile.id);
        const switched = Boolean(current.me && current.me !== username) && !sameAccount;
        const local = switched ? undefined : (current.users[username] ?? previous);
        const user: ProfileUser = {
          id: profile.id,
          username,
          displayName: profile.displayName || username,
          avatar: profile.avatar || local?.avatar || '',
          bio: profile.bio || '',
          website: profile.website ?? null,
          // Gender and pronouns come from the Worker. An older account that
          // never saved them keeps the values already on the device.
          pronouns: profile.pronouns ?? local?.pronouns ?? '',
          gender: profile.gender ?? local?.gender ?? '',
          isPrivate: local?.isPrivate ?? false,
          isVerified: Boolean(profile.isVerified),
          links: local?.links ?? [],
        };
        set({
          me: username,
          users: { ...(switched ? {} : current.users), [username]: user },
          ...(switched ? {
            following: {}, posts: [], reels: [], highlights: [], comments: {},
            likedPosts: {}, savedPostIds: [], collections: [], archivePosts: [],
            archiveStories: [], blocked: [], activity: [], linkClicks: {},
            likedStories: {}, likedReels: {},
          } : {}),
        });
      },

      syncFollowing: (username, usernames) =>
        set((state) => {
          if (state.me !== username) return {};
          const unique = Array.from(new Set(usernames.filter((name) => typeof name === 'string' && name && name !== username)));
          return { following: { ...state.following, [username]: unique } };
        }),

      renameMe: (nextUsername) => {
        const next = nextUsername.trim().toLowerCase();
        const state = get();
        const current = state.users[state.me];
        if (!current || !next || next === state.me) return false;
        if (state.users[next]) return false;

        const renamed: ProfileUser = { ...current, username: next };
        const users = { ...state.users };
        delete users[state.me];
        users[next] = renamed;

        const following: Record<string, string[]> = {};
        for (const [handle, list] of Object.entries(state.following)) {
          const mapped = list.map((item) => (item === state.me ? next : item));
          following[handle === state.me ? next : handle] = mapped;
        }

        set({
          me: next,
          users,
          following,
          posts: state.posts.map((post) =>
            post.username === state.me ? { ...post, username: next } : {
              ...post,
              tagged: post.tagged.map((tag) => (tag === state.me ? next : tag)),
            }
          ),
          reels: state.reels.map((reel) =>
            reel.username === state.me ? { ...reel, username: next } : reel
          ),
          highlights: state.highlights.map((highlight) =>
            highlight.ownerUsername === state.me ? { ...highlight, ownerUsername: next } : highlight
          ),
        });
        return true;
      },

      /** POST /follow/:username or DELETE /follow/:username. */
      toggleFollow: (username) => {
        if (!guardRestrictedAction('follow')) return;
        set((state) => {
          if (username === state.me || !state.users[username]) return {};
          const current = state.following[state.me] ?? [];
          const next = current.includes(username)
            ? current.filter((item) => item !== username)
            : [...current, username];
          return { following: { ...state.following, [state.me]: next } };
        });
      },

      removeFollower: (username) =>
        set((state) => ({
          following: {
            ...state.following,
            [username]: (state.following[username] ?? []).filter((item) => item !== state.me),
          },
        })),

      removeTagFromPost: (postId, username) =>
        set((state) => ({
          posts: state.posts.map((post) =>
            post.id === postId
              ? { ...post, tagged: post.tagged.filter((item) => item !== username) }
              : post
          ),
        })),

      addCollection: (name, cover, postIds = []) => {
        const id = `collection-${Date.now()}`;
        set((state) => ({
          collections: [
            { id, ownerUsername: state.me, name: name.trim().slice(0, 30) || 'New collection', cover, postIds },
            ...state.collections,
          ],
        }));
        return id;
      },

      addToCollection: (collectionId, postId) =>
        set((state) => ({
          collections: state.collections.map((collection) =>
            collection.id === collectionId && !collection.postIds.includes(postId)
              ? { ...collection, postIds: [postId, ...collection.postIds] }
              : collection
          ),
        })),

      removeFromCollection: (collectionId, postId) =>
        set((state) => ({
          collections: state.collections.map((collection) =>
            collection.id === collectionId
              ? { ...collection, postIds: collection.postIds.filter((id) => id !== postId) }
              : collection
          ),
        })),

      renameCollection: (collectionId, name) =>
        set((state) => ({
          collections: state.collections.map((collection) =>
            collection.id === collectionId ? { ...collection, name: name.trim().slice(0, 30) || collection.name } : collection
          ),
        })),

      deleteCollection: (collectionId) =>
        set((state) => ({
          collections: state.collections.filter((collection) => collection.id !== collectionId),
        })),

      /** POST /posts/:id/save. The Saved screen reads this list. */
      toggleSave: (postId) =>
        set((state) => ({
          savedPostIds: state.savedPostIds.includes(postId)
            ? state.savedPostIds.filter((id) => id !== postId)
            : [postId, ...state.savedPostIds],
        })),

      applyLiveCounts: (counts) => {
        set((state) => {
          let changed = false;
          const likedPosts = { ...state.likedPosts };
          const posts = state.posts.map((post) => {
            const live = counts[post.id];
            if (!live || isHeldByLocalChange(post.id)) return post;
            const wasLiked = Boolean(state.likedPosts[post.id]);
            if (post.likes === live.likes && wasLiked === live.liked && post.liveCommentCount === live.comments) return post;
            changed = true;
            likedPosts[post.id] = live.liked;
            return { ...post, likes: live.likes, liveCommentCount: live.comments };
          });
          return changed ? { posts, likedPosts } : {};
        });
      },

      toggleLikePost: (postId) => {
        if (!guardRestrictedAction('like')) return;
        markLocalLikeChange(postId);
        set((state) => ({
          likedPosts: { ...state.likedPosts, [postId]: !state.likedPosts[postId] },
          posts: state.posts.map((post) =>
            post.id === postId
              ? { ...post, likes: Math.max(0, post.likes + (state.likedPosts[postId] ? -1 : 1)) }
              : post
          ),
        }));
      },

      toggleLikeReel: (reelId) => {
        if (!guardRestrictedAction('like')) return;
        set((state) => ({
          likedReels: { ...state.likedReels, [reelId]: !state.likedReels[reelId] },
        }));
      },

      toggleLikeStory: (storyId) => {
        if (!guardRestrictedAction('like')) return;
        set((state) => ({
          likedStories: { ...state.likedStories, [storyId]: !state.likedStories[storyId] },
        }));
      },

      /** POST /posts/:id/comments */
      addComment: (postId, text) => {
        if (!guardRestrictedAction('comment')) return;
        set((state) => {
          const body = text.trim();
          if (!body) return {};
          const comment: PostComment = {
            id: `comment-${Date.now()}`,
            username: state.me,
            text: body,
            isVerified: Boolean(state.users[state.me]?.isVerified),
            createdAt: new Date().toISOString(),
          };
          return {
            comments: { ...state.comments, [postId]: [...(state.comments[postId] ?? []), comment] },
          };
        });
      },

      addPost: (image, caption, meta) => {
        if (!guardRestrictedAction('post')) return '';
        const id = `${Date.now()}`;
        set((state) => ({
          posts: [
            {
              id,
              username: state.me,
              image,
              caption: caption.trim(),
              locationId: meta?.locationId ?? '',
              locationName: meta?.locationName ?? '',
              hashtags: (caption.match(/#[\w]+/g) ?? []).map((tag) => tag.slice(1)),
              tagged: meta?.tagged ?? [],
              likes: 0,
              createdAt: new Date().toISOString(),
              audience: meta?.audience ?? 'everyone',
              media: meta?.media,
            },
            ...state.posts,
          ],
        }));
        return id;
      },

      addReel: (image, caption, meta) => {
        if (!guardRestrictedAction('post')) return '';
        const id = `${Date.now()}`;
        set((state) => ({
          reels: [
            {
              id,
              username: state.me,
              image,
              caption: caption.trim(),
              audioId: meta?.audioId ?? `audio-original-${state.me}`,
              audioName: meta?.audioName ?? `Original audio · ${state.me}`,
              videoVolume: meta?.videoVolume ?? 1,
              musicVolume: meta?.musicVolume ?? 1,
              video: meta?.video,
              effects: meta?.effectId ? [meta.effectId] : [],
              tagged: meta?.tagged ?? [],
              location: meta?.location ?? '',
              allowDownloads: meta?.allowDownloads ?? true,
              tagPins: meta?.tagPins,
              createdAt: new Date().toISOString(),
              likes: 0,
              comments: 0,
              shares: 0,
              views: 0,
            },
            ...state.reels,
          ],
        }));
        return id;
      },

      updatePostCaption: (postId, caption) =>
        set((state) => ({
          posts: state.posts.map((post) =>
            post.id === postId
              ? { ...post, caption, hashtags: (caption.match(/#[\w]+/g) ?? []).map((tag) => tag.slice(1)) }
              : post
          ),
        })),

      updatePostEdits: (postId, patch) =>
        set((state) => ({
          posts: state.posts.map((post) => (post.id === postId ? { ...post, ...patch } : post)),
        })),

      updateReelCaption: (reelId, caption) =>
        set((state) => ({
          reels: state.reels.map((reel) => (reel.id === reelId ? { ...reel, caption } : reel)),
        })),

      updateReelEdits: (reelId, patch) =>
        set((state) => ({
          reels: state.reels.map((reel) => (reel.id === reelId ? { ...reel, ...patch } : reel)),
        })),

      /** POST /users/me/links */
      addLink: (title, url) =>
        set((state) => {
          const link: ProfileLink = {
            id: `link-${Date.now()}`,
            title: title.trim() || url.replace(/^https?:\/\//, ''),
            url,
            visible: true,
          };
          return {
            users: {
              ...state.users,
              [state.me]: {
                ...state.users[state.me],
                links: [...state.users[state.me].links, link],
              },
            },
          };
        }),

      /** PUT /users/me/links/:id */
      updateLink: (id, patch) =>
        set((state) => ({
          users: {
            ...state.users,
            [state.me]: {
              ...state.users[state.me],
              links: state.users[state.me].links.map((link) =>
                link.id === id ? { ...link, ...patch } : link
              ),
            },
          },
        })),

      /** DELETE /users/me/links/:id */
      deleteLink: (id) =>
        set((state) => ({
          users: {
            ...state.users,
            [state.me]: {
              ...state.users[state.me],
              links: state.users[state.me].links.filter((link) => link.id !== id),
            },
          },
        })),

      /** Same as deleteLink, under the name the edit screen calls. */
      removeLink: (id) =>
        set((state) => ({
          users: {
            ...state.users,
            [state.me]: {
              ...state.users[state.me],
              links: state.users[state.me].links.filter((link) => link.id !== id),
            },
          },
        })),

      /** PATCH /links/:id/visible */
      toggleLinkVisible: (id) =>
        set((state) => ({
          users: {
            ...state.users,
            [state.me]: {
              ...state.users[state.me],
              links: state.users[state.me].links.map((link) =>
                link.id === id ? { ...link, visible: !link.visible } : link
              ),
            },
          },
        })),

      trackLinkClick: (id) =>
        set((state) => ({ linkClicks: { ...state.linkClicks, [id]: (state.linkClicks[id] ?? 0) + 1 } })),

      /**
       * Moves one link past its nearest neighbour with the same visibility.
       * Featured links reorder among themselves, hidden links among themselves.
       */
      moveLink: (id, direction) =>
        set((state) => {
          const links = [...state.users[state.me].links];
          const index = links.findIndex((link) => link.id === id);
          if (index < 0) return {};
          let next = index + direction;
          while (next >= 0 && next < links.length && links[next].visible !== links[index].visible) {
            next += direction;
          }
          if (next < 0 || next >= links.length) return {};
          [links[index], links[next]] = [links[next], links[index]];
          return {
            users: {
              ...state.users,
              [state.me]: { ...state.users[state.me], links },
            },
          };
        }),

      addHighlight: (title, image, images = []) => {
        const id = `highlight-${Date.now()}`;
        const sources = images.length ? images : [image];
        const stories: StorySlide[] = sources.map((source, index) => ({
          id: `${id}-story-${index}`,
          image: source,
          createdAt: new Date().toISOString(),
          viewers: 0,
        }));
        set((state) => ({
          highlights: [
            ...state.highlights,
            { id, ownerUsername: state.me, title: title.trim() || 'New', stories },
          ],
        }));
        return id;
      },

      renameHighlight: (id, title) =>
        set((state) => ({
          highlights: state.highlights.map((highlight) =>
            highlight.id === id ? { ...highlight, title: title.trim() || highlight.title } : highlight
          ),
        })),

      deleteHighlight: (id) =>
        set((state) => ({ highlights: state.highlights.filter((highlight) => highlight.id !== id) })),

      /** POST /archive */
      archivePost: (postId, details) =>
        set((state) => {
          const post = state.posts.find((item) => item.id === postId);
          const image = post?.image ?? details?.image ?? '';
          // No row on this device and no picture from the caller: there is
          // nothing the archive grid could draw, so leave the state alone.
          if (!post && !image) return {};
          const entry = {
            id: postId,
            username: post?.username ?? details?.username ?? state.me,
            image,
            caption: post?.caption ?? details?.caption ?? '',
            archivedAt: new Date().toISOString(),
          };
          return {
            posts: state.posts.filter((item) => item.id !== postId),
            savedPostIds: state.savedPostIds.filter((id) => id !== postId),
            // One row per post: a second archive never makes a duplicate.
            archivePosts: state.archivePosts.some((item) => item.id === postId)
              ? state.archivePosts.map((item) => (item.id === postId ? entry : item))
              : [entry, ...state.archivePosts],
          };
        }),

      /** POST /archive/restore */
      restoreArchivePost: (id) =>
        set((state) => {
          const item = state.archivePosts.find((post) => post.id === id);
          if (!item) return {};
          return {
            archivePosts: state.archivePosts.filter((post) => post.id !== id),
            posts: [
              {
                id: item.id,
                username: state.me,
                image: item.image,
                caption: item.caption,
                locationId: '',
                locationName: '',
                hashtags: [],
                tagged: [],
                likes: 0,
                createdAt: item.archivedAt ?? new Date().toISOString(),
              },
              ...state.posts,
            ],
          };
        }),

      /** DELETE /posts/:id (from the archive). */
      deleteArchivePost: (id) =>
        set((state) => ({ archivePosts: state.archivePosts.filter((post) => post.id !== id) })),

      /** Removes the posts named in `ids`, or every post of this account. */
      deleteAllPosts: (ids) =>
        set((state) => {
          const mine = new Set(
            ids && ids.length > 0
              ? ids
              : state.posts.filter((post) => post.username === state.me).map((post) => post.id)
          );
          return {
            posts: state.posts.filter((post) => post.username !== state.me),
            savedPostIds: state.savedPostIds.filter((id) => !mine.has(id)),
            collections: state.collections.map((collection) => ({
              ...collection,
              postIds: collection.postIds.filter((id) => !mine.has(id)),
            })),
          };
        }),

      /** Adds the account to the blocked list. The DM request screens call it. */
      blockUser: (username) =>
        set((state) => ({
          blocked: state.blocked.includes(username) ? state.blocked : [...state.blocked, username],
        })),

      unblock: (username) =>
        set((state) => ({ blocked: state.blocked.filter((item) => item !== username) })),

      purgeDeletedUser: (username) =>
        set((state) => {
          const users = { ...state.users };
          delete users[username];

          const deletedPostIds = new Set(
            state.posts.filter((post) => post.username === username).map((post) => post.id)
          );
          const posts = state.posts
            .filter((post) => post.username !== username)
            .map((post) =>
              post.tagged.includes(username)
                ? { ...post, tagged: post.tagged.filter((item) => item !== username) }
                : post
            );
          const reels = state.reels.filter((reel) => reel.username !== username);
          const highlights = state.highlights.filter(
            (highlight) => highlight.ownerUsername !== username
          );

          const comments: ProfileState['comments'] = {};
          for (const [postId, list] of Object.entries(state.comments)) {
            const kept = list.filter((comment) => comment.username !== username);
            if (kept.length) comments[postId] = kept;
          }

          const following: Record<string, string[]> = {};
          for (const [handle, list] of Object.entries(state.following)) {
            if (handle === username) continue;
            following[handle] = list.filter((item) => item !== username);
          }

          const likedPosts = { ...state.likedPosts };
          for (const id of deletedPostIds) delete likedPosts[id];

          return {
            users,
            posts,
            reels,
            highlights,
            comments,
            following,
            likedPosts,
            savedPostIds: state.savedPostIds.filter((id) => !deletedPostIds.has(id)),
            blocked: state.blocked.filter((item) => item !== username),
          };
        }),

      setNotification: (key, value) =>
        set((state) => ({ notifications: { ...state.notifications, [key]: value } })),

      /** PATCH /users/me { is_private } */
      setPrivate: (value) => get().updateUser({ isPrivate: value }),

      reset: () => set(initialState()),
    })
);

/* -------------------------------------------------------------------------- */
/* AsyncStorage persistence                                                   */
/* -------------------------------------------------------------------------- */

const STORAGE_KEY_PREFIX = 'esogram.profile.v3:';
const LEGACY_DEMO_STORAGE_KEY = 'instaclone.profile.v1';

/**
 * Profile snapshots are only an offline cache. D1 remains authoritative and
 * the cache must never be shared between Firebase accounts on one device.
 */
function persistedFields(state: ProfileState): Record<string, unknown> {
  const {
    updateUser, updateAvatar, replaceMe, setAuthenticatedProfile, syncFollowing, renameMe, toggleFollow, removeFollower, toggleSave,
    toggleLikePost, toggleLikeReel, toggleLikeStory, addComment, addPost, addReel,
    addLink, updateLink, deleteLink, removeLink, toggleLinkVisible, moveLink, trackLinkClick, addHighlight,
    renameHighlight, deleteHighlight, restoreArchivePost, deleteArchivePost, blockUser, unblock, removeTagFromPost, addCollection, addToCollection, removeFromCollection, renameCollection, deleteCollection,
    setNotification, setPrivate, reset, purgeDeletedUser, ...data
  } = state;
  return data;
}

const canPersist = typeof window !== 'undefined';
let hydrated = false;
let hydratedUid: string | null = null;
let hydrationGeneration = 0;
let hydrationTask: Promise<void> = Promise.resolve();

async function hydrate(uid: string | null): Promise<void> {
  const generation = ++hydrationGeneration;
  hydrated = false;
  hydratedUid = null;

  if (!uid) {
    useProfileStore.setState(initialState());
    hydrated = true;
    return;
  }

  try {
    await AsyncStorage.removeItem(LEGACY_DEMO_STORAGE_KEY);
    const raw = await AsyncStorage.getItem(STORAGE_KEY_PREFIX + uid);
    if (generation !== hydrationGeneration || auth?.currentUser?.uid !== uid) return;
    if (raw) {
      const saved = JSON.parse(raw) as Partial<ProfileState>;
      useProfileStore.setState({ ...initialState(), ...saved });
    } else if (!useProfileStore.getState().me) {
      // No saved cache yet. Keep an authenticated profile that was just set
      // while this read was in flight; wiping it loses the fresh sign-in.
      useProfileStore.setState(initialState());
    }
  } catch {
    if (generation === hydrationGeneration && auth?.currentUser?.uid === uid) {
      await AsyncStorage.removeItem(STORAGE_KEY_PREFIX + uid).catch(() => {});
      useProfileStore.setState(initialState());
    }
  } finally {
    if (generation === hydrationGeneration && auth?.currentUser?.uid === uid) {
      hydratedUid = uid;
      hydrated = true;
    }
  }
}

function startHydration(uid: string | null): Promise<void> {
  const task = hydrate(uid);
  hydrationTask = task.catch(() => {});
  return task;
}

// Consumers applying authenticated server data wait until Firebase has
// restored the session and the matching account cache has finished loading.
let initialHydrationComplete = false;
const firebaseAuth = auth;
export const profileStoreReady = canPersist
  ? (firebaseAuth
    ? firebaseAuth.authStateReady().then(async () => {
        await startHydration(firebaseAuth.currentUser?.uid ?? null);
        initialHydrationComplete = true;
      })
    : startHydration(null).then(() => { initialHydrationComplete = true; }))
  : Promise.resolve();

/** Waits for the signed-in account's cache restore (including a fresh login). */
export async function profileSessionReady(): Promise<void> {
  await profileStoreReady;
  if (!canPersist || !auth) return;
  const uid = auth.currentUser?.uid ?? null;
  await hydrationTask;
  if (uid && (hydratedUid !== uid || !hydrated)) {
    await startHydration(uid).catch(() => {});
  }
}

if (canPersist && auth) {
  onAuthStateChanged(auth, (user) => {
    // The first auth event is covered by profileStoreReady. Avoid starting a
    // competing cache read that could finish after the authenticated profile
    // has already been applied by the home screen.
    if (!initialHydrationComplete) return;
    const uid = user?.uid ?? null;
    if (uid === hydratedUid && hydrated) return;
    useProfileStore.setState(initialState());
    void startHydration(uid);
  });
}

if (canPersist) {
  useProfileStore.subscribe((state) => {
    const uid = auth?.currentUser?.uid ?? null;
    if (!hydrated || !uid || hydratedUid !== uid) return;
    AsyncStorage.setItem(STORAGE_KEY_PREFIX + uid, JSON.stringify(persistedFields(state))).catch(() => {});
  });
}

/** Read-only helper for screens that are not subscribed to the store. */
export const profileStore = useProfileStore;
