/**
 * Publishes editor posts in the background.
 *
 * The editor prepares the local photo or video files, hands the job here and
 * closes at once. The upload, publish and feed update then run without any
 * screen mounted, so the user can keep using the app. Progress and failures
 * show in the Home upload banner through `useAiUploadStore`.
 */
import { feedPostFromRow } from '@/lib/feed';
import { publishSinglePhotoPost, type PublishPostInput, type PublishPostResult } from '@/lib/media/publishPost';
import { publishVideoReel } from '@/lib/media/publishReel';
import type { AiUploadStatus } from '@/store/aiUploadStore';
import { useAiUploadStore } from '@/store/aiUploadStore';
import type { CreateMedia } from '@/store/createStore';
import { useFeedStore } from '@/store/feedStore';
import { useProfileStore } from '@/store/profileStore';

type AfterPublish = (
  id: string | undefined,
  files: string[],
  scheduled: boolean,
  scheduledAt?: string
) => void | Promise<void>;

type PhotoBackgroundInput = Omit<PublishPostInput, 'signal' | 'onProgress'>;

type VideoBackgroundInput = Omit<
  Parameters<typeof publishVideoReel>[0],
  'signal' | 'onProgress' | 'onPublish' | 'onRenderedMedia'
>;

let activeCount = 0;
const idleWaiters: (() => void)[] = [];

function beginJob(): void {
  activeCount += 1;
}

function endJob(): void {
  activeCount = Math.max(0, activeCount - 1);
  if (activeCount > 0) return;
  for (const resolve of idleWaiters.splice(0)) resolve();
}

/** Resolves when no editor post is still uploading in the background. */
export function whenBackgroundPostsIdle(): Promise<void> {
  if (activeCount === 0) return Promise.resolve();
  return new Promise((resolve) => idleWaiters.push(resolve));
}

function jobStatus(label: string, value: number): AiUploadStatus {
  if (value >= 90 || /publish|saving/i.test(label)) return 'publishing';
  return /upload/i.test(label) ? 'uploading' : 'preparing';
}

function report(jobId: string, value: number, label: string): void {
  const progress = Math.max(1, Math.min(99, Math.round(Number(value) || 0)));
  useAiUploadStore.getState().patchJob(jobId, {
    status: jobStatus(label, progress),
    progress,
    phase: label || 'Posting…',
  });
}

function finishJob(jobId: string, resultId: string, scheduledAt: string | null): void {
  const store = useAiUploadStore.getState();
  store.markCompleted(jobId, resultId, scheduledAt);
  const clear = setTimeout(() => {
    useAiUploadStore.getState().removeJob(jobId);
  }, 2500);
  (clear as unknown as { unref?: () => void })?.unref?.();
  if (scheduledAt) {
    useFeedStore.getState().showToast(
      `Post scheduled for ${new Date(scheduledAt).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`
    );
  } else {
    useFeedStore.getState().showToast('Your post was shared');
  }
}

function failJob(jobId: string, error: unknown): void {
  useAiUploadStore.getState().patchJob(jobId, {
    status: 'failed',
    phase: 'Posting failed',
    error: error instanceof Error && error.message ? error.message : 'Could not post this post. Please try again.',
  });
}

/** Uploads a photo post or carousel after the editor has closed. */
export function startBackgroundPhotoPost(
  jobId: string,
  input: PhotoBackgroundInput,
  afterPublish?: AfterPublish
): void {
  beginJob();
  const controller = new AbortController();
  const mediaList = Array.isArray(input.media) ? input.media : [input.media];
  const files = mediaList.map((item) => item.uri);
  useAiUploadStore.getState().patchJob(jobId, {
    status: 'preparing',
    progress: 5,
    phase: 'Preparing upload',
    error: null,
  });
  void (async () => {
    try {
      const result: PublishPostResult = await publishSinglePhotoPost({
        ...input,
        signal: controller.signal,
        onProgress: (value, label) => report(jobId, Math.max(5, value), label),
      });
      const resultId = result.id ?? result.serverId ?? '';
      const scheduledAt = result.scheduled ? (result.scheduledAt ?? input.scheduledAt ?? null) : null;
      finishJob(jobId, resultId, scheduledAt);
      await afterPublish?.(result.scheduled ? undefined : (result.id ?? result.serverId), files, result.scheduled === true, scheduledAt ?? undefined);
    } catch (error) {
      failJob(jobId, error);
    } finally {
      endJob();
    }
  })();
}

/** Uploads a video or reel post after the editor has closed. */
export function startBackgroundVideoPost(
  jobId: string,
  input: VideoBackgroundInput,
  rendered: CreateMedia,
  afterPublish?: AfterPublish
): void {
  beginJob();
  const controller = new AbortController();
  let renderedUri = rendered.uri;
  useAiUploadStore.getState().patchJob(jobId, {
    status: 'preparing',
    progress: 5,
    phase: 'Preparing upload',
    error: null,
  });
  void (async () => {
    try {
      const result = await publishVideoReel({
        ...input,
        signal: controller.signal,
        onProgress: (value, label) => report(jobId, Math.max(5, value), label),
        onPublish: () => report(jobId, 95, 'Publishing reel'),
        onRenderedMedia: (uri) => { renderedUri = uri; },
      });
      if (result.moderation?.status === 'blocked') throw new Error('This video can’t be shared.');
      let localPostId = result.row?.id;
      if (result.row?.id) useFeedStore.getState().prependPost(feedPostFromRow(result.row));
      else if (result.mocked && result.post) {
        // No server in mock mode: save the video post in the local profile
        // too, so Home and the profile grid show it right away.
        const profile = useProfileStore.getState();
        const audienceKey = input.audience === 'CLOSE_FRIENDS' ? 'close_friends' : input.audience === 'FRIENDS' ? 'friends' : input.audience === 'SUBSCRIBERS' ? 'subscribers' : input.audience === 'ONLY_ME' ? 'only_me' : 'everyone';
        localPostId = profile.addPost(renderedUri, input.caption, {
          media: [{ url: renderedUri, type: 'video', width: rendered.width, height: rendered.height }],
          locationId: input.locationId,
          tagged: input.taggedUsers?.map((tag) => tag.username ?? '').filter(Boolean) ?? [],
          audience: audienceKey,
        }) || result.post.id;
        useFeedStore.getState().prependPost({
          ...result.post,
          id: localPostId,
          image: renderedUri,
          author: {
            ...result.post.author,
            username: profile.me,
            avatar: profile.users?.[profile.me]?.avatar || result.post.author.avatar,
          },
          media: result.post.media?.length
            ? result.post.media.map((item, index) => (index === 0 ? { ...item, id: `${localPostId}-media-0`, type: 'video' as const, url: renderedUri } : item))
            : [{ id: `${localPostId}-media-0`, type: 'video' as const, url: renderedUri }],
        });
      }
      const resultId = result.row?.id ?? localPostId ?? '';
      const scheduledAt = result.scheduled ? (result.scheduledPost?.scheduled_at ?? input.scheduledAt ?? null) : null;
      finishJob(jobId, resultId, scheduledAt);
      await afterPublish?.(result.scheduled ? undefined : localPostId, [renderedUri], result.scheduled === true, scheduledAt ?? undefined);
    } catch (error) {
      failJob(jobId, error);
    } finally {
      endJob();
    }
  })();
}
