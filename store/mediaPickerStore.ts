/**
 * Media picker state (Zustand).
 *
 * The picker, the camera tab, the album sheet and the preview screen all read
 * the same selection from here, so:
 *   - tapping a thumb in the grid updates the large preview instantly;
 *   - the camera can add a shot without losing what was already picked;
 *   - Back from the editor returns to the same grid, album and order;
 *   - multi-select numbers survive a tab switch.
 *
 * Only the picker keeps this state. `createStore` still owns the post, reel or
 * story after Next, so the two flows stay separate.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { saveResumeSection } from '@/lib/resumeState';
import {
  editFor,
  toSelection,
  type PickerAlbum,
  type PickerAsset,
  type PickerEdit,
  type PickerKind,
  type PickerSelection,
  type PickerTab,
} from '@/lib/mediaPickerData';

export type MediaPickerState = {
  kind: PickerKind;
  tab: PickerTab;
  albums: PickerAlbum[];
  /** Title shown in the albums row. */
  currentAlbum: string;
  /** null means Recents (the whole library). */
  selectedAlbumId: string | null;
  selected: PickerSelection[];
  /** Tapping a new thumb replaces the old one when this is false. */
  multiSelect: boolean;
  maxSelect: number;
  /** Index into `selected` that the large preview shows. */
  previewIndex: number;
  /** Reel length choice (15/30/60/90) used to filter clips. */
  length: number;
  /** Hard video limit for the current mode, in seconds. */
  maxSeconds: number;
  loading: boolean;
  error: string | null;

  /** Prepares the store for a mode. Keeps the selection if the mode matches. */
  configure: (kind: PickerKind, options?: { maxSelect?: number; maxSeconds?: number; length?: number }) => void;
  setTab: (tab: PickerTab) => void;
  setAlbums: (albums: PickerAlbum[]) => void;
  setAlbum: (id: string | null, title?: string) => void;
  setSelected: (assets: PickerAsset[]) => void;
  /** Adds or removes an asset. Returns the new order, or -1 when removed. */
  toggleSelect: (asset: PickerAsset) => number;
  remove: (id: string) => void;
  /** Drag to reorder clips in the Reel picker. */
  reorder: (from: number, to: number) => void;
  clear: () => void;
  setMultiSelect: (value: boolean) => void;
  setPreviewIndex: (index: number) => void;
  setLength: (seconds: number) => void;
  /** Updates one asset's crop, filter, mute or trim. */
  updateEdit: (id: string, patch: Partial<PickerEdit>) => void;
  /** Points a selection at a cropped file (the Crop step writes one). */
  replaceUri: (id: string, uri: string) => void;
  setLoading: (value: boolean) => void;
  setError: (message: string | null) => void;
  /** Replaces the whole selection with one captured asset (camera tab). */
  addCaptured: (asset: PickerAsset) => void;
};

let configuredKind: PickerKind | null = null;
let hydrated = false;

export const useMediaPickerStore = create<MediaPickerState>((set, get) => ({
  kind: 'story',
  tab: 'gallery',
  albums: [],
  currentAlbum: 'Recents',
  selectedAlbumId: null,
  selected: [],
  multiSelect: false,
  maxSelect: 10,
  previewIndex: 0,
  length: 30,
  maxSeconds: 60,
  loading: false,
  error: null,

  configure: (kind, options) => {
    configuredKind = kind;
    set((state) => {
      const changed = state.kind !== kind;
      return {
        kind,
        // A new mode starts on the grid with a clean selection.
        ...(changed
          ? {
              tab: 'gallery' as PickerTab,
              selected: [],
              previewIndex: 0,
              albums: [],
              selectedAlbumId: null,
              currentAlbum: 'Recents',
              error: null,
            }
          : {}),
        maxSelect: options?.maxSelect ?? state.maxSelect,
        maxSeconds: options?.maxSeconds ?? state.maxSeconds,
        length: options?.length ?? state.length,
      };
    });
  },

  setTab: (tab) => set({ tab }),

  setAlbums: (albums) => set({ albums }),

  setAlbum: (id, title) =>
    set({
      selectedAlbumId: id,
      currentAlbum: id ? (title ?? 'Album') : 'Recents',
    }),

  setSelected: (assets) =>
    set({ selected: assets.map(toSelection), previewIndex: 0, error: null }),

  toggleSelect: (asset) => {
    const state = get();
    const exists = state.selected.findIndex((item) => item.id === asset.id);

    if (exists >= 0) {
      const selected = state.selected.filter((item) => item.id !== asset.id);
      set({
        selected,
        previewIndex: Math.max(0, Math.min(state.previewIndex, selected.length - 1)),
      });
      return -1;
    }

    if (!state.multiSelect) {
      set({ selected: [toSelection(asset)], previewIndex: 0, error: null });
      return 0;
    }

    if (state.selected.length >= state.maxSelect) {
      set({ error: `You can pick up to ${state.maxSelect} items.` });
      return -1;
    }

    const selected = [...state.selected, toSelection(asset)];
    set({ selected, previewIndex: selected.length - 1, error: null });
    return selected.length - 1;
  },

  remove: (id) =>
    set((state) => {
      const selected = state.selected.filter((item) => item.id !== id);
      return {
        selected,
        previewIndex: Math.max(0, Math.min(state.previewIndex, selected.length - 1)),
      };
    }),

  reorder: (from, to) =>
    set((state) => {
      if (from === to || from < 0 || to < 0) return {};
      if (from >= state.selected.length || to >= state.selected.length) return {};
      const selected = [...state.selected];
      const [moved] = selected.splice(from, 1);
      selected.splice(to, 0, moved);
      return { selected, previewIndex: to };
    }),

  clear: () => set({ selected: [], previewIndex: 0, error: null }),

  setMultiSelect: (value) =>
    set((state) => ({
      multiSelect: value,
      // Turning multi-select off keeps the first item, like Instagram.
      selected: value ? state.selected : state.selected.slice(0, 1),
      previewIndex: value ? state.previewIndex : 0,
    })),

  setPreviewIndex: (index) =>
    set((state) => ({
      previewIndex: Math.max(0, Math.min(index, Math.max(0, state.selected.length - 1))),
    })),

  setLength: (seconds) => set({ length: seconds }),

  updateEdit: (id, patch) =>
    set((state) => ({
      selected: state.selected.map((item) => {
        if (item.id !== id) return item;
        const edit = { ...item.edit, ...patch };
        // Keep the trim window inside the clip and at least one second wide.
        const end = Math.min(edit.trimEnd || item.duration || 1, item.duration || edit.trimEnd || 1);
        const start = Math.max(0, Math.min(edit.trimStart, Math.max(0, end - 1)));
        return { ...item, edit: { ...edit, trimStart: start, trimEnd: end } };
      }),
    })),

  replaceUri: (id, uri) =>
    set((state) => ({
      selected: state.selected.map((item) => (item.id === id ? { ...item, uri } : item)),
    })),

  setLoading: (value) => set({ loading: value }),

  setError: (message) => set({ error: message }),

  addCaptured: (asset) =>
    set((state) => {
      const next = [...state.selected, { ...asset, edit: editFor(asset) }].slice(0, state.maxSelect);
      return {
        selected: next,
        previewIndex: Math.max(0, next.length - 1),
        tab: 'gallery',
        error: null,
      };
    }),
}));

export const MEDIA_PICKER_KEY = 'esogram.media-picker.v1';

/** Small JSON only: selected media keeps file URIs, never inline bitmaps. */
export function pickerSnapshot(state: MediaPickerState) {
  const selected = state.selected
    .filter((item) => !/^data:/i.test(item.uri) && item.uri.length < 1200)
    .slice(0, 10);
  return {
    kind: state.kind,
    tab: state.tab,
    selectedAlbumId: state.selectedAlbumId,
    currentAlbum: state.currentAlbum,
    selected,
    multiSelect: state.multiSelect,
    maxSelect: state.maxSelect,
    previewIndex: Math.max(0, Math.min(state.previewIndex, Math.max(0, selected.length - 1))),
    length: state.length,
    maxSeconds: state.maxSeconds,
  };
}

async function hydrateMediaPicker() {
  try {
    const raw = await AsyncStorage.getItem(MEDIA_PICKER_KEY);
    if (!raw || raw.length > 120_000) return;
    const saved = JSON.parse(raw) as Partial<ReturnType<typeof pickerSnapshot>>;
    if (!saved || typeof saved !== 'object') return;
    const savedKind = saved.kind === 'post' || saved.kind === 'story' || saved.kind === 'reel' ? saved.kind : null;
    if (!savedKind) return;
    // A picker already configured for another mode must keep its clean start.
    if (configuredKind && configuredKind !== savedKind) return;
    const selected = Array.isArray(saved.selected)
      ? saved.selected.filter((item) => item && typeof item.uri === 'string' && !/^data:/i.test(item.uri)).slice(0, 10)
      : [];
    useMediaPickerStore.setState((state) => ({
      ...state,
      kind: savedKind,
      tab: saved.tab === 'camera' || saved.tab === 'gallery' ? saved.tab : state.tab,
      selectedAlbumId: typeof saved.selectedAlbumId === 'string' ? saved.selectedAlbumId : null,
      currentAlbum: typeof saved.currentAlbum === 'string' ? saved.currentAlbum : 'Recents',
      selected,
      multiSelect: Boolean(saved.multiSelect),
      maxSelect: typeof saved.maxSelect === 'number' && saved.maxSelect > 0 ? saved.maxSelect : state.maxSelect,
      previewIndex: Math.max(0, Math.min(Number(saved.previewIndex) || 0, Math.max(0, selected.length - 1))),
      length: typeof saved.length === 'number' && saved.length > 0 ? saved.length : state.length,
      maxSeconds: typeof saved.maxSeconds === 'number' && saved.maxSeconds > 0 ? saved.maxSeconds : state.maxSeconds,
    }));
  } catch {
    // A corrupt picker snapshot starts clean.
  } finally {
    hydrated = true;
  }
}

if (typeof window !== 'undefined') {
  void hydrateMediaPicker();
  useMediaPickerStore.subscribe((state, previous) => {
    if (!hydrated) return;
    if (
      state.kind === previous.kind && state.tab === previous.tab && state.selected === previous.selected &&
      state.previewIndex === previous.previewIndex && state.selectedAlbumId === previous.selectedAlbumId &&
      state.multiSelect === previous.multiSelect && state.length === previous.length
    ) return;
    const snapshot = pickerSnapshot(state);
    saveResumeSection('picker', snapshot);
    AsyncStorage.setItem(MEDIA_PICKER_KEY, JSON.stringify(snapshot)).catch(() => {});
  });
}

export default useMediaPickerStore;
