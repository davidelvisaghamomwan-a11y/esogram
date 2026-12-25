import { compositePersonPhoto, compositePersonPhotoWithTransform, createPersonMask, type PersonMaskResult, type PersonTransform } from '@esogram/audio-mixer';
import { deleteAsync } from 'expo-file-system/legacy';

/** The temporary mask is removed on both successful and failed composition. */
export async function renderPhotoBackground(foreground: string, background: string, transform?: PersonTransform): Promise<PersonMaskResult> {
  const mask = await createPersonMask(foreground);
  try {
    return transform ? await compositePersonPhotoWithTransform(foreground, background, mask.uri, transform)
      : await compositePersonPhoto(foreground, background, mask.uri);
  } finally {
    await deleteAsync(mask.uri, { idempotent: true }).catch(() => {});
  }
}

/** A review reuses one mask; dispose waits for in-flight renders before removing it. */
export async function createPhotoBackgroundSession(foreground: string, background: string) {
  const mask = await createPersonMask(foreground);
  let closed = false;
  let disposal: Promise<void> | undefined;
  const pending = new Set<Promise<PersonMaskResult>>();
  return {
    render(transform?: PersonTransform): Promise<PersonMaskResult> {
      if (closed) return Promise.reject(new Error('Photo review was closed.'));
      const request = (async () => {
        const result = transform ? await compositePersonPhotoWithTransform(foreground, background, mask.uri, transform)
          : await compositePersonPhoto(foreground, background, mask.uri);
        if (closed) {
          await deleteAsync(result.uri, { idempotent: true }).catch(() => {});
          throw new Error('Photo review was closed.');
        }
        return result;
      })();
      pending.add(request);
      void request.then(() => pending.delete(request), () => pending.delete(request));
      return request;
    },
    dispose(): Promise<void> {
      if (!disposal) {
        closed = true;
        disposal = (async () => {
          await Promise.allSettled([...pending]);
          await deleteAsync(mask.uri, { idempotent: true }).catch(() => {});
        })();
      }
      return disposal;
    },
  };
}

export type PhotoBackgroundSession = Awaited<ReturnType<typeof createPhotoBackgroundSession>>;
