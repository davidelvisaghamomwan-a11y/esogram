import { useEffect, useState } from 'react';
import * as Font from 'expo-font';
import { DMSans_800ExtraBold } from '@expo-google-fonts/dm-sans/800ExtraBold';
import { fonts2026 } from '@/src/theme/fonts2026';

/** Family name of the DM Sans headline face used for the wordmark and stickers. */
export const BRAND_FONT = fonts2026.sansHeadline;

const FONT_ASSET = DMSans_800ExtraBold;

/** True once the headline face is loaded; screens keep a bold fallback. */
export function useBrandFont(): boolean {
  const [ready, setReady] = useState(() => Font.isLoaded(BRAND_FONT));

  useEffect(() => {
    let alive = true;
    Font.loadAsync({ [BRAND_FONT]: FONT_ASSET })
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
