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
  /** Track details kept for saved bookmarks so they show without a live fetch. */
  savedTracks: Record<string, AudioTrack>;
  status: 'idle' | 'loading' | 'ready';
  byId: (id: string) => AudioTrack | undefined;
  searchTracks: (query: string) => Promise<AudioTrack[]>;
  toggleSave: (id: string, track?: AudioTrack) => void;
  remember: (id: string) => void;
  hydrate: () => Promise<void>;
};

type Library = {
  savedIds?: unknown;
  recentIds?: unknown;
  savedTracks?: unknown;
};

function toSavedTracks(value: unknown): Record<string, AudioTrack> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const rows: Record<string, AudioTrack> = {};
  for (const [id, item] of Object.entries(value as Record<string, unknown>)) {
    if (!item || typeof item !== 'object') continue;
    const track = item as Partial<AudioTrack>;
    if (typeof track.title !== 'string' || typeof track.artist !== 'string') continue;
    rows[id] = {
      id,
      title: track.title,
      artist: track.artist,
      durationSec: Math.max(1, Math.round(Number(track.durationSec) || 0)),
      mood: track.mood ?? 'Trending',
      previewUrl: typeof track.previewUrl === 'string' ? track.previewUrl : '',
      artworkUrl: typeof track.artworkUrl === 'string' ? track.artworkUrl : null,
    };
  }
  return rows;
}

function persist(savedIds: string[], recentIds: string[], savedTracks: Record<string, AudioTrack>) {
  AsyncStorage.setItem(storageKey(), JSON.stringify({ savedIds, recentIds, savedTracks })).catch(() => {});
  if (!auth?.currentUser?.uid) return;
  void saveSetting('musicLibrary', { savedIds, recentIds, savedTracks }).catch(() => {});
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
  savedTracks: {},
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
    let local: Library = {};
    try {
      const raw = await AsyncStorage.getItem(storageKey());
      if (raw) local = JSON.parse(raw) as Library;
    } catch {
      // Empty library.
    }
    const remote = uid ? await loadRemoteSettings() : null;
    if ((auth?.currentUser?.uid ?? null) !== uid) return;
    const remoteLibrary = remote?.musicLibrary as Library | undefined;
    const hasRemote = Boolean(uid && remoteLibrary && Array.isArray(remoteLibrary.savedIds) && Array.isArray(remoteLibrary.recentIds));
    const savedIds = hasRemote ? remoteLibrary!.savedIds as string[] : Array.isArray(local.savedIds) ? local.savedIds as string[] : [];
    const recentIds = hasRemote ? remoteLibrary!.recentIds as string[] : Array.isArray(local.recentIds) ? local.recentIds as string[] : [];
    const savedTracks = (hasRemote ? toSavedTracks(remoteLibrary!.savedTracks) : null) ?? toSavedTracks(local.savedTracks) ?? {};
    if (uid && (!hasRemote || !toSavedTracks(remoteLibrary?.savedTracks))) {
      void saveSetting('musicLibrary', { savedIds, recentIds, savedTracks }).catch(() => {});
    }
    // Saved bookmarks show even when the live catalogue is slow or offline.
    set((state) => ({
      savedIds,
      recentIds,
      savedTracks,
      tracks: mergeTracks(state.tracks, Object.values(savedTracks)),
      status: 'ready',
    }));
    await trendingPromise;
  },

  byId: (id) => get().tracks.find((track) => track.id === id),

  searchTracks: async (query) => {
    const value = query.trim();
    if (!value) return get().tracks;
    const rows = await fetchGlobalTracks(value);
    if (rows.length > 0) set({ tracks: mergeTracks(get().tracks, rows) });
    return rows;
  },

  toggleSave: (id, track) => {
    const state = get();
    const wasSaved = state.savedIds.includes(id);
    const savedIds = wasSaved
      ? state.savedIds.filter((item) => item !== id)
      : [id, ...state.savedIds];
    const savedTracks = { ...state.savedTracks };
    if (wasSaved) delete savedTracks[id];
    else if (track) savedTracks[id] = track;
    set({
      savedIds,
      savedTracks,
      tracks: !wasSaved && track ? mergeTracks(state.tracks, [track]) : state.tracks,
    });
    persist(savedIds, state.recentIds, savedTracks);
  },

  remember: (id) => {
    const recentIds = [id, ...get().recentIds.filter((item) => item !== id)].slice(0, 8);
    set({ recentIds });
    persist(get().savedIds, recentIds, get().savedTracks);
  },
}));

if (auth) {
  onAuthStateChanged(auth, (user) => {
    useMusicStore.setState({ savedIds: [], recentIds: [], savedTracks: {}, status: 'idle' });
    if (user) void useMusicStore.getState().hydrate();
  });
}
