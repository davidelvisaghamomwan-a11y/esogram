import { ALL_FORMATS, BlobSource, BufferTarget, Conversion, Input, Mp4OutputFormat, Output } from 'mediabunny';

export async function exportStoryCut(uri: string, end: number, signal?: AbortSignal) {
  const response = await fetch(uri, { signal });
  if (!response.ok) throw new Error('Could not read this video.');
  const input = new Input({ source: new BlobSource(await response.blob()), formats: ALL_FORMATS });
  const target = new BufferTarget();
  try {
    signal?.throwIfAborted();
    const conversion = await Conversion.init({
      input, output: new Output({ format: new Mp4OutputFormat(), target }),
      tracks: 'primary', trim: { start: 0, end },
    });
    if (!conversion.isValid || conversion.discardedTracks.length) throw new Error('This browser could not trim this video with its audio.');
    signal?.throwIfAborted();
    const cancel = () => { void conversion.cancel().catch(() => {}); };
    signal?.addEventListener('abort', cancel, { once: true });
    try { await conversion.execute(); } finally { signal?.removeEventListener('abort', cancel); }
    signal?.throwIfAborted();
    if (!target.buffer) throw new Error('Could not trim this video.');
    const blob = new Blob([target.buffer], { type: 'video/mp4' });
    const output = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
    try {
      if (!(await output.getPrimaryVideoTrack())) throw new Error('Trimmed Story has no video track.');
      const durationSec = await output.computeDuration();
      if (Math.abs(durationSec - end) > 0.1) throw new Error('Could not trim this video to the Story length.');
    } finally { output.dispose(); }
    const resultUri = URL.createObjectURL(blob);
    return { uri: resultUri, durationSec: end, mimeType: 'video/mp4', release: () => URL.revokeObjectURL(resultUri) };
  } finally { input.dispose(); }
}
