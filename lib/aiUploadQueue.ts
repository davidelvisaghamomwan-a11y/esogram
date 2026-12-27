/**
 * Background worker for AI character post uploads.
 *
 * `enqueueAiPost` saves the job and returns at once, so the studio never waits
 * for compression or network bytes and the layout stays the same. The queue
 * runs one job at a time; a restart loads saved jobs again and continues.
 * Screen callers watch useAiUploadStore for progress and completedTick.
 */
import { uploadPreparedAiPost } from '@/lib/media/aiPublish';
import type { PickedMedia } from '@/lib/uploads';
import {
  hydrateAiUploadJobs,
  persistAiUploadJobs,
  useAiUploadStore,
  type AiUploadJob,
} from '@/store/aiUploadStore';

const controllers = new Map<string, AbortController>();
let running = false;
let resumePromise: Promise<void> | null = null;

export type EnqueueAiPostInput = {
  characterId: string;
  characterName: string;
  body: string;
  soundtrack?: { audioId: string; audioName: string; audioArtist: string };
  photos?: PickedMedia[];
  video?: PickedMedia | null;
  scheduledAt?: string | null;
  previewUri?: string | null;
};

let counter = 0;
function newJobId(): string {
  counter = (counter + 1) % 1_000_000;
  return `ai-upload-${Date.now().toString(36)}-${counter.toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Saves the post at once (memory + AsyncStorage) and starts the background
 * upload without waiting for it. The returned job is already visible to the UI.
 */
export function enqueueAiPost(input: EnqueueAiPostInput): AiUploadJob {
  const photos = input.photos ?? [];
  const video = input.video ?? null;
  const now = Date.now();
  const job: AiUploadJob = {
    id: newJobId(),
    characterId: input.characterId,
    characterName: input.characterName,
    body: input.body ?? '',
    soundtrack: input.soundtrack,
    scheduledAt: input.scheduledAt ?? null,
    photos,
    video,
    previewUri: input.previewUri ?? photos[0]?.uri ?? null,
    status: 'queued',
    progress: 0,
    phase: 'Waiting to upload',
    error: null,
    createdAt: now,
    updatedAt: now,
    resultId: null,
    resultScheduledAt: null,
  };
  useAiUploadStore.getState().upsertJob(job);
  // Saved to the local database before any media work starts.
  persistAiUploadJobs();
  void pumpAiUploads();
  return job;
}

async function runJob(id: string): Promise<void> {
  const store = useAiUploadStore.getState;
  const job = store().jobs.find((item) => item.id === id);
  if (!job || job.status !== 'queued') return;
  const controller = new AbortController();
  controllers.set(id, controller);
  const patch = (value: Partial<AiUploadJob>) => store().patchJob(id, value);

  patch({ status: 'preparing', progress: 1, phase: 'Preparing media', error: null });
  persistAiUploadJobs();
  try {
    const result = await uploadPreparedAiPost({
      characterId: job.characterId,
      body: job.body,
      soundtrack: job.soundtrack,
      scheduledAt: job.scheduledAt ?? undefined,
      photos: job.photos,
      video: job.video,
      signal: controller.signal,
      onProgress: (fraction, label) => {
        const status: AiUploadJob['status'] = fraction < 0.32 ? 'preparing' : fraction < 0.96 ? 'uploading' : 'publishing';
        const progress = Math.max(1, Math.min(99, Math.round(fraction * 100)));
        patch({ status, progress, phase: label });
        if (progress % 10 === 0) persistAiUploadJobs();
      },
    });
    store().markCompleted(id, result.id, result.scheduled_at ?? null);
    persistAiUploadJobs();
    // Keep the finished row visible for a moment, then clear it.
    const clear = setTimeout(() => {
      store().removeJob(id);
      persistAiUploadJobs();
    }, 4000);
    (clear as unknown as { unref?: () => void })?.unref?.();
  } catch (error) {
    const cancelled =
      controller.signal.aborted || (error instanceof Error && error.message === 'cancelled');
    if (cancelled) {
      store().removeJob(id);
    } else {
      patch({
        status: 'failed',
        phase: 'Upload failed',
        error: error instanceof Error && error.message ? error.message : 'Upload failed. Try again.',
      });
    }
    persistAiUploadJobs();
  } finally {
    controllers.delete(id);
  }
}

/** Runs queued jobs one after another until the queue is empty. */
export async function pumpAiUploads(): Promise<void> {
  if (running) return;
  // Do not start the native foreground service when there is no upload to do.
  if (!useAiUploadStore.getState().jobs.some((item) => item.status === 'queued')) return;
  running = true;
  let release: (() => void) | undefined;
  try {
    const mod = await import('@/lib/backgroundWork');
    release = mod.startBackgroundWork('upload', 'Uploading AI post', 'Your post keeps uploading while you use other apps.');
  } catch {
    // Background keep-alive is optional.
  }
  try {
    for (;;) {
      const next = useAiUploadStore.getState().jobs.find((item) => item.status === 'queued');
      if (!next) break;
      await runJob(next.id);
    }
  } finally {
    release?.();
    running = false;
  }
}

/** Loads saved jobs after an app restart and continues interrupted uploads. */
export function resumeAiUploads(): Promise<void> {
  if (!resumePromise) {
    resumePromise = (async () => {
      await hydrateAiUploadJobs();
      persistAiUploadJobs();
      await pumpAiUploads();
    })().catch(() => {});
  }
  return resumePromise;
}

/** Stops one running upload; a queued job is removed at once. */
export function cancelAiUpload(id: string): void {
  const controller = controllers.get(id);
  if (controller) {
    controller.abort();
    return;
  }
  const job = useAiUploadStore.getState().jobs.find((item) => item.id === id);
  if (job && job.status !== 'done') {
    useAiUploadStore.getState().removeJob(id);
    persistAiUploadJobs();
  }
}

/** Puts a failed job back in the queue. */
export function retryAiUpload(id: string): void {
  const job = useAiUploadStore.getState().jobs.find((item) => item.id === id);
  if (!job || job.status !== 'failed') return;
  useAiUploadStore.getState().patchJob(id, {
    status: 'queued',
    progress: 0,
    phase: 'Waiting to upload',
    error: null,
  });
  persistAiUploadJobs();
  void pumpAiUploads();
}

/** Test hook: reset module-level queue state between cases. */
export function resetAiUploadQueueForTests(): void {
  for (const controller of controllers.values()) controller.abort();
  controllers.clear();
  running = false;
  resumePromise = null;
  counter = 0;
}
