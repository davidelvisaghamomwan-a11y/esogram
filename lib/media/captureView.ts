import { captureRef } from 'react-native-view-shot';

/** Options shared by the native and web view capture helpers. */
export type CaptureViewOptions = {
  format?: 'png' | 'jpg' | 'jpeg';
  quality?: number;
  width?: number;
  height?: number;
  result?: 'tmpfile' | 'base64' | 'data-uri';
};

/** Captures a rendered View as an image file URI on the phone. */
export function captureView(view: unknown, options: CaptureViewOptions = {}): Promise<string> {
  return captureRef(view as never, {
    format: options.format === 'jpeg' ? 'jpg' : options.format ?? 'png',
    quality: options.quality ?? 1,
    result: options.result ?? 'tmpfile',
    ...(options.width ? { width: options.width } : {}),
    ...(options.height ? { height: options.height } : {}),
  });
}
