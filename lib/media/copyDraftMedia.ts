import * as FileSystem from 'expo-file-system/legacy';
import type { StoryKind } from '@/lib/storyData';

/** Gallery and camera URIs may be temporary. Keep a private copy for drafts. */
export async function copyDraftMedia(uri: string, kind: StoryKind): Promise<string> {
  if (/^https?:\/\//i.test(uri)) return uri;
  if (!FileSystem.documentDirectory) throw new Error('Private storage is unavailable');
  const directory = `${FileSystem.documentDirectory}story-drafts/`;
  if (uri.startsWith(directory)) return uri;
  await FileSystem.makeDirectoryAsync(directory, { intermediates: true });
  const originalExtension = uri.split('?')[0].match(/\.([a-z0-9]{1,8})$/i)?.[1]?.toLowerCase();
  const extension = originalExtension && ['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'heif', 'mp4', 'mov', 'webm'].includes(originalExtension)
    ? originalExtension : kind === 'video' || kind === 'boomerang' ? 'mp4' : 'jpg';
  const destination = `${directory}${Date.now()}-${Math.random().toString(36).slice(2)}.${extension}`;
  await FileSystem.copyAsync({ from: uri, to: destination });
  return destination;
}
