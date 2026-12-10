/**
 * Voice state (Zustand + AsyncStorage).
 *
 * The messages themselves live in `store/dmStore.ts`: a voice message is a
 * DM message with `kind: 'voice'`. This store keeps what is personal to you:
 *
 *   transcriptions  message id -> text ("Transcribe" or Auto-transcribe)
 *   transcribing    message id -> true while the mock request runs
 *   played          message id -> true once you heard it to the end
 *   speeds          message id -> 1 | 1.5 | 2 (the 1x chip cycles)
 *   settings        allow, auto-transcribe, quality, auto-play
 *
 * Playback itself is the bubble's `expo-audio` player; `playingId` is here so
 * only one voice message plays at a time across the chat and the history list.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import {
  DEFAULT_VOICE_SETTINGS,
  mockTranscript,
  type VoiceSettings,
} from '@/data/mockVoice';

export type VoiceSpeed = 1 | 1.5 | 2;

type VoiceState = {
  transcriptions: Record<string, string>;
  transcribing: Record<string, boolean>;
  played: Record<string, boolean>;
  speeds: Record<string, VoiceSpeed>;
  settings: VoiceSettings;
  /** The message that is playing right now, in the chat or the history list. */
  playingId: string | null;

  /** POST /api/voice/:id/transcribe — two seconds, then the text. */
  requestTranscription: (messageId: string) => void;
  hideTranscription: (messageId: string) => void;
  markPlayed: (messageId: string) => void;
  cycleSpeed: (messageId: string) => VoiceSpeed;
  setPlaying: (messageId: string | null) => void;
  setSetting: <K extends keyof VoiceSettings>(key: K, value: VoiceSettings[K]) => void;
  /** Clears the transcriptions, played marks and speeds. Messages stay. */
  clearHistory: () => void;
};

const STORAGE_KEY = 'instaclone.voice.v1';

export const useVoiceStore = create<VoiceState>((set, get) => ({
  transcriptions: {},
  transcribing: {},
  played: {},
  speeds: {},
  settings: DEFAULT_VOICE_SETTINGS,
  playingId: null,

  requestTranscription: (messageId) => {
    if (get().transcriptions[messageId] || get().transcribing[messageId]) return;
    set((state) => ({ transcribing: { ...state.transcribing, [messageId]: true } }));
    setTimeout(() => {
      set((state) => ({
        transcribing: { ...state.transcribing, [messageId]: false },
        transcriptions: { ...state.transcriptions, [messageId]: mockTranscript(messageId) },
      }));
    }, 2000);
  },

  hideTranscription: (messageId) =>
    set((state) => {
      const next = { ...state.transcriptions };
      delete next[messageId];
      return { transcriptions: next };
    }),

  markPlayed: (messageId) =>
    set((state) => ({ played: { ...state.played, [messageId]: true } })),

  cycleSpeed: (messageId) => {
    const current = get().speeds[messageId] ?? 1;
    const next: VoiceSpeed = current === 1 ? 1.5 : current === 1.5 ? 2 : 1;
    set((state) => ({ speeds: { ...state.speeds, [messageId]: next } }));
    return next;
  },

  setPlaying: (messageId) => set({ playingId: messageId }),

  setSetting: (key, value) =>
    set((state) => ({ settings: { ...state.settings, [key]: value } })),

  clearHistory: () =>
    set({ transcriptions: {}, transcribing: {}, played: {}, speeds: {}, playingId: null }),
}));

/* AsyncStorage persistence                                                   */

type Persisted = Pick<VoiceState, 'transcriptions' | 'played' | 'speeds' | 'settings'>;

function persistedFields(state: VoiceState): Persisted {
  return {
    transcriptions: state.transcriptions,
    played: state.played,
    speeds: state.speeds,
    settings: state.settings,
  };
}

export async function hydrateVoiceStore(): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw) as Partial<Persisted>;
    useVoiceStore.setState({
      transcriptions: saved.transcriptions ?? {},
      played: saved.played ?? {},
      speeds: saved.speeds ?? {},
      settings: { ...DEFAULT_VOICE_SETTINGS, ...(saved.settings ?? {}) },
    });
  } catch {
    // A bad record starts fresh.
  }
}

useVoiceStore.subscribe((state) => {
  AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(persistedFields(state))).catch(() => {});
});

void hydrateVoiceStore();
