/**
 * Music library (Zustand + AsyncStorage).
 *
 * One list of tracks feeds /music, /music/search, /music/saved and the audio
 * page. Tracks come from the global Audius catalogue through the Worker; a
 * saved track is a bookmark and does not affect the post's audio.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { loadRemoteSettings, saveSetting } from '@/lib/settingsApi';
import { fetchGlobalTracks, type AudioTrack } from '@/lib/globalMusic';

const storageKey = () => `esogram.music.v2:${auth?.currentUser?.uid ?? 'anonymous'}`;

type MusicState = {
  tracks: AudioTrack[];
  savedIds: string[];
  recentIds: string[];
  status: 'idle' | 'loading' | 'ready';
  byId: (id: string) => AudioTrack | undefined;
  searchTracks: (query: string) => Promise<AudioTrack[]>;
  toggleSave: (id: string) => void;
  remember: (id: string) => void;
  hydrate: () => Promise<void>;
};

function persist(savedIds: string[], recentIds: string[]) {
  if (!auth?.currentUser?.uid) return;
  AsyncStorage.setItem(storageKey(), JSON.stringify({ savedIds, recentIds })).catch(() => {});
  void saveSetting('musicLibrary', { savedIds, recentIds }).catch(() => {});
}

/** New rows first; a track that already exists keeps one copy. */
function mergeTracks(existing: AudioTrack[], incoming: AudioTrack[]): AudioTrack[] {
  const seen = new Set<string>();
  const merged: AudioTrack[] = [];
  for (const track of [...incoming, ...existing]) {
    if (seen.has(track.id)) continue;
    seen.add(track.id);
    merged.push(track);
  }
  return merged;
}

export const useMusicStore = create<MusicState>((set, get) => ({
  tracks: [],
  savedIds: [],
  recentIds: [],
  status: 'idle',

  hydrate: async () => {
    if (get().status !== 'idle') return;
    set({ status: 'loading' });
    // Catalogue rows don't depend on the account's synced bookmarks.
    const trendingPromise = fetchGlobalTracks().then((tracks) => {
      set((state) => ({ tracks: mergeTracks(state.tracks, tracks) }));
    }).catch(() => {});
    await auth?.authStateReady().catch(() => {});
    const uid = auth?.currentUser?.uid ?? null;
    let savedIds: string[] = [];
    let recentIds: string[] = [];
    if (uid) {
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
      savedIds = hasRemote ? remoteLibrary!.savedIds as string[] : Array.isArray(local.savedIds) ? local.savedIds : [];
      recentIds = hasRemote ? remoteLibrary!.recentIds as string[] : Array.isArray(local.recentIds) ? local.recentIds : [];
      if (!hasRemote) void saveSetting('musicLibrary', { savedIds, recentIds }).catch(() => {});
    }
    await trendingPromise;
    if ((auth?.currentUser?.uid ?? null) !== uid) return;
    set({ savedIds, recentIds, status: 'ready' });
  },

  byId: (id) => get().tracks.find((track) => track.id === id),

  searchTracks: async (query) => {
    const value = query.trim();
    if (!value) return get().tracks;
    const rows = await fetchGlobalTracks(value);
    if (rows.length > 0) set({ tracks: mergeTracks(get().tracks, rows) });
    return rows;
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
