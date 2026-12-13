/**
 * AI Creator Studio state (Zustand).
 *
 * One store owns the running tool, its progress, the three results, the drafts
 * list and the AI host. Screens never talk to the network directly.
 *
 * Progress: the Worker answers text tools in one call, so the bar climbs on a
 * timer while the request is open and jumps to 100% when the result lands. A
 * long job id (when the Worker starts queueing video) is polled every 2 seconds.
 */
import { create } from 'zustand';
import {
  chatWithAiHost,
  createAiHost,
  deleteAiDraft,
  fetchAiDrafts,
  fetchAiHost,
  fetchAiJob,
  saveAiDraft,
  runAiTool,
  isAiUnconfigured,
  type AiDraft,
  type AiHost,
  type AiToolType,
} from '@/lib/aiStudioApi';

export type ToolRun = {
  tool: AiToolType | null;
  inputText: string;
  inputMediaUrl: string | null;
  outputs: string[];
  selected: string | null;
  progress: number;
  busy: boolean;
  error: string | null;
};

type AiStudioState = ToolRun & {
  drafts: AiDraft[];
  draftsLoading: boolean;
  host: AiHost | null;
  hostLoading: boolean;
  hostChat: { from: 'me' | 'host'; text: string }[];
  hostBusy: boolean;

  setInput: (text: string) => void;
  setMedia: (url: string | null) => void;
  reset: () => void;
  generate: (tool: AiToolType, input?: { inputText?: string; inputMediaUrl?: string | null }) => Promise<boolean>;
  cancel: () => void;
  select: (output: string) => void;
  loadDrafts: () => Promise<void>;
  saveDraft: () => Promise<AiDraft | null>;
  removeDraft: (id: string) => Promise<boolean>;
  loadHost: () => Promise<void>;
  createHost: (input: { name: string; personality: string; knowledge?: string }) => Promise<boolean>;
  sendHostMessage: (text: string) => Promise<void>;
};

const START: ToolRun = {
  tool: null,
  inputText: '',
  inputMediaUrl: null,
  outputs: [],
  selected: null,
  progress: 0,
  busy: false,
  error: null,
};

let timer: ReturnType<typeof setInterval> | null = null;
let runToken = 0;
const hiddenDraftIds = new Set<string>();

function stopTimer() {
  if (timer) clearInterval(timer);
  timer = null;
}

export const useAiStudioStore = create<AiStudioState>((set, get) => ({
  ...START,
  drafts: [],
  draftsLoading: false,
  host: null,
  hostLoading: false,
  hostChat: [],
  hostBusy: false,

  setInput: (text) => set({ inputText: text }),
  setMedia: (url) => set({ inputMediaUrl: url }),
  reset: () => {
    stopTimer();
    runToken += 1;
    set({ ...START });
  },

  generate: async (tool, input) => {
    const state = get();
    const inputText = (input?.inputText ?? state.inputText).trim();
    const inputMediaUrl = input?.inputMediaUrl ?? state.inputMediaUrl;
    stopTimer();
    runToken += 1;
    const token = runToken;
    set({
      tool,
      inputText,
      inputMediaUrl,
      outputs: [],
      selected: null,
      busy: true,
      progress: 4,
      error: null,
    });
    timer = setInterval(() => {
      if (runToken !== token) return;
      set((current) => ({ progress: current.busy ? Math.min(94, current.progress + 3) : current.progress }));
    }, 400);
    try {
      const result = await runAiTool(tool, { inputText, inputMediaUrl });
      if (runToken !== token) return false;
      const outputs = result.outputs.length ? result.outputs : [];
      set({ outputs, progress: 100, busy: false, error: outputs.length ? null : 'No result. Try again.' });
      return outputs.length > 0;
    } catch (error) {
      if (runToken !== token) return false;
      const message = error instanceof Error ? error.message : 'The AI tool failed';
      set({
        busy: false,
        progress: 0,
        error: isAiUnconfigured(error)
          ? 'The server has no AI key. Add OPENAI_API_KEY in Cloudflare to turn the Studio on.'
          : message,
      });
      return false;
    } finally {
      stopTimer();
    }
  },

  cancel: () => {
    stopTimer();
    runToken += 1;
    set({ busy: false, progress: 0, error: null });
  },

  select: (output) => set({ selected: output }),

  loadDrafts: async () => {
    set({ draftsLoading: true });
    const drafts = await fetchAiDrafts();
    set({ drafts: drafts.filter((draft) => !hiddenDraftIds.has(draft.id)), draftsLoading: false });
  },

  saveDraft: async () => {
    const { tool, inputText, inputMediaUrl, outputs, selected } = get();
    if (!tool || outputs.length === 0) return null;
    const draft = await saveAiDraft({
      type: tool,
      inputText,
      inputMediaUrl,
      outputs,
      selectedOutput: selected ?? outputs[0],
    });
    if (draft) set((state) => ({ drafts: [draft, ...state.drafts] }));
    return draft;
  },

  removeDraft: async (id) => {
    const original = get().drafts.find((draft) => draft.id === id);
    if (!original || hiddenDraftIds.has(id)) return false;
    const index = get().drafts.findIndex((draft) => draft.id === id);
    hiddenDraftIds.add(id);
    set((state) => ({ drafts: state.drafts.filter((draft) => draft.id !== id) }));
    const ok = await deleteAiDraft(id).catch(() => false);
    if (!ok) {
      hiddenDraftIds.delete(id);
      set((state) => {
        if (state.drafts.some((draft) => draft.id === id)) return state;
        const drafts = [...state.drafts];
        drafts.splice(Math.min(index, drafts.length), 0, original);
        return { drafts };
      });
    }
    return ok;
  },

  loadHost: async () => {
    set({ hostLoading: true });
    const host = await fetchAiHost();
    set({ host, hostLoading: false });
  },

  createHost: async (input) => {
    set({ hostBusy: true });
    try {
      const host = await createAiHost(input);
      set({ host, hostBusy: false });
      return true;
    } catch (error) {
      set({ hostBusy: false });
      throw error;
    }
  },

  sendHostMessage: async (text) => {
    const body = text.trim();
    if (!body) return;
    set((state) => ({
      hostChat: [...state.hostChat, { from: 'me', text: body }],
      hostBusy: true,
    }));
    try {
      const reply = await chatWithAiHost(body);
      set((state) => ({ hostChat: [...state.hostChat, { from: 'host', text: reply }], hostBusy: false }));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The host did not answer';
      set((state) => ({
        hostChat: [...state.hostChat, { from: 'host', text: message }],
        hostBusy: false,
      }));
    }
  },
}));

/** Polls a job id until it is DONE or FAILED. Used by the video tools. */
export async function pollAiJob(id: string, onTick: (progress: number) => void): Promise<string[]> {
  for (let attempt = 0; attempt < 150; attempt += 1) {
    const job = await fetchAiJob(id);
    onTick(job.progress);
    if (job.status === 'DONE') return job.outputs;
    if (job.status === 'FAILED') throw new Error(job.error ?? 'The AI job failed');
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  throw new Error('The AI job took too long');
}
