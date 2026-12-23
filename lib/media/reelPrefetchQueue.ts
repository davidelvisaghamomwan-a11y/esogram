import { prefetchNativeReelHead } from '@esogram/audio-mixer';
import { fetch } from 'expo/fetch';
import { workerHeadersFor } from './reelPlayerSources';

const HEAD_BYTES = 640 * 1024;

/** Range warmups never create players or write files to the complete-video cache. */
export function createReelPrefetchQueue() {
  let wanted: string[] = [];
  let paused = true;
  const running = new Map<string, AbortController>();
  const warmed = new Set<string>();

  function drain() {
    if (paused || running.size) return;
    const url = wanted.find((candidate) => !warmed.has(candidate));
    if (!url) return;
    const controller = new AbortController();
    running.set(url, controller);
    let timedOut = false;
    const deadline = setTimeout(() => { timedOut = true; controller.abort(); }, 5000);
    void (async () => {
      const headers = workerHeadersFor(url) ?? {};
      if (await prefetchNativeReelHead(url, HEAD_BYTES, headers, controller.signal) || controller.signal.aborted) return;
      const response = await fetch(url, {
        headers: { ...headers, Range: `bytes=0-${HEAD_BYTES - 1}` },
        signal: controller.signal,
      });
      const range = /^bytes 0-(\d+)\/\d+$/i.exec(response.headers.get('content-range') ?? '');
      if (response.status !== 206 || !range || Number(range[1]) >= HEAD_BYTES) {
        await response.body?.cancel();
        return;
      }
      const reader = response.body?.getReader();
      if (!reader) return;
      let bytes = 0;
      try {
        for (;;) {
          const part = await reader.read();
          if (part.done) break;
          bytes += part.value.byteLength;
          if (bytes > Number(range[1]) + 1) break;
        }
      } finally {
        await reader.cancel().catch(() => {});
      }
    })().catch(() => {}).finally(() => {
      clearTimeout(deadline);
      running.delete(url);
      if (wanted.includes(url) && (!controller.signal.aborted || timedOut)) warmed.add(url);
      drain();
    });
  }

  return {
    update(urls: string[]) {
      wanted = [...new Set(urls.filter((url) => /^https?:\/\//i.test(url)))];
      for (const url of warmed) if (!wanted.includes(url)) warmed.delete(url);
      for (const [url, controller] of running) if (!wanted.includes(url)) controller.abort();
      drain();
    },
    setPausedForPlayback(isBuffering: boolean) {
      paused = isBuffering;
      if (paused) for (const controller of running.values()) controller.abort();
      else drain();
    },
  };
}
