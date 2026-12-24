/**
 * Create / upload state (Zustand + AsyncStorage for drafts).
 *
 * One store carries the post through every step:
 *   select -> edit -> caption -> (tag people / location / music / settings) -> publish
 *
 * The intermediate values live here, not in route params, so going Back never
 * loses the caption, the filters or the tags. Only drafts are written to disk.
 */
import { auth } from '@/lib/firebase';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { ensureLaunchCleanup } from '@/lib/launchCleanup';

export type CreateKind = 'post' | 'reel' | 'story';
export type MediaKind = 'image' | 'video';

export type CreateMedia = {
  fileName?: string;
  mimeType?: string;
  fileSize?: number | null;
  cropRatio?: number;
  rotation?: number;
  uri: string;
  /** Original picked file retained so edits can be reset without data loss. */
  originalUri?: string;
  type: MediaKind;
  width: number;
  height: number;
  duration?: number;
  /** Still frame of a video, for the trim preview and the timeline. */
  thumbnail?: string;
  /** True when the local video file already contains the native editor's rendered edits. */
  editedExport?: boolean;
};

export type CreateTagTrackPoint = { t: number; x: number; y: number };
export type CreateTag = {
  id: string;
  username: string;
  x: number;
  y: number;
  /** Reel tag: second in the video when the tag appears. */
  time?: number;
  /** Reel tag: position keyframes so the tag follows the person. */
  track?: CreateTagTrackPoint[];
};
export type CreateLocation = {
  id: string;
  name: string;
  subtitle: string;
  address?: string;
  city?: string;
  country?: string;
  lat?: number;
  lng?: number;
};
export type CreateMusic = {
  id: string;
  title: string;
  artist: string;
  /** Audius stream URL proxied by the Esogram Worker for playback. */
  previewUrl?: string | null;
  /** Start position within the source track, in seconds. */
  startTime?: number;
  /** Selected soundtrack clip length, in seconds (15 s at most for a photo). */
  duration?: number;
  /** Full source track length from the live Audius catalogue, in seconds. */
  trackDuration?: number;
  /** Explicit selected source range, in seconds. */
  trimStart?: number;
  trimDuration?: number;
  /** Start at zero and repeat the selected song until the media ends. */
  loopToFit?: boolean;
};

export type Adjustments = {
  brightness: number;
  contrast: number;
  structure: number;
  saturation: number;
  warmth: number;
  highlights: number;
  shadows: number;
  vignette: number;
};

export type CreateSettings = {
  hideLikes: boolean;
  disableComments: boolean;
  hideFromFeed: boolean;
  allowRemix: boolean;
};

/** The apps a post can also go to. The switches only record the choice. */
export type ShareTargets = { facebook: boolean; threads: boolean; whatsapp: boolean };
export type CreateAudience = 'Everyone' | 'Friends' | 'Subscribers' | 'Only you' | 'Followers only' | 'Close friends';

export type MediaEdit = { filter: string; adjustments: Adjustments };

export type CreateDraft = {
  ownerId?: string;
  id: string;
  createdAt: string;
  kind: CreateKind;
  media: CreateMedia[];
  caption: string;
  tags: CreateTag[];
  location: CreateLocation | null;
  music: CreateMusic | null;
  /** 0 to 1: the clip's own sound level in the edit mix. */
  videoVolume: number;
  /** 0 to 1: the added soundtrack level in the edit mix. */
  musicVolume: number;
  filter: string;
  adjustments: Adjustments;
  /** Filter + sliders for every photo in a carousel, keyed by uri. */
  mediaEdits: Record<string, MediaEdit>;
  settings: CreateSettings;
};

export const DEFAULT_ADJUSTMENTS: Adjustments = {
  brightness: 0,
  contrast: 0,
  structure: 0,
  saturation: 0,
  warmth: 0,
  highlights: 0,
  shadows: 0,
  vignette: 0,
};

export const DEFAULT_SETTINGS: CreateSettings = {
  hideLikes: false,
  disableComments: false,
  hideFromFeed: false,
  allowRemix: true,
};

/** Filter presets. `tint` is drawn as a translucent overlay on the preview. */
export const FILTERS: { name: string; tint: string; opacity: number }[] = [
  { name: 'Original', tint: 'transparent', opacity: 0 },
  { name: 'Clarendon', tint: '#B9D4FF', opacity: 0.18 },
  { name: 'Juno', tint: '#FFD9A0', opacity: 0.16 },
  { name: 'Lark', tint: '#CFF5D8', opacity: 0.14 },
  { name: 'Moon', tint: '#D8D8D8', opacity: 0.3 },
  { name: 'Gingham', tint: '#FFF2D6', opacity: 0.22 },
  { name: 'Valencia', tint: '#FFC9A3', opacity: 0.2 },
];

type CreateState = {
  kind: CreateKind;
  media: CreateMedia[];
  activeIndex: number;
  filter: string;
  adjustments: Adjustments;
  mediaEdits: Record<string, MediaEdit>;
  caption: string;
  tags: CreateTag[];
  location: CreateLocation | null;
  music: CreateMusic | null;
  videoVolume: number;
  musicVolume: number;
  settings: CreateSettings;
  shareTo: ShareTargets;
  audience: CreateAudience;
  reminder: string | null;
  drafts: CreateDraft[];
  /** Upload progress 0-100 while publishing. */
  progress: number;
  /** The frame the reel shows before it plays. Empty means the first frame. */
  reelCover: string | null;

  setKind: (kind: CreateKind) => void;
  setReelCover: (uri: string | null) => void;
  /** A new selection starts clean: tags/filter/edits belong to the old media. */
  setMedia: (media: CreateMedia[]) => void;
  addMedia: (media: CreateMedia) => void;
  setActiveIndex: (index: number) => void;
  setPhotoGeometry: (geometry: Pick<CreateMedia, 'cropRatio' | 'rotation'>) => void;
  setFilter: (name: string) => void;
  setAdjustment: (key: keyof Adjustments, value: number) => void;
  resetAdjustments: () => void;
  applyEditsToAll: () => void;
  setCaption: (caption: string) => void;
  addTag: (tag: CreateTag) => void;
  moveTag: (id: string, x: number, y: number, time?: number) => void;
  removeTag: (id: string) => void;
  setLocation: (location: CreateLocation | null) => void;
  setMusic: (music: CreateMusic | null) => void;
  setVideoVolume: (value: number) => void;
  setMusicVolume: (value: number) => void;
  setSetting: (key: keyof CreateSettings, value: boolean) => void;
  setShareTo: (key: keyof ShareTargets, value: boolean) => void;
  setAudience: (audience: CreateAudience) => void;
  setReminder: (reminder: string | null) => void;
  setProgress: (progress: number) => void;
  saveDraft: () => string;
  deleteDraft: (id: string) => void;
  loadDraft: (id: string) => boolean;
  clearCreate: () => void;
};

function emptyCreate() {
  return {
    kind: 'post' as CreateKind,
    media: [] as CreateMedia[],
    activeIndex: 0,
    filter: 'Original',
    adjustments: { ...DEFAULT_ADJUSTMENTS },
    mediaEdits: {} as Record<string, MediaEdit>,
    caption: '',
    tags: [] as CreateTag[],
    location: null,
    music: null,
    videoVolume: 1,
    musicVolume: 1,
    settings: { ...DEFAULT_SETTINGS },
    shareTo: { facebook: false, threads: false, whatsapp: false },
    audience: 'Everyone' as CreateAudience,
    reminder: null,
    progress: 0,
    reelCover: null as string | null,
  };
}

export const useCreateStore = create<CreateState>()((set, get) => ({
  ...emptyCreate(),
  drafts: [],

  setKind: (kind) => set({ kind }),

  setReelCover: (uri) => set({ reelCover: uri }),

  setMedia: (media) =>
    set({
      media,
      activeIndex: 0,
      filter: 'Original',
      adjustments: { ...DEFAULT_ADJUSTMENTS },
      mediaEdits: {},
      tags: [],
      caption: '',
      location: null,
      music: null,
      videoVolume: 1,
      musicVolume: 1,
      settings: { ...DEFAULT_SETTINGS },
      progress: 0,
      reelCover: null,
    }),

  addMedia: (media) =>
    set((state) => ({ media: [...state.media, media], activeIndex: state.media.length })),

  /** Switches the active photo and loads that photo's own filter and sliders. */
  setActiveIndex: (index) =>
    set((state) => {
      const next = Math.max(0, Math.min(index, state.media.length - 1));
      const uri = state.media[next]?.uri;
      const edit = uri ? state.mediaEdits[uri] : undefined;
      return {
        activeIndex: next,
        filter: edit?.filter ?? 'Original',
        adjustments: edit?.adjustments ?? { ...DEFAULT_ADJUSTMENTS },
      };
    }),

  setPhotoGeometry: (geometry) =>
    set((state) => ({
      media: state.media.map((item, index) =>
        index === state.activeIndex && item.type === 'image' ? { ...item, ...geometry } : item
      ),
    })),

  setFilter: (name) =>
    set((state) => {
      const uri = state.media[state.activeIndex]?.uri;
      return {
        filter: name,
        mediaEdits: uri
          ? { ...state.mediaEdits, [uri]: { filter: name, adjustments: state.adjustments } }
          : state.mediaEdits,
      };
    }),

  setAdjustment: (key, value) =>
    set((state) => {
      const adjustments = {
        ...state.adjustments,
        [key]: Math.max(-100, Math.min(100, value)),
      };
      const uri = state.media[state.activeIndex]?.uri;
      return {
        adjustments,
        mediaEdits: uri ? { ...state.mediaEdits, [uri]: { filter: state.filter, adjustments } } : state.mediaEdits,
      };
    }),

  resetAdjustments: () =>
    set((state) => {
      const uri = state.media[state.activeIndex]?.uri;
      const mediaEdits = { ...state.mediaEdits };
      if (uri) delete mediaEdits[uri];
      return { adjustments: { ...DEFAULT_ADJUSTMENTS }, filter: 'Original', mediaEdits };
    }),

  /** Copies the current photo's filter and sliders to every selected photo. */
  applyEditsToAll: () =>
    set((state) => {
      const edit: MediaEdit = { filter: state.filter, adjustments: state.adjustments };
      const mediaEdits: Record<string, MediaEdit> = {};
      for (const item of state.media) mediaEdits[item.uri] = edit;
      return { mediaEdits };
    }),

  setCaption: (caption) => set({ caption }),

  addTag: (tag) =>
    set((state) => ({
      tags: [...state.tags.filter((item) => item.username !== tag.username), tag],
    })),

  moveTag: (id, x, y, time) =>
    set((state) => ({
      tags: state.tags.map((tag) => {
        if (tag.id !== id) return tag;
        if (time === undefined) return { ...tag, x, y };
        const track = [...(tag.track ?? []).filter((point) => Math.abs(point.t - time) > 0.05), { t: time, x, y }]
          .sort((a, b) => a.t - b.t);
        return { ...tag, x, y, track };
      }),
    })),

  removeTag: (id) => set((state) => ({ tags: state.tags.filter((tag) => tag.id !== id) })),

  setLocation: (location) => set({ location }),

  setMusic: (music) => set({ music }),

  setVideoVolume: (value) => set({ videoVolume: Math.max(0, Math.min(1, value)) }),

  setMusicVolume: (value) => set({ musicVolume: Math.max(0, Math.min(1, value)) }),

  setSetting: (key, value) =>
    set((state) => ({ settings: { ...state.settings, [key]: value } })),

  setShareTo: (key, value) =>
    set((state) => ({ shareTo: { ...state.shareTo, [key]: value } })),

  setAudience: (audience) => set({ audience }),

  setReminder: (reminder) => set({ reminder }),

  setProgress: (progress) => set({ progress: Math.max(0, Math.min(100, progress)) }),

  /** Stores the draft in the list; the subscriber below writes it to disk. */
  saveDraft: () => {
    const state = get();
    const id = `draft-${Date.now()}`;
    const draft: CreateDraft = {
      ownerId: auth?.currentUser?.uid,
      id,
      createdAt: new Date().toISOString(),
      kind: state.kind,
      media: state.media,
      caption: state.caption,
      tags: state.tags,
      location: state.location,
      music: state.music,
      videoVolume: state.videoVolume,
      musicVolume: state.musicVolume,
      filter: state.filter,
      adjustments: state.adjustments,
      mediaEdits: state.mediaEdits,
      settings: state.settings,
    };
    set((current) => ({ drafts: [draft, ...current.drafts] }));
    return id;
  },

  deleteDraft: (id) =>
    set((state) => ({ drafts: state.drafts.filter((draft) => draft.id !== id) })),

  loadDraft: (id) => {
    const draft = get().drafts.find((item) => item.id === id);
    if (!draft) return false;
    set({
      kind: draft.kind,
      media: draft.media,
      activeIndex: 0,
      caption: draft.caption,
      tags: draft.tags,
      location: draft.location,
      music: draft.music,
      videoVolume: draft.videoVolume ?? 1,
      musicVolume: draft.musicVolume ?? 1,
      filter: draft.filter,
      adjustments: draft.adjustments,
      mediaEdits: draft.mediaEdits ?? {},
      settings: draft.settings,
      progress: 0,
    });
    return true;
  },

  clearCreate: () => set({ ...emptyCreate() }),
}));

/* -------------------------------------------------------------------------- */
/* Drafts persistence                                                         */
/* -------------------------------------------------------------------------- */

const DRAFTS_KEY = 'instaclone.create.drafts.v1';

async function loadDrafts() {
  try {
    // An app update clears transient drafts before any store reads them.
    await ensureLaunchCleanup();
    const raw = await AsyncStorage.getItem(DRAFTS_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as CreateDraft[];
    if (Array.isArray(parsed)) useCreateStore.setState({ drafts: parsed });
  } catch {
    // A corrupt value starts with no drafts.
  }
}

if (typeof window !== 'undefined') {
  void loadDrafts();
  useCreateStore.subscribe((state, previous) => {
    if (state.drafts === previous.drafts) return;
    AsyncStorage.setItem(DRAFTS_KEY, JSON.stringify(state.drafts)).catch(() => {});
  });
}

export default useCreateStore;
