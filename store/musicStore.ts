/**
 * Music library (Zustand + AsyncStorage).
 *
 * One list of tracks feeds /music, /music/search, /music/saved and the audio
 * page. A saved track is a bookmark; it does not affect the post's audio.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { loadRemoteSettings, saveSetting } from '@/lib/settingsApi';
import { MOCK_AUDIO, type AudioTrack } from '@/lib/mockAll';

const storageKey = () => `esogram.music.v2:${auth?.currentUser?.uid ?? 'anonymous'}`;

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
  if (!auth?.currentUser?.uid) return;
  AsyncStorage.setItem(storageKey(), JSON.stringify({ savedIds, recentIds })).catch(() => {});
  void saveSetting('musicLibrary', { savedIds, recentIds }).catch(() => {});
}

export const useMusicStore = create<MusicState>((set, get) => ({
  tracks: MOCK_AUDIO,
  savedIds: [],
  recentIds: [],
  status: 'idle',

  hydrate: async () => {
    if (get().status === 'ready') return;
    await auth?.authStateReady().catch(() => {});
    const uid = auth?.currentUser?.uid ?? null;
    if (!uid) { set({ savedIds: [], recentIds: [], status: 'ready' }); return; }
    let local: Partial<{ savedIds: string[]; recentIds: string[] }> = {};
    try {
      const raw = await AsyncStorage.getItem(storageKey());
      if (raw) {
        local = JSON.parse(raw) as Partial<{ savedIds: string[]; recentIds: string[] }>;
      }
    } catch {
      // Empty library.
    }
    const remote = await loadRemoteSettings();
    if (auth?.currentUser?.uid !== uid) return;
    const remoteLibrary = remote?.musicLibrary as { savedIds?: unknown; recentIds?: unknown } | undefined;
    const hasRemote = Boolean(remoteLibrary && Array.isArray(remoteLibrary.savedIds) && Array.isArray(remoteLibrary.recentIds));
    const savedIds = hasRemote ? remoteLibrary!.savedIds as string[] : Array.isArray(local.savedIds) ? local.savedIds : [];
    const recentIds = hasRemote ? remoteLibrary!.recentIds as string[] : Array.isArray(local.recentIds) ? local.recentIds : [];
    set({ savedIds, recentIds, status: 'ready' });
    if (!hasRemote) void saveSetting('musicLibrary', { savedIds, recentIds }).catch(() => {});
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


if (auth) {
  onAuthStateChanged(auth, (user) => {
    useMusicStore.setState({ savedIds: [], recentIds: [], status: 'idle' });
    if (user) void useMusicStore.getState().hydrate();
  });
}
