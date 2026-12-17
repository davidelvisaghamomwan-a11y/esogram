import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import * as Font from 'expo-font';

/**
 * Family name that @expo/vector-icons asks for (`Ionicons` is created with the
 * `ionicons` family in `@expo/vector-icons/build/Ionicons.js`).
 */
export const ICON_FONT = 'ionicons';

const FONT_ASSET = require('@/assets/fonts/Ionicons.ttf');

let webLoad: Promise<void> | null = null;

/**
 * The dev asset handler returns 500 for the font URL inside the icon package, so
 * on web the same file is served from `public/fonts` and registered directly as
 * a `FontFace` under the family the icon component uses. Native builds hand the
 * bundle asset to expo-font instead.
 */
function loadOnWeb(): Promise<void> {
  if (webLoad) return webLoad;
  webLoad = (async () => {
    try {
      // expo-font has to know the family: every Ionicons instance checks
      // `Font.isLoaded('ionicons')` when it mounts and draws an empty Text
      // until the load resolves. The packaged asset URL returns 500 on web,
      // so register the copy in public/fonts instead.
      await Font.loadAsync({ [ICON_FONT]: { uri: '/fonts/Ionicons.ttf' } });
      return;
    } catch {
      // Fall through to the FontFace registration below.
    }
    const buffer = await (await fetch('/fonts/Ionicons.ttf')).arrayBuffer();
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let index = 0; index < bytes.length; index += 0x8000) {
      binary += String.fromCharCode(...Array.from(bytes.subarray(index, index + 0x8000)));
    }
    const Face = (globalThis as unknown as {
      FontFace: new (family: string, source: string) => FontFace;
    }).FontFace;
    const face = new Face(ICON_FONT, `url(data:font/ttf;base64,${btoa(binary)})`);
    await face.load();
    (document as unknown as { fonts: { add: (value: FontFace) => void } }).fonts.add(face);
  })();
  return webLoad;
}

// Begin loading before the navigator mounts. The browser no longer waits on a
// splash, and icon components can share this in-flight font request.
if (Platform.OS === 'web' && typeof document !== 'undefined') {
  void loadOnWeb().catch(() => {});
}

/** True once the icon font can draw glyphs; `Ionicons` waits for the same font. */
export function useIconFont(): boolean {
  const [ready, setReady] = useState(() => Platform.OS !== 'web' && Font.isLoaded(ICON_FONT));

  useEffect(() => {
    let alive = true;
    const load = Platform.OS === 'web' ? loadOnWeb() : Font.loadAsync({ [ICON_FONT]: FONT_ASSET });
    load
      .then(() => {
        if (alive) setReady(true);
      })
      .catch(() => {
        // Icons stay invisible rather than blocking the whole screen.
      });
    return () => {
      alive = false;
    };
  }, []);

  return ready;
}
