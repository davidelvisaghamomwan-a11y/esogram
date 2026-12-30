/**
 * Durable queue for AI character post uploads.
 *
 * `enqueueAiPost` saves the job here before any compression starts, so the
 * post is kept at once (AsyncStorage) and the studio keeps its normal layout
 * and controls. The runner in lib/aiUploadQueue.ts updates progress as the
 * background work goes on.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import type { PickedMedia } from '@/lib/uploads';

export type AiUploadStatus = 'queued' | 'preparing' | 'uploading' | 'publishing' | 'done' | 'failed';

export type AiUploadJob = {
  id: string;
  characterId: string;
  characterName: string;
  body: string;
  soundtrack?: { audioId: string; audioName: string; audioArtist: string };
  scheduledAt: string | null;
  photos: PickedMedia[];
  video: PickedMedia | null;
  /** Local file shown at once in the studio while the upload runs. */
  previewUri: string | null;
  status: AiUploadStatus;
  /** 0 to 100. */
  progress: number;
  phase: string;
  error: string | null;
  createdAt: number;
  updatedAt: number;
  resultId: string | null;
  resultScheduledAt: string | null;
};

export const AI_UPLOAD_STORAGE_KEY = 'esogram.ai-uploads.v1';

type AiUploadState = {
  jobs: AiUploadJob[];
  /** Increments each time a background upload finishes publishing. */
  completedTick: number;
  upsertJob: (job: AiUploadJob) => void;
  patchJob: (id: string, patch: Partial<AiUploadJob>) => void;
  removeJob: (id: string) => void;
  markCompleted: (id: string, resultId: string, resultScheduledAt: string | null) => void;
  replaceJobs: (jobs: AiUploadJob[]) => void;
};

export const useAiUploadStore = create<AiUploadState>((set) => ({
  jobs: [],
  completedTick: 0,
  upsertJob: (job) =>
    set((state) => {
      const exists = state.jobs.some((item) => item.id === job.id);
      return { jobs: exists ? state.jobs.map((item) => (item.id === job.id ? job : item)) : [...state.jobs, job] };
    }),
  patchJob: (id, patch) =>
    set((state) => ({
      jobs: state.jobs.map((item) => (item.id === id ? { ...item, ...patch, updatedAt: Date.now() } : item)),
    })),
  removeJob: (id) => set((state) => ({ jobs: state.jobs.filter((item) => item.id !== id) })),
  markCompleted: (id, resultId, resultScheduledAt) =>
    set((state) => ({
      jobs: state.jobs.map((item) =>
        item.id === id
          ? {
              ...item,
              status: 'done',
              progress: 100,
              phase: resultScheduledAt ? 'Scheduled' : 'Published',
              resultId,
              resultScheduledAt,
              updatedAt: Date.now(),
            }
          : item
      ),
      completedTick: state.completedTick + 1,
    })),
  replaceJobs: (jobs) => set({ jobs }),
}));

function pendingJobs(): AiUploadJob[] {
  return useAiUploadStore
    .getState()
    .jobs.filter((job) => job.status !== 'done' && job.characterId !== 'me');
}

/** Saves the jobs that still need work; finished rows leave the disk copy. */
export function persistAiUploadJobs(): void {
  try {
    void AsyncStorage.setItem(AI_UPLOAD_STORAGE_KEY, JSON.stringify(pendingJobs())).catch(() => {});
  } catch {
    // Storage failure keeps the in-memory queue alive.
  }
}

/** Loads saved jobs after a restart; interrupted jobs return as `queued`. */
export async function hydrateAiUploadJobs(): Promise<AiUploadJob[]> {
  try {
    const raw = await AsyncStorage.getItem(AI_UPLOAD_STORAGE_KEY);
    if (!raw) return useAiUploadStore.getState().jobs;
    const saved = JSON.parse(raw) as AiUploadJob[];
    if (!Array.isArray(saved)) return useAiUploadStore.getState().jobs;
    const current = useAiUploadStore.getState().jobs;
    const known = new Set(current.map((job) => job.id));
    const restored: AiUploadJob[] = [];
    for (const item of saved) {
      if (!item || typeof item.id !== 'string' || known.has(item.id)) continue;
      // Regular posts are not AI uploads; never restore them into the AI queue.
      if (item.characterId === 'me') continue;
      const interrupted = item.status === 'preparing' || item.status === 'uploading' || item.status === 'publishing';
      restored.push({
        ...item,
        photos: Array.isArray(item.photos) ? item.photos : [],
        video: item.video ?? null,
        scheduledAt: item.scheduledAt ?? null,
        previewUri: item.previewUri ?? null,
        status: interrupted ? 'queued' : item.status === 'failed' ? 'failed' : 'queued',
        progress: interrupted ? 0 : item.progress ?? 0,
        phase: interrupted ? 'Waiting to upload' : item.phase ?? 'Waiting to upload',
        error: interrupted ? null : item.error ?? null,
        resultId: item.resultId ?? null,
        resultScheduledAt: item.resultScheduledAt ?? null,
      });
    }
    if (restored.length) useAiUploadStore.getState().replaceJobs([...current, ...restored]);
    return useAiUploadStore.getState().jobs;
  } catch {
    return useAiUploadStore.getState().jobs;
  }
}
