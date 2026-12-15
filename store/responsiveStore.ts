/**
 * Device information and display preferences.
 *
 * `setDeviceInfo` is filled by `hooks/useResponsive.ts` on every layout change,
 * so any component can read the device type without calling the hook.
 *
 * Breakpoints (one design, not five):
 *   small phone        width < 380   (iPhone SE 375, Android 360)
 *   normal phone       380 - 430     (iPhone 14 390, 15 393)
 *   large phone        431 - 599     (16 Pro Max 430, S24 Ultra 412)
 *   tablet             600 - 900     (iPad Mini 744, iPad Air 820)
 *   large tablet       > 900         (iPad Pro 1024, Fold open ~906)
 *
 * `textSize` and `showFullWidthFeed` are display settings. They are saved on
 * the device, because the choice belongs to the person, not the phone.
 */
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { loadAccountState, saveAccountState } from '@/lib/accountPersistence';
import { create } from 'zustand';

export type DeviceType = 'smallPhone' | 'phone' | 'largePhone' | 'tablet' | 'largeTablet';
export type TextSize = 'small' | 'normal' | 'large';

type Persisted = {
  textSize: TextSize;
  showFullWidthFeed: boolean;
  reduceMotion: boolean;
  highContrast: boolean;
};

type ResponsiveState = {
  width: number;
  height: number;
  deviceType: DeviceType;
  isTablet: boolean;
  isFoldable: boolean;
  isSmallPhone: boolean;
  isLandscape: boolean;

  textSize: TextSize;
  showFullWidthFeed: boolean;
  reduceMotion: boolean;
  highContrast: boolean;

  setDeviceInfo: (info: { width: number; height: number; modelName?: string | null }) => void;
  hydrate: () => Promise<void>;
  setTextSize: (size: TextSize) => void;
  setShowFullWidthFeed: (value: boolean) => void;
  setReduceMotion: (value: boolean) => void;
  setHighContrast: (value: boolean) => void;
  reset: () => void;
};

function save(state: ResponsiveState) {
  const data: Persisted = {
    textSize: state.textSize,
    showFullWidthFeed: state.showFullWidthFeed,
    reduceMotion: state.reduceMotion,
    highContrast: state.highContrast,
  };
  void saveAccountState('responsivePreferences', data);
}

/** One place for the breakpoint names, used by the store and the hook. */
export function deviceTypeOf(width: number): DeviceType {
  if (width < 380) return 'smallPhone';
  if (width <= 430) return 'phone';
  if (width < 600) return 'largePhone';
  if (width <= 900) return 'tablet';
  return 'largeTablet';
}

/**
 * A fold is detected by the model name or by a wide, short window (an open
 * Fold). The model check also catches a closed Fold, which reports 344 wide.
 */
export function foldableOf(width: number, height: number, modelName?: string | null): boolean {
  if (modelName && /fold/i.test(modelName)) return true;
  return width > 700 && width > height;
}

export const useResponsiveStore = create<ResponsiveState>((set, get) => ({
  width: 390,
  height: 844,
  deviceType: 'phone',
  isTablet: false,
  isFoldable: false,
  isSmallPhone: false,
  isLandscape: false,

  textSize: 'normal',
  showFullWidthFeed: false,
  reduceMotion: false,
  highContrast: false,

  setDeviceInfo: ({ width, height, modelName }) => {
    const deviceType = deviceTypeOf(width);
    const next = {
      width,
      height,
      deviceType,
      isTablet: width >= 600,
      isFoldable: foldableOf(width, height, modelName),
      isSmallPhone: width < 380,
      isLandscape: width > height,
    };
    const current = get();
    // Only write when a value changed, so a render does not loop.
    if (
      current.width === next.width &&
      current.height === next.height &&
      current.deviceType === next.deviceType &&
      current.isFoldable === next.isFoldable
    ) {
      return;
    }
    set(next);
  },

  hydrate: async () => {
    const result = await loadAccountState<Partial<Persisted>>('responsivePreferences', {});
    if (result.uid && auth?.currentUser?.uid !== result.uid) return;
    const saved = result.value ?? {};
    set({
      textSize: saved.textSize ?? 'normal',
      showFullWidthFeed: saved.showFullWidthFeed ?? false,
      reduceMotion: saved.reduceMotion ?? false,
      highContrast: saved.highContrast ?? false,
    });
  },

  setTextSize: (textSize) => {
    set({ textSize });
    save(get());
  },

  setShowFullWidthFeed: (showFullWidthFeed) => {
    set({ showFullWidthFeed });
    save(get());
  },

  setReduceMotion: (reduceMotion) => {
    set({ reduceMotion });
    save(get());
  },

  setHighContrast: (highContrast) => {
    set({ highContrast });
    save(get());
  },

  reset: () => {
    set({
      textSize: 'normal',
      showFullWidthFeed: false,
      reduceMotion: false,
      highContrast: false,
    });
    // D1 preferences remain saved for the next login.
  },
}));


if (auth) {
  onAuthStateChanged(auth, () => {
    useResponsiveStore.setState({ textSize: 'normal', showFullWidthFeed: false, reduceMotion: false, highContrast: false });
    void useResponsiveStore.getState().hydrate();
  });
}
