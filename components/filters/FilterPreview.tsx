/**
 * Live preview of one filter on the full media.
 *
 * The media is drawn twice while a new filter fades in over 200 ms, so the
 * change is a crossfade, not a jump. While the finger drags the intensity
 * slider the numbers change in place and the preview follows at once.
 */
import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { FilteredLayer } from './FilteredLayer';
import { filterStyle, type FilterParams } from '@/lib/filters';

export type PreviewMedia = { uri: string; type: 'image' | 'video'; poster?: string };

const RATIO = { story: 9 / 16, post: 4 / 5, square: 1, reel: 9 / 16 } as const;

export function FilterPreview({
  media,
  params,
  aspect = 'post',
  height,
  width,
  radius = 0,
  background = '#000000',
}: {
  media: PreviewMedia | null;
  params: FilterParams;
  aspect?: keyof typeof RATIO;
  height?: number;
  width?: number;
  radius?: number;
  background?: string;
}) {
  const key = JSON.stringify(params);
  const [layers, setLayers] = useState<{ id: number; params: FilterParams }[]>([{ id: 0, params }]);
  const fade = useRef(new Animated.Value(1)).current;
  const counter = useRef(1);

  useEffect(() => {
    setLayers((current) => {
      const last = current[current.length - 1];
      if (last && JSON.stringify(last.params) === key) return current;
      counter.current += 1;
      return [...current.slice(-1), { id: counter.current, params }];
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    if (layers.length < 2) return;
    fade.setValue(0);
    const animation = Animated.timing(fade, {
      toValue: 1,
      duration: 200,
      useNativeDriver: true,
    });
    animation.start(({ finished }) => {
      if (finished) setLayers((current) => current.slice(-1));
    });
    return () => animation.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layers.length]);

  const ratio = RATIO[aspect];
  const box = width
    ? { width, height: height ?? width / ratio }
    : { width: '100%' as const, aspectRatio: ratio };

  return (
    <View style={[styles.box, box, { borderRadius: radius, backgroundColor: background }]}>
      {media ? (
        media.type === 'video' ? (
          <FilteredLayer params={params} style={StyleSheet.absoluteFill}>
            <PreviewVideo media={media} params={params} />
          </FilteredLayer>
        ) : (
          layers.map((layer, index) => {
            const isLast = index === layers.length - 1;
            return (
              <Animated.View
                key={layer.id}
                style={[StyleSheet.absoluteFill, { opacity: isLast ? fade : 1 }]}>
                <FilteredLayer params={layer.params} style={StyleSheet.absoluteFill}>
                  <Image source={{ uri: media.uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
                </FilteredLayer>
              </Animated.View>
            );
          })
        )
      ) : (
        <View style={[styles.empty, filterStyle(params)]} />
      )}
    </View>
  );
}

/** Muted loop; the filter view above it handles the colours. */
function PreviewVideo({ media, params }: { media: PreviewMedia; params: FilterParams }) {
  const player = useVideoPlayer(media.uri, (instance) => {
    instance.loop = true;
    instance.muted = true;
    instance.play();
  });
  return (
    <>
      <Image
        source={{ uri: media.poster ?? media.uri }}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
      />
      <VideoView
        player={player}
        style={[StyleSheet.absoluteFill, filterStyle(params)]}
        nativeControls={false}
        contentFit="cover"
        pointerEvents="none"
      />
    </>
  );
}

const styles = StyleSheet.create({
  box: { overflow: 'hidden' },
  empty: { flex: 1, backgroundColor: '#1A1A1A' },
});
