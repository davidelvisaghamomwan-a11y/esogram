/**
 * Locations (Zustand + AsyncStorage).
 *
 * One store owns:
 *   locations          every place known on this device (demo + custom)
 *   selectedLocation   the place chosen in Create, before the post is sent
 *   nearbyLocations    ids from the last current-position lookup
 *   saved / followed   the bookmark and the Follow Location button
 *   recents            the last five places picked in Add location
 *   settings           add by default + show in story
 *
 * A pick is never automatic: `selectedLocation` starts null and only a tap or
 * "Use current location" sets it. That matches Instagram's privacy rule.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { create } from 'zustand';
import type { LocationStickerStyle } from '@/lib/storyData';
import {
  MOCK_LOCATIONS,
  customLocationId,
  demoLocationById,
  distanceMeters,
  type Location,
} from '@/lib/mockLocations';
import { createLocation as createRemote, nearbyLocations as nearbyRemote, searchLocations as searchRemote } from '@/lib/locationApi';
import { isApiConfigured } from '@/lib/config';

const STORAGE_KEY = 'instaclone.locations.v1';

type LocationState = {
  locations: Record<string, Location>;
  selectedLocation: Location | null;
  storySelection: { sessionId: string; place: Location; style: LocationStickerStyle } | null;
  nearbyLocations: string[];
  savedIds: string[];
  followedIds: string[];
  recentIds: string[];
  /** Add a place to each new post automatically. Off by default. */
  addByDefault: boolean;
  /** Show the place sticker in stories. */
  showInStory: boolean;
  status: 'idle' | 'ready';

  byId: (id: string | undefined) => Location | undefined;
  all: () => Location[];
  setSelectedLocation: (location: Location | null) => void;
  setStorySelection: (selection: LocationState['storySelection']) => void;
  /** Local, synchronous filter for the live search list. */
  searchLocation: (query: string) => Location[];
  /** Network search with a local result if the Worker is not ready. */
  searchRemote: (query: string) => Promise<Location[]>;
  loadNearby: (lat: number, lng: number) => Promise<Location[]>;
  loadLocation: (id: string) => Promise<Location | undefined>;
  addLocation: (location: Location) => void;
  createCustomLocation: (input: {
    name: string;
    address: string;
    city?: string;
    country?: string;
    lat?: number;
    lng?: number;
  }) => Promise<Location>;
  toggleSaved: (id: string) => void;
  toggleFollow: (id: string) => void;
  rememberRecent: (id: string) => void;
  setAddByDefault: (value: boolean) => void;
  setShowInStory: (value: boolean) => void;
  hydrate: () => Promise<void>;
  reset: () => void;
};

function baseLocations(): Record<string, Location> {
  const map: Record<string, Location> = {};
  if (isApiConfigured) return map;
  for (const item of MOCK_LOCATIONS) map[item.id] = item;
  return map;
}

function persist(state: LocationState) {
  AsyncStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      locations: state.locations,
      savedIds: state.savedIds,
      followedIds: state.followedIds,
      recentIds: state.recentIds,
      addByDefault: state.addByDefault,
      showInStory: state.showInStory,
    })
  ).catch(() => {});
}

function haptic() {
  Haptics.selectionAsync().catch(() => {});
}

export const useLocationStore = create<LocationState>((set, get) => ({
  locations: baseLocations(),
  selectedLocation: null,
  storySelection: null,
  nearbyLocations: [],
  savedIds: [],
  followedIds: [],
  recentIds: [],
  addByDefault: false,
  showInStory: true,
  status: 'idle',

  hydrate: async () => {
    if (get().status === 'ready') return;
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as Partial<{
          locations: Record<string, Location>;
          savedIds: string[];
          followedIds: string[];
          recentIds: string[];
          addByDefault: boolean;
          showInStory: boolean;
        }>;
        set({
          locations: { ...baseLocations(), ...(saved.locations ?? {}) },
          savedIds: saved.savedIds ?? [],
          followedIds: saved.followedIds ?? [],
          recentIds: saved.recentIds ?? [],
          addByDefault: saved.addByDefault ?? false,
          showInStory: saved.showInStory ?? true,
        });
      }
    } catch {
      // A broken row starts from the demo places.
    }
    set({ status: 'ready' });
  },

  byId: (id) => {
    if (!id) return undefined;
    return get().locations[id.toLowerCase()] ?? demoLocationById(id);
  },

  all: () => Object.values(get().locations),

  setStorySelection: (selection) => set({ storySelection: selection }),

  setSelectedLocation: (location) => {
    set({ selectedLocation: location });
    if (location) {
      get().rememberRecent(location.id);
      get().addLocation(location);
      haptic();
    }
    persist(get());
  },

  searchLocation: (query) => {
    const needle = query.trim().toLowerCase().replace(/^@/, '');
    const rows = Object.values(get().locations);
    if (!needle) return rows.slice(0, 8);
    return rows
      .filter(
        (item) =>
          item.name.toLowerCase().includes(needle) ||
          item.city.toLowerCase().includes(needle) ||
          item.country.toLowerCase().includes(needle) ||
          item.address.toLowerCase().includes(needle)
      )
      .sort((a, b) => {
        const aStarts = a.name.toLowerCase().startsWith(needle) ? 0 : 1;
        const bStarts = b.name.toLowerCase().startsWith(needle) ? 0 : 1;
        return aStarts - bStarts || b.postsCount - a.postsCount;
      })
      .slice(0, 20);
  },

  searchRemote: async (query) => {
    const local = get().searchLocation(query);
    if (!query.trim()) return local;
    const result = await searchRemote(query).catch(() => null);
    if (!result?.ok || !Array.isArray(result.data)) return isApiConfigured ? [] : local;
    for (const row of result.data) get().addLocation(row);
    return result.data;
  },

  loadNearby: async (lat, lng) => {
    const local = get()
      .all()
      .filter((item) => distanceMeters({ lat, lng }, item) < 500_000)
      .sort((a, b) => distanceMeters({ lat, lng }, a) - distanceMeters({ lat, lng }, b))
      .slice(0, 6);
    set({ nearbyLocations: isApiConfigured ? [] : local.map((item) => item.id) });
    const result = await nearbyRemote(lat, lng).catch(() => null);
    if (result?.ok && Array.isArray(result.data)) {
      for (const row of result.data) get().addLocation(row);
      set({ nearbyLocations: result.data.map((item) => item.id) });
      persist(get());
      return result.data;
    }
    persist(get());
    return isApiConfigured ? [] : local;
  },

  loadLocation: async (id) => {
    const known = get().byId(id);
    if (known) return known;
    const result = await import('@/lib/locationApi').then((api) => api.fetchLocation(id)).catch(() => null);
    if (result?.ok && result.data?.id) {
      get().addLocation(result.data);
      return result.data;
    }
    return undefined;
  },

  addLocation: (location) => {
    const key = location.id.toLowerCase();
    set((state) => ({ locations: { ...state.locations, [key]: { ...location, id: key } } }));
    persist(get());
  },

  createCustomLocation: async (input) => {
    if (isApiConfigured) {
      const result = await createRemote(input);
      if (!result.ok) throw new Error(result.message);
      get().addLocation(result.data);
      get().rememberRecent(result.data.id);
      return result.data;
    }
    const id = customLocationId(input.name);
    const location: Location = {
      id,
      name: input.name.trim(),
      address: input.address.trim() || input.name.trim(),
      city: input.city ?? input.name.trim(),
      country: input.country ?? '',
      lat: input.lat ?? 0,
      lng: input.lng ?? 0,
      postsCount: 0,
      custom: true,
      nearby: [],
    };
    get().addLocation(location);
    get().rememberRecent(id);
    return location;
  },

  toggleSaved: (id) => {
    set((state) => ({
      savedIds: state.savedIds.includes(id)
        ? state.savedIds.filter((item) => item !== id)
        : [id, ...state.savedIds],
    }));
    persist(get());
    haptic();
  },

  toggleFollow: (id) => {
    set((state) => ({
      followedIds: state.followedIds.includes(id)
        ? state.followedIds.filter((item) => item !== id)
        : [id, ...state.followedIds],
    }));
    persist(get());
    haptic();
  },

  rememberRecent: (id) => {
    set((state) => ({ recentIds: [id, ...state.recentIds.filter((item) => item !== id)].slice(0, 5) }));
    persist(get());
  },

  setAddByDefault: (value) => {
    set({ addByDefault: value });
    persist(get());
  },

  setShowInStory: (value) => {
    set({ showInStory: value });
    persist(get());
  },

  reset: () => {
    set({
      locations: baseLocations(),
      selectedLocation: null,
      storySelection: null,
      nearbyLocations: [],
      savedIds: [],
      followedIds: [],
      recentIds: [],
      addByDefault: false,
      showInStory: true,
      status: 'idle',
    });
    AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
  },
}));
