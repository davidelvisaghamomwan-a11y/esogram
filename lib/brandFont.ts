import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import * as Font from 'expo-font';

/** Family name of the bundled geometric sans used for the wordmark. */
export const BRAND_FONT = 'PoppinsSemiBold';

const FONT_ASSET = require('@/assets/fonts/Poppins_600SemiBold.ttf');

let webLoad: Promise<void> | null = null;

/**
 * The browser refuses to fetch a font file through the dev proxy, so on web the
 * same bundle asset is read with fetch() and handed to the browser as a data
 * URL. Native builds load the file directly with expo-font.
 */
function loadOnWeb(): Promise<void> {
  if (webLoad) return webLoad;
  webLoad = (async () => {
    // The same file is copied to public/fonts for the web build.
    const buffer = await (await fetch('/fonts/Poppins_600SemiBold.ttf')).arrayBuffer();
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let index = 0; index < bytes.length; index += 1) {
      binary += String.fromCharCode(bytes[index]);
    }
    const fonts = (document as unknown as { fonts: { add: (face: FontFace) => void } }).fonts;
    const face = new (globalThis as unknown as { FontFace: new (family: string, source: string) => FontFace }).FontFace(
      BRAND_FONT,
      `url(data:font/ttf;base64,${btoa(binary)})`
    );
    await face.load();
    fonts.add(face);
  })();
  return webLoad;
}

/** True once the brand font can be used; screens keep a bold system fallback. */
export function useBrandFont(): boolean {
  const [ready, setReady] = useState(() => Platform.OS !== 'web' && Font.isLoaded(BRAND_FONT));

  useEffect(() => {
    let alive = true;
    const load = Platform.OS === 'web' ? loadOnWeb() : Font.loadAsync({ [BRAND_FONT]: FONT_ASSET });
    load
      .then(() => {
        if (alive) setReady(true);
      })
      .catch(() => {
        // Keep the fallback weight rather than blocking the screen.
      });
    return () => {
      alive = false;
    };
  }, []);

  return ready;
}
