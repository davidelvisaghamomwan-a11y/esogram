import AudioMixer from '@esogram/audio-mixer';
import * as FileSystem from 'expo-file-system/legacy';
import { getMediaAuthHeaders } from '@/lib/media-auth';
import { persistEditorExport } from './persistEditorExport';

export type LocalVideoClip = {
  uri: string;
  width: number;
  height: number;
  duration: number;
};

/** Download a remote reel/post video into app cache so the native editor can read it. */
export async function downloadSourceVideo(url: string): Promise<string> {
  if (/^(file|content):\/\//i.test(url)) return url;
  if (!/^https?:\/\//i.test(url)) throw new Error('This video has no downloadable source.');
  const target = `${FileSystem.cacheDirectory}esogram-duet-source-${Date.now()}.mp4`;
  const headers = getMediaAuthHeaders() ?? {};
  const result = await FileSystem.downloadAsync(url, target, Object.keys(headers).length ? { headers } : undefined);
  if (result.status < 200 || result.status >= 300) throw new Error('Could not download the source video.');
  return result.uri;
}

/**
 * Compose a real side-by-side duet with the native timeline exporter.
 *
 * The recorded clip is the base sequence on the left, so its own audio stays
 * in the result. The source clip is a muted layer on the right.
 */
export async function composeDuet(
  recorded: LocalVideoClip,
  source: LocalVideoClip
): Promise<{ uri: string; durationMs: number }> {
  const durationMs = Math.max(500, Math.round(Math.min(recorded.duration, source.duration || recorded.duration) * 1000));
  const rendered = await AudioMixer.exportTimeline({
    segments: [{ sourceUri: recorded.uri, startMs: 0, endMs: durationMs }],
    overlays: [],
    // Each clip is half the frame width: default overlay width is 40% of the
    // output, so scale 1.25 gives 50%. The height follows the clip aspect.
    baseLayer: {
      width: recorded.width,
      height: recorded.height,
      x: 0.25,
      y: 0.5,
      scale: 1.25,
      rotation: 0,
    },
    videoLayers: [
      {
        uri: source.uri,
        sourceStartMs: 0,
        startMs: 0,
        endMs: durationMs,
        width: source.width,
        height: source.height,
        x: 0.75,
        y: 0.5,
        scale: 1.25,
        rotation: 0,
      },
    ],
    speed: 1,
    width: 1080,
    height: 1920,
    // The compositor already mixes two video inputs. FrameDropEffect adds a
    // texture pool on the base sequence and fails with "Textures are all in use".
    maxFrameRate: 0,
    cameraVolume: 1,
  });
  const uri = await persistEditorExport(rendered.uri, `esogram-duet-${Date.now()}.mp4`);
  return { uri, durationMs: rendered.durationMs || durationMs };
}
