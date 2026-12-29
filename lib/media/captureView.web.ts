import { toJpeg, toPng } from 'html-to-image';
import type { CaptureViewOptions } from './captureView';

/**
 * Captures a rendered web View with html-to-image.
 *
 * react-native-view-shot calls findNodeHandle before it reaches its web
 * implementation, and react-native-web throws for findNodeHandle. Using the
 * DOM node directly keeps photo posts, Stories and Reel overlays working in
 * the browser.
 */
export async function captureView(view: unknown, options: CaptureViewOptions = {}): Promise<string> {
  const unwrapped = view && typeof view === 'object' && 'current' in view
    ? (view as { current: unknown }).current
    : view;
  if (!unwrapped || typeof (unwrapped as HTMLElement).getBoundingClientRect !== 'function') {
    throw new Error('Could not find the view to capture.');
  }
  const node = unwrapped as HTMLElement;
  const format = options.format === 'jpg' || options.format === 'jpeg' ? 'jpeg' : 'png';
  const captureOptions = {
    quality: options.quality ?? 0.95,
    // Do not enable cacheBust: it appends a query string to blob: image URLs,
    // and browsers reject those fetches. Picker images use blob: URLs on web.
    pixelRatio: 1,
    // Avoid cross-origin stylesheet/font inlining failures when capturing photos.
    skipFonts: true,
    ...(options.width ? { width: options.width } : {}),
    ...(options.height ? { height: options.height } : {}),
  };
  let dataUrl: string;
  try {
    dataUrl = format === 'jpeg'
      ? await toJpeg(node, captureOptions)
      : await toPng(node, captureOptions);
  } catch (cause) {
    if (cause instanceof Error) throw cause;
    const target = cause && typeof cause === 'object' && 'target' in cause
      ? (cause as { target?: unknown }).target
      : null;
    const failingSrc = target && typeof target === 'object' && 'src' in target
      ? String((target as { src?: unknown }).src ?? '')
      : '';
    if (failingSrc) {
      throw new Error(`Could not capture this image (failed to load media: ${failingSrc.slice(0, 80)}). Try again.`);
    }
    throw new Error('Could not capture this image. Try again.');
  }
  if (!dataUrl) throw new Error('Could not capture this image. Try again.');
  if (options.result === 'base64') {
    return dataUrl.replace(/^data:image\/\w+;base64,/, '');
  }
  // The browser has no temporary file URI. A data URL works everywhere the
  // editor passes the capture: preview, upload and file preparation.
  return dataUrl;
}
