/**
 * Hidden full-frame canvases that turn each Reel text/sticker into a
 * transparent PNG. The native exporter draws each PNG only during its time
 * window, so overlays stay attached to the exported video without ffmpeg-kit.
 */
import {
  forwardRef,
  useImperativeHandle,
  useMemo,
  useRef,
  type ReactNode,
} from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { captureView } from '@/lib/media/captureView';
import StickerVisual from './StickerVisual';
import { reelTextStyle } from '@/lib/reelTextStyles';
import type { ReelStickerItem, ReelTextItem } from '@/src/navigation/reelDraft';

export type CapturedReelOverlay = {
  uri: string;
  start: number;
  end: number;
};

export type ReelOverlayCaptureHandle = {
  captureAll: () => Promise<CapturedReelOverlay[]>;
};

type FrameHandle = {
  capture: () => Promise<string>;
};

const OverlayFrame = forwardRef<
  FrameHandle,
  {
    width: number;
    height: number;
    viewportWidth: number;
    viewportHeight: number;
    children: ReactNode;
  }
>(function OverlayFrame({ width, height, viewportWidth, viewportHeight, children }, ref) {
  const viewRef = useRef<View>(null);

  useImperativeHandle(
    ref,
    () => ({
      capture: async () => {
        if (!viewRef.current) throw new Error('Could not render the text or sticker.');
        const pixelW = viewportWidth >= viewportHeight ? 540 : Math.max(2, Math.round(540 * viewportWidth / viewportHeight));
        const pixelH = viewportHeight >= viewportWidth ? 540 : Math.max(2, Math.round(540 * viewportHeight / viewportWidth));
        return captureView(viewRef, {
          format: 'png',
          quality: 1,
          result: 'tmpfile',
          width: pixelW,
          height: pixelH,
        });
      },
    }),
    [viewportHeight, viewportWidth],
  );

  return (
    <View
      ref={viewRef}
      collapsable={false}
      style={{ width, height, backgroundColor: 'transparent' }}>
      {children}
    </View>
  );
});

type Props = {
  texts: ReelTextItem[];
  stickers: ReelStickerItem[];
  width: number;
  height: number;
};

const ReelOverlayCapture = forwardRef<ReelOverlayCaptureHandle, Props>(
  function ReelOverlayCapture({ texts, stickers, width, height }, ref) {
    const frameRefs = useRef<(FrameHandle | null)[]>([]);

    const items = useMemo(() => {
      const textItems = texts.map((item, index) => ({
        key: `text-${item.id}-${index}`,
        start: Math.max(0, item.start ?? 0),
        end: item.end && item.end > Math.max(0, item.start ?? 0) ? item.end : 1e9,
        node: (
          <View
            style={[
              styles.node,
              {
                left: `${item.x * 100}%` as `${number}%`,
                top: `${item.y * 100}%` as `${number}%`,
                transform: [
                  { translateX: '-50%' },
                  { translateY: '-50%' },
                  { rotate: `${item.rotation ?? 0}deg` },
                ],
              },
            ]}>
            <Text
              style={[
                styles.text,
                reelTextStyle(item.font ?? 'classic', item.color, item.size),
                item.style === 'box' ? styles.textBox : null,
              ]}>
              {item.text}
            </Text>
          </View>
        ),
      }));

      const stickerItems = stickers.map((item, index) => {
        const scale = Math.min(2, Math.max(0.5, item.size || 1));
        return {
          key: `sticker-${item.id}-${index}`,
          start: Math.max(0, item.start ?? 0),
          end: item.end && item.end > Math.max(0, item.start ?? 0) ? item.end : 1e9,
          node: (
            <View
              style={[
                styles.node,
                {
                  left: `${item.x * 100}%` as `${number}%`,
                  top: `${item.y * 100}%` as `${number}%`,
                  transform: [
                    { translateX: '-50%' },
                    { translateY: '-50%' },
                    { rotate: `${item.rotation ?? 0}deg` },
                    { scale },
                  ],
                },
              ]}>
              <StickerVisual item={item} />
            </View>
          ),
        };
      });

      return [...textItems, ...stickerItems];
    }, [stickers, texts]);

    useImperativeHandle(
      ref,
      () => ({
        captureAll: async () => {
          const captured: CapturedReelOverlay[] = [];
          for (let index = 0; index < items.length; index += 1) {
            const frame = frameRefs.current[index];
            if (!frame) continue;
            const uri = await frame.capture();
            const entry = items[index];
            captured.push({ uri, start: entry.start, end: entry.end });
          }
          return captured;
        },
      }),
      [items],
    );

    if (width <= 0 || height <= 0 || items.length === 0) return null;

    return (
      <View
        pointerEvents="none"
        style={[styles.hidden, { width, height }]}
        collapsable={false}>
        {items.map((item, index) => (
          <View
            key={item.key}
            pointerEvents="none"
            style={[styles.hiddenFrame, { width, height, top: index * 0 }]}
            collapsable={false}>
            <OverlayFrame
              ref={(handle) => {
                frameRefs.current[index] = handle;
              }}
              width={width}
              height={height}
              viewportWidth={width}
              viewportHeight={height}>
              {item.node}
            </OverlayFrame>
          </View>
        ))}
      </View>
    );
  },
);

export default ReelOverlayCapture;

const styles = StyleSheet.create({
  hidden: {
    position: 'absolute',
    left: -5000,
    top: 0,
    opacity: 1,
  },
  hiddenFrame: {
    position: 'absolute',
    left: 0,
    top: 0,
    overflow: 'hidden',
    backgroundColor: 'transparent',
  },
  node: {
    position: 'absolute',
    paddingHorizontal: 6,
    paddingVertical: 2,
    alignItems: 'center',
    maxWidth: '88%',
  },
  text: {
    textAlign: 'center',
  },
  textBox: {
    backgroundColor: 'rgba(0,0,0,0.62)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    overflow: 'hidden',
  },
});
