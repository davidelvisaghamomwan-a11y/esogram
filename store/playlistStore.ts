import { create } from 'zustand';
import {
  addPlaylistItem,
  createPlaylist,
  deletePlaylist,
  fetchPlaylists,
  removePlaylistItem,
  type Playlist,
} from '@/lib/playlistsApi';

type PlaylistState = {
  playlists: Playlist[];
  loading: boolean;
  load: (postId?: string) => Promise<Playlist[]>;
  create: (name: string, description?: string, isPrivate?: boolean) => Promise<Playlist>;
  remove: (id: string) => Promise<void>;
  addItem: (playlistId: string, postId: string) => Promise<void>;
  removeItem: (playlistId: string, postId: string) => Promise<void>;
};

export const usePlaylistStore = create<PlaylistState>((set) => ({
  playlists: [],
  loading: false,
  load: async (postId) => {
    set({ loading: true });
    try {
      const playlists = await fetchPlaylists(postId);
      set({ playlists, loading: false });
      return playlists;
    } catch (error) {
      set({ loading: false });
      throw error;
    }
  },
  create: async (name, description = '', isPrivate = false) => {
    const playlist = await createPlaylist({ name, description, is_private: isPrivate });
    set((state) => ({ playlists: [playlist, ...state.playlists] }));
    return playlist;
  },
  remove: async (id) => {
    await deletePlaylist(id);
    set((state) => ({ playlists: state.playlists.filter((playlist) => playlist.id !== id) }));
  },
  addItem: async (playlistId, postId) => {
    await addPlaylistItem(playlistId, postId);
    set((state) => ({
      playlists: state.playlists.map((playlist) =>
        playlist.id === playlistId
          ? { ...playlist, item_count: playlist.item_count + (playlist.has_post ? 0 : 1), has_post: true }
          : playlist
      ),
    }));
  },
  removeItem: async (playlistId, postId) => {
    await removePlaylistItem(playlistId, postId);
    set((state) => ({
      playlists: state.playlists.map((playlist) =>
        playlist.id === playlistId
          ? { ...playlist, item_count: Math.max(0, playlist.item_count - 1), has_post: false }
          : playlist
      ),
    }));
  },
}));
