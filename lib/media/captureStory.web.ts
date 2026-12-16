import { toJpeg } from 'html-to-image';
import type { View } from 'react-native';

export async function captureStory(view: View): Promise<string> {
  const canvas = view as unknown as HTMLElement;
  // html-to-image can otherwise replace an inaccessible background with an
  // empty image and report success. Check the actual visible image sources.
  const sources = new Set<string>();
  for (const element of [canvas, ...Array.from(canvas.querySelectorAll('*'))]) {
    if (element instanceof HTMLImageElement && element.src) sources.add(element.currentSrc || element.src);
    const background = getComputedStyle(element).backgroundImage;
    for (const match of background.matchAll(/url\(["']?(.*?)["']?\)/g)) sources.add(match[1]);
  }
  await Promise.all([...sources].filter((url) => !url.startsWith('data:')).map(async (url) => {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch { /* An image without CORS access cannot be captured. */ }
    throw new Error('An image in this story could not be loaded for sharing.');
  }));
  return toJpeg(canvas, { quality: 0.95, pixelRatio: 2 });
}
