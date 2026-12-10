/**
 * Sticker, GIF and emoji state (Zustand + AsyncStorage).
 *
 * Recent lists are ids, newest first, capped at 10. Favorites and added packs
 * are ids too. The items themselves stay in `data/mockStickers.ts`, so a real
 * API only replaces the lookup.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

export type StickerSettings = {
  showStickers: boolean;
  showGifs: boolean;
  showAvatars: boolean;
  autoplayGifs: boolean;
  saveRecent: boolean;
};

const DEFAULT_SETTINGS: StickerSettings = {
  showStickers: true,
  showGifs: true,
  showAvatars: true,
  autoplayGifs: true,
  saveRecent: true,
};

type StickerState = {
  recentStickers: string[];
  recentGifs: string[];
  recentEmojis: string[];
  favoriteStickers: string[];
  favoriteGifs: string[];
  packs: string[];
  settings: StickerSettings;
  /** Emoji id -> the skin tone character you picked. */
  skinTones: Record<string, string>;

  addRecent: (kind: 'sticker' | 'gif' | 'emoji', id: string) => void;
  toggleFavorite: (kind: 'sticker' | 'gif', id: string) => void;
  addPack: (packId: string) => void;
  removePack: (packId: string) => void;
  setSetting: <K extends keyof StickerSettings>(key: K, value: StickerSettings[K]) => void;
  setSkinTone: (emojiId: string, tone: string) => void;
  clearRecent: (kind?: 'sticker' | 'gif' | 'emoji') => void;
};

const STORAGE_KEY = 'instaclone.stickers.v1';

function pushRecent(list: string[], id: string): string[] {
  return [id, ...list.filter((item) => item !== id)].slice(0, 10);
}

export const useStickerStore = create<StickerState>((set) => ({
  recentStickers: [],
  recentGifs: [],
  recentEmojis: [],
  favoriteStickers: [],
  favoriteGifs: [],
  packs: [],
  settings: DEFAULT_SETTINGS,
  skinTones: {},

  addRecent: (kind, id) => {
    set((state) => {
      if (!state.settings.saveRecent && kind !== 'emoji') return state;
      if (kind === 'sticker') return { recentStickers: pushRecent(state.recentStickers, id) };
      if (kind === 'gif') return { recentGifs: pushRecent(state.recentGifs, id) };
      return { recentEmojis: pushRecent(state.recentEmojis, id) };
    });
  },

  toggleFavorite: (kind, id) => {
    set((state) => {
      const key = kind === 'sticker' ? 'favoriteStickers' : 'favoriteGifs';
      const list = state[key];
      return { [key]: list.includes(id) ? list.filter((item) => item !== id) : [id, ...list] };
    });
  },

  addPack: (packId) =>
    set((state) => ({
      packs: state.packs.includes(packId) ? state.packs : [packId, ...state.packs],
    })),

  removePack: (packId) =>
    set((state) => ({ packs: state.packs.filter((item) => item !== packId) })),

  setSetting: (key, value) =>
    set((state) => ({ settings: { ...state.settings, [key]: value } })),

  setSkinTone: (emojiId, tone) =>
    set((state) => ({ skinTones: { ...state.skinTones, [emojiId]: tone } })),

  clearRecent: (kind) =>
    set((state) => {
      if (kind === 'sticker') return { recentStickers: [] };
      if (kind === 'gif') return { recentGifs: [] };
      if (kind === 'emoji') return { recentEmojis: [] };
      return { recentStickers: [], recentGifs: [], recentEmojis: [] };
    }),
}));

/* AsyncStorage persistence                                                   */

type Persisted = Pick<
  StickerState,
  | 'recentStickers'
  | 'recentGifs'
  | 'recentEmojis'
  | 'favoriteStickers'
  | 'favoriteGifs'
  | 'packs'
  | 'settings'
  | 'skinTones'
>;

function persistedFields(state: StickerState): Persisted {
  return {
    recentStickers: state.recentStickers,
    recentGifs: state.recentGifs,
    recentEmojis: state.recentEmojis,
    favoriteStickers: state.favoriteStickers,
    favoriteGifs: state.favoriteGifs,
    packs: state.packs,
    settings: state.settings,
    skinTones: state.skinTones,
  };
}

export async function hydrateStickerStore(): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw) as Partial<Persisted>;
    useStickerStore.setState({
      recentStickers: saved.recentStickers ?? [],
      recentGifs: saved.recentGifs ?? [],
      recentEmojis: saved.recentEmojis ?? [],
      favoriteStickers: saved.favoriteStickers ?? [],
      favoriteGifs: saved.favoriteGifs ?? [],
      packs: saved.packs ?? [],
      settings: { ...DEFAULT_SETTINGS, ...(saved.settings ?? {}) },
      skinTones: saved.skinTones ?? {},
    });
  } catch {
    // A bad record starts fresh.
  }
}

useStickerStore.subscribe((state) => {
  AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(persistedFields(state))).catch(() => {});
});

void hydrateStickerStore();
