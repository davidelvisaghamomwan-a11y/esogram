/**
 * Pinch to zoom — used in the post detail only.
 *
 * In the feed a double tap must win, and a pinch would fight the vertical
 * scroll. The detail page has no competing gesture, so a two-finger pinch
 * scales the photo from 1x to 3x and springs back below 1x.
 *
 * The gesture runs on the JS thread (`runOnJS`) so the component needs no
 * Reanimated worklets. The transform is a plain React state value.
 */
import { useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import type { MediaSource } from '@/lib/feed';
import { FeedPhoto } from './FeedPhoto';

export function ZoomablePhoto({ source, altText }: { source: MediaSource; altText?: string }) {
  const [scale, setScale] = useState(1);
  const base = useRef(1);

  const pinch = Gesture.Pinch()
    .runOnJS(true)
    .onStart(() => {
      base.current = scale;
    })
    .onUpdate((event) => {
      setScale(Math.min(3, Math.max(0.8, base.current * event.scale)));
    })
    .onEnd(() => {
      if (scale < 1.05) setScale(1);
    });

  const photo = (
    <View style={styles.frame}>
      <View style={[styles.scale, { transform: [{ scale }] }]}>
        <FeedPhoto source={source} altText={altText} />
      </View>
    </View>
  );

  // The web build has no native pinch; the photo stays at 1x there.
  if (Platform.OS === 'web') return <View style={styles.frame}>{photo}</View>;

  return <GestureDetector gesture={pinch}>{photo}</GestureDetector>;
}

const styles = StyleSheet.create({
  frame: { flex: 1, overflow: 'hidden' },
  scale: { flex: 1 },
});
