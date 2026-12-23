/** Capture local editor media without using the native thumbnail module. */
export async function readWebFilmstrip(uri: string, times: number[], signal: AbortSignal): Promise<string[]> {
  if (signal.aborted || typeof document === 'undefined') return [];
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.crossOrigin = 'anonymous';
  const frames: string[] = [];

  const waitFor = (event: 'loadeddata' | 'seeked', start: () => void) => new Promise<void>((resolve, reject) => {
    const abort = () => finish(new Error('Video thumbnail unavailable'));
    const loaded = () => finish();
    const timeout = setTimeout(abort, 2500);
    function finish(error?: Error) {
      clearTimeout(timeout);
      video.removeEventListener(event, loaded);
      video.removeEventListener('error', abort);
      signal.removeEventListener('abort', abort);
      if (error) reject(error);
      else resolve();
    }
    signal.addEventListener('abort', abort, { once: true });
    video.addEventListener(event, loaded, { once: true });
    video.addEventListener('error', abort, { once: true });
    if (signal.aborted) { abort(); return; }
    try { start(); } catch { abort(); }
  });

  try {
    await waitFor('loadeddata', () => { video.src = uri; });
    if (!video.videoWidth || !video.videoHeight) return [];
    const canvas = document.createElement('canvas');
    const ratio = Math.min(1, 180 / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.max(1, Math.round(video.videoWidth * ratio));
    canvas.height = Math.max(1, Math.round(video.videoHeight * ratio));
    const ctx = canvas.getContext('2d');
    if (!ctx) return [];
    for (const time of times) {
      if (signal.aborted) return [];
      const end = Number.isFinite(video.duration) ? Math.max(0, video.duration - 0.05) : time;
      const target = Math.max(0, Math.min(time, end));
      if (Math.abs(video.currentTime - target) > 0.001) {
        await waitFor('seeked', () => { video.currentTime = target; });
      }
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      frames.push(canvas.toDataURL('image/jpeg', 0.65));
    }
  } catch {
    // Unsupported and cross-origin sources fall back to the existing film icon.
  } finally {
    video.removeAttribute('src');
    video.load();
  }
  return signal.aborted ? [] : frames;
}
