/**
 * Tags on published posts (Zustand + AsyncStorage).
 *
 * The create flow keeps its draft tags in `createStore.tags`, because they are
 * part of the unsent post. On Share, `savePostTags` copies them here, so the
 * feed and the Tagged tab can draw chips at the right point.
 *
 * One point per tag, in 0–1 photo space:
 *   x = 0.5, y = 0.5 is the centre. A phone, a Fold and an iPad all draw the
 *   same chip on the same face.
 *
 * Actions:
 *   addTag / removeTag / moveTag    edit the chips on a post
 *   savePostTags                    after publish, from createStore.tags
 *   approveTag / removeMeFromTag    the tagged person's two choices
 *   hydrate                         restore the saved map from the device
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { create } from 'zustand';
import {
  approveTag as approveRemote,
  deleteTag,
  postTag,
  removeMeFromTag as removeMeRemote,
} from '@/lib/tagApi';
import { clampTagPoint, type Tag } from '@/lib/mockTags';
import { useProfileStore } from '@/store/profileStore';
import type { CreateTag } from '@/store/createStore';

const STORAGE_KEY = 'instaclone.tags.v1';

type TagState = {
  /** postId -> tags on that post. */
  tags: Record<string, Tag[]>;
  /** Tag ids that the signed-in account approved. */
  approved: string[];
  status: 'idle' | 'ready';

  addTag: (postId: string, tag: Tag) => void;
  removeTag: (postId: string, tagId: string, username?: string) => void;
  moveTag: (postId: string, tagId: string, x: number, y: number) => void;
  setTags: (postId: string, tags: Tag[]) => void;
  /** After Share: copy the create-flow tags to the new post. */
  savePostTags: (postId: string, tags: CreateTag[]) => void;
  tagsFor: (postId: string) => Tag[];
  /** Tags where the signed-in account is the tagged person. */
  tagsOfMe: () => { postId: string; tag: Tag }[];
  approveTag: (postId: string, tagId: string) => void;
  removeMeFromTag: (postId: string, tagId: string, remoteAlreadyDone?: boolean) => void;
  hydrate: () => Promise<void>;
  reset: () => void;
};

function save(state: TagState) {
  AsyncStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({ tags: state.tags, approved: state.approved })
  ).catch(() => {});
}

function haptic(style: Haptics.ImpactFeedbackStyle = Haptics.ImpactFeedbackStyle.Light) {
  Haptics.impactAsync(style).catch(() => {});
}

export const useTagStore = create<TagState>((set, get) => ({
  tags: {},
  approved: [],
  status: 'idle',

  hydrate: async () => {
    if (get().status === 'ready') return;
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as Partial<{ tags: Record<string, Tag[]>; approved: string[] }>;
        set({
          tags: saved.tags ?? {},
          approved: Array.isArray(saved.approved) ? saved.approved : [],
        });
      }
    } catch {
      // Broken storage starts empty.
    }
    set({ status: 'ready' });
  },

  addTag: (postId, tag) => {
    const point = clampTagPoint(tag.x, tag.y);
    const next = { ...tag, ...point };
    set((state) => ({
      tags: {
        ...state.tags,
        [postId]: [...(state.tags[postId] ?? []).filter((item) => item.username !== tag.username), next],
      },
    }));
    save(get());
    void postTag(postId, next).catch(() => {});
    haptic();
  },

  removeTag: (postId, tagId, username) => {
    set((state) => ({
      tags: { ...state.tags, [postId]: (state.tags[postId] ?? []).filter((tag) => tag.id !== tagId) },
    }));
    save(get());
    void deleteTag(postId, tagId).catch(() => {});
    // The profile post's simple string list stays in step for the Tagged tab.
    if (username) {
      const profile = useProfileStore.getState();
      profile.posts
        .filter((post) => post.id === postId && post.tagged.includes(username))
        .forEach(() => profile.removeTagFromPost?.(postId, username));
    }
  },

  moveTag: (postId, tagId, x, y) => {
    const point = clampTagPoint(x, y);
    set((state) => ({
      tags: {
        ...state.tags,
        [postId]: (state.tags[postId] ?? []).map((tag) =>
          tag.id === tagId ? { ...tag, ...point } : tag
        ),
      },
    }));
    save(get());
  },

  setTags: (postId, tags) => {
    set((state) => ({ tags: { ...state.tags, [postId]: tags } }));
    save(get());
  },

  savePostTags: (postId, tags) => {
    const users = useProfileStore.getState().users;
    const mapped: Tag[] = tags.map((tag) => {
      const user = users[tag.username];
      const point = clampTagPoint(tag.x, tag.y);
      return {
        id: tag.id,
        userId: user?.id ?? tag.username,
        username: tag.username,
        avatarUrl: user?.avatar ?? `https://i.pravatar.cc/90?u=${encodeURIComponent(tag.username)}`,
        x: point.x,
        y: point.y,
      };
    });
    if (!mapped.length) return;
    set((state) => ({ tags: { ...state.tags, [postId]: mapped } }));
    save(get());
  },

  tagsFor: (postId) => get().tags[postId] ?? [],

  tagsOfMe: () => {
    const me = useProfileStore.getState().me;
    return Object.entries(get().tags).flatMap(([postId, tags]) =>
      tags.filter((tag) => tag.username === me).map((tag) => ({ postId, tag }))
    );
  },

  approveTag: (postId, tagId) => {
    set((state) => ({ approved: [...new Set([...state.approved, tagId])] }));
    save(get());
    void approveRemote(tagId).catch(() => {});
    haptic(Haptics.ImpactFeedbackStyle.Medium);
    // Keep the chip on the photo; approval only changes the privacy state.
    if (postId && tagId) {
      const exists = (get().tags[postId] ?? []).some((tag) => tag.id === tagId);
      if (!exists) return;
    }
  },

  removeMeFromTag: (postId, tagId, remoteAlreadyDone = false) => {
    const me = useProfileStore.getState().me;
    set((state) => ({
      tags: { ...state.tags, [postId]: (state.tags[postId] ?? []).filter((tag) => tag.id !== tagId) },
    }));
    save(get());
    if (!remoteAlreadyDone) void removeMeRemote(tagId).catch(() => {});
    useProfileStore.getState().removeTagFromPost(postId, me);
    haptic();
  },

  reset: () => {
    set({ tags: {}, approved: [], status: 'idle' });
    AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
  },
}));
