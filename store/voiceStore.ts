/**
 * Voice state (Zustand + AsyncStorage).
 *
 * The messages themselves live in `store/dmStore.ts`: a voice message is a
 * DM message with `kind: 'voice'`. This store keeps what is personal to you:
 *
 *   transcriptions  message id -> text ("Transcribe" or Auto-transcribe)
 *   transcribing    message id -> true while the request runs
 *   played          message id -> true once you heard it to the end
 *   speeds          message id -> 1 | 1.5 | 2 (the 1x chip cycles)
 *   settings        allow, auto-transcribe, quality, auto-play
 *
 * Playback itself is the bubble's `expo-audio` player; `playingId` is here so
 * only one voice message plays at a time across the chat and the history list.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { ApiError, apiRequest } from '@/lib/api';
import {
  DEFAULT_VOICE_SETTINGS,
  type VoiceSettings,
} from '@/data/mockVoice';

export type VoiceSpeed = 1 | 1.5 | 2;

type VoiceState = {
  transcriptions: Record<string, string>;
  transcribing: Record<string, boolean>;
  transcriptionErrors: Record<string, string>;
  played: Record<string, boolean>;
  speeds: Record<string, VoiceSpeed>;
  settings: VoiceSettings;
  /** The message that is playing right now, in the chat or the history list. */
  playingId: string | null;

  /** POST /api/voice/:id/transcribe. */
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
let historyGeneration = 0;

export const useVoiceStore = create<VoiceState>((set, get) => ({
  transcriptions: {},
  transcribing: {},
  transcriptionErrors: {},
  played: {},
  speeds: {},
  settings: DEFAULT_VOICE_SETTINGS,
  playingId: null,

  requestTranscription: (messageId) => {
    if (get().transcriptions[messageId] || get().transcribing[messageId]) return;
    set((state) => ({
      transcribing: { ...state.transcribing, [messageId]: true },
      transcriptionErrors: { ...state.transcriptionErrors, [messageId]: '' },
    }));
    const generation = historyGeneration;
    void apiRequest<{ text?: string }>(`/api/voice/${encodeURIComponent(messageId)}/transcribe`, { method: 'POST' }, 60000)
      .then((result) => {
        if (generation !== historyGeneration) return;
        if (typeof result.text !== 'string') throw new Error('Invalid transcription');
        if (!result.text.trim()) {
          set((state) => ({ transcriptionErrors: { ...state.transcriptionErrors, [messageId]: 'No speech was detected.' } }));
          return;
        }
        set((state) => ({ transcriptions: { ...state.transcriptions, [messageId]: result.text!.trim() } }));
      })
      .catch((error: unknown) => {
        if (generation !== historyGeneration) return;
        const message = error instanceof ApiError && error.status === 429
          ? 'Daily voice transcription limit reached.'
          : 'Transcription is unavailable. Please try again later.';
        set((state) => ({ transcriptionErrors: { ...state.transcriptionErrors, [messageId]: message } }));
      })
      .finally(() => {
        if (generation !== historyGeneration) return;
        set((state) => ({ transcribing: { ...state.transcribing, [messageId]: false } }));
      });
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

  clearHistory: () => {
    historyGeneration += 1;
    set({ transcriptions: {}, transcribing: {}, transcriptionErrors: {}, played: {}, speeds: {}, playingId: null });
  },
}));

/* AsyncStorage persistence                                                   */

type Persisted = Pick<VoiceState, 'transcriptions' | 'played' | 'speeds' | 'settings'> & { transcriptionsVersion: 2 };

function persistedFields(state: VoiceState): Persisted {
  return {
    transcriptions: state.transcriptions,
    transcriptionsVersion: 2,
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
      transcriptions: saved.transcriptionsVersion === 2 ? (saved.transcriptions ?? {}) : {},
      played: saved.played ?? {},
      speeds: saved.speeds ?? {},
      settings: {
        ...DEFAULT_VOICE_SETTINGS,
        ...(saved.settings ?? {}),
        autoTranscribe: saved.transcriptionsVersion === 2 && Boolean(saved.settings?.autoTranscribe),
      },
    });
  } catch {
    // A bad record starts fresh.
  }
}

useVoiceStore.subscribe((state) => {
  AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(persistedFields(state))).catch(() => {});
});

void hydrateVoiceStore();
