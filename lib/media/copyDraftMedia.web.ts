import type { StoryKind } from '@/lib/storyData';

export async function copyDraftMedia(uri: string, _kind: StoryKind): Promise<string> {
  if (!uri.startsWith('blob:')) return uri;
  const response = await fetch(uri);
  if (!response.ok) throw new Error('Photo is unavailable');
  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Could not read photo'));
    reader.onerror = () => reject(new Error('Could not read photo'));
    reader.readAsDataURL(blob);
  });
}
