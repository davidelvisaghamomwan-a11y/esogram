/**
 * Music library (Zustand + AsyncStorage).
 *
 * One list of tracks feeds /music, /music/search, /music/saved and the audio
 * page. A saved track is a bookmark; it does not affect the post's audio.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { MOCK_AUDIO, type AudioTrack } from '@/lib/mockAll';

const STORAGE_KEY = 'instaclone.music.v1';

type MusicState = {
  tracks: AudioTrack[];
  savedIds: string[];
  recentIds: string[];
  status: 'idle' | 'ready';
  byId: (id: string) => AudioTrack | undefined;
  search: (query: string) => AudioTrack[];
  toggleSave: (id: string) => void;
  remember: (id: string) => void;
  hydrate: () => Promise<void>;
};

function persist(savedIds: string[], recentIds: string[]) {
  AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ savedIds, recentIds })).catch(() => {});
}

export const useMusicStore = create<MusicState>((set, get) => ({
  tracks: MOCK_AUDIO,
  savedIds: [],
  recentIds: [],
  status: 'idle',

  hydrate: async () => {
    if (get().status === 'ready') return;
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as Partial<{ savedIds: string[]; recentIds: string[] }>;
        set({ savedIds: saved.savedIds ?? [], recentIds: saved.recentIds ?? [] });
      }
    } catch {
      // Empty library.
    }
    set({ status: 'ready' });
  },

  byId: (id) => get().tracks.find((track) => track.id === id),

  search: (query) => {
    const needle = query.trim().toLowerCase();
    if (!needle) return get().tracks;
    return get().tracks.filter(
      (track) =>
        track.title.toLowerCase().includes(needle) ||
        track.artist.toLowerCase().includes(needle) ||
        track.creator.toLowerCase().includes(needle)
    );
  },

  toggleSave: (id) => {
    const savedIds = get().savedIds.includes(id)
      ? get().savedIds.filter((item) => item !== id)
      : [id, ...get().savedIds];
    set({ savedIds });
    persist(savedIds, get().recentIds);
  },

  remember: (id) => {
    const recentIds = [id, ...get().recentIds.filter((item) => item !== id)].slice(0, 8);
    set({ recentIds });
    persist(get().savedIds, recentIds);
  },
}));
