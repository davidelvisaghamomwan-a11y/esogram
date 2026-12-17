/**
 * One hook for every breakpoint and safe-area number.
 *
 * It reads the live window (`useWindowDimensions`) and the model name
 * (`expo-device`), writes them to `responsiveStore`, and returns the numbers a
 * screen needs. Rotation, a folded or opened Fold, and a split-screen resize all
 * call it again, because the window dimensions are the source of truth.
 *
 * Use it in a screen root; pass the values down. Do not call it in a loop.
 */
import * as Device from 'expo-device';
import { useEffect, useMemo } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLayoutDimensions } from '@/lib/layoutViewport';
import { foldableOf, useResponsiveStore, type TextSize } from '@/store/responsiveStore';
import { getColumns, getMaxWidth, RFValue } from '@/utils/responsive';

export type Responsive = {
  width: number;
  height: number;
  /** < 380: iPhone SE, Android 360. */
  isSmall: boolean;
  /** 380 - 430: iPhone 14/15, Pixel. */
  isNormal: boolean;
  /** 431 - 599: 16 Pro Max, S24 Ultra. */
  isLarge: boolean;
  /** >= 600: iPad Mini and up. */
  isTablet: boolean;
  /** > 900: iPad Pro, Fold open. */
  isLargeTablet: boolean;
  /** Device model has "Fold", or a wide short window. */
  isFoldable: boolean;
  isLandscape: boolean;
  /** 3 phone, 4 tablet, 5 large tablet or open fold. */
  columns: number;
  /** Story ring: 88 / 96 / 100 / 104 / 112. */
  storySize: number;
  /** Base body size after the Text Size setting. */
  fontSize: number;
  /** Feed width: 600 max, unless Full-Width Feed is on. */
  maxWidth: number;
  /** 1000 on a wide window, so Direct can show two panes. */
  dmMaxWidth: number;
  /** Header height: 50 / 55 / 60. */
  headerHeight: number;
  /** Camera shutter: 60 / 70 / 80. */
  shutterSize: number;
  textSize: TextSize;
  textScale: number;
  showFullWidthFeed: boolean;
  reduceMotion: boolean;
  highContrast: boolean;
  insets: { top: number; right: number; bottom: number; left: number };
};

const TEXT_SCALE: Record<TextSize, number> = { small: 0.93, normal: 1, large: 1.07 };

export function useResponsive(): Responsive {
  const { width, height } = useLayoutDimensions();
  const insets = useSafeAreaInsets();

  const setDeviceInfo = useResponsiveStore((state) => state.setDeviceInfo);
  const textSize = useResponsiveStore((state) => state.textSize);
  const showFullWidthFeed = useResponsiveStore((state) => state.showFullWidthFeed);
  const reduceMotion = useResponsiveStore((state) => state.reduceMotion);
  const highContrast = useResponsiveStore((state) => state.highContrast);

  useEffect(() => {
    // The model name catches a closed Fold, where the width looks like a phone.
    setDeviceInfo({ width, height, modelName: Device.modelName });
  }, [height, setDeviceInfo, width]);

  return useMemo(() => {
    const isSmall = width < 380;
    const isNormal = width >= 380 && width <= 430;
    const isLarge = width > 430 && width < 600;
    const isTablet = width >= 600;
    const isLargeTablet = width > 900;
    const isFoldable = foldableOf(width, height, Device.modelName);
    const isLandscape = width > height;
    const maxWidth = showFullWidthFeed ? width : getMaxWidth(width, 'content');
    const textScale = TEXT_SCALE[textSize];

    return {
      width,
      height,
      isSmall,
      isNormal,
      isLarge,
      isTablet,
      isLargeTablet,
      isFoldable,
      isLandscape,
      columns: getColumns(width),
      storySize: isLargeTablet ? 112 : isTablet ? 104 : isSmall ? 88 : isNormal ? 96 : 100,
      fontSize: RFValue(14, 390, textScale),
      maxWidth,
      dmMaxWidth: width > 900 ? 1000 : width,
      headerHeight: isTablet ? 60 : isLarge ? 60 : isNormal ? 55 : 50,
      shutterSize: isSmall ? 60 : isTablet ? 80 : isNormal ? 70 : 80,
      textSize,
      textScale,
      showFullWidthFeed,
      reduceMotion,
      highContrast,
      insets,
    };
  }, [
    height,
    highContrast,
    insets,
    reduceMotion,
    showFullWidthFeed,
    textSize,
    width,
  ]);
}
