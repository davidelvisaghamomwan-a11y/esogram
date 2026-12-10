/**
 * Saved collections helper (Zustand).
 *
 * The rows live in `profileStore`, because the profile, the Saved screen and
 * the post bookmark all read that one store. This store is the small action
 * layer for collections, so a screen does not reach into another store's state.
 *
 *   createCollection(name, cover) → profileStore.addCollection
 *   add / remove / rename / delete → the matching profileStore action
 */
import { create } from 'zustand';
import { useProfileStore } from '@/store/profileStore';

type SavedState = {
  selectedPostId: string | null;
  setSelectedPostId: (postId: string | null) => void;
  createCollection: (name: string, cover: string, postIds?: string[]) => string;
  addToCollection: (collectionId: string, postId: string) => void;
  removeFromCollection: (collectionId: string, postId: string) => void;
  renameCollection: (collectionId: string, name: string) => void;
  deleteCollection: (collectionId: string) => void;
};

export const useSavedStore = create<SavedState>((set) => ({
  selectedPostId: null,
  setSelectedPostId: (selectedPostId) => set({ selectedPostId }),
  createCollection: (name, cover, postIds = []) =>
    useProfileStore.getState().addCollection(name, cover, postIds),
  addToCollection: (collectionId, postId) =>
    useProfileStore.getState().addToCollection(collectionId, postId),
  removeFromCollection: (collectionId, postId) =>
    useProfileStore.getState().removeFromCollection(collectionId, postId),
  renameCollection: (collectionId, name) =>
    useProfileStore.getState().renameCollection(collectionId, name),
  deleteCollection: (collectionId) =>
    useProfileStore.getState().deleteCollection(collectionId),
}));
