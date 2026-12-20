/**
 * One feed photo, with the load, fail and accessibility states Instagram has.
 *
 * - expo-image keeps the file in the memory/disk cache, so a scroll back is
 *   instant.
 * - A 320 px thumbnail (from the Smart Media Engine) draws first, so the box is
 *   filled at once while the full picture downloads.
 * - A grey shimmer sits behind the photo until the first frame is ready, then
 *   the photo fades in (`transition`).
 * - A failed file shows a grey placeholder and Retry. Retry remounts the image,
 *   which asks the cache again.
 * - COVER fit, so a 1:1 or 4:5 box is never letterboxed.
 */
import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { Ionicons } from '@expo/vector-icons';
import { toImageSource, type MediaSource } from '@/lib/feed';

/** expo-image takes a string or `{ uri }`; our media can be either. */
function sourceOf(media: MediaSource) {
  // Keep the Firebase bearer header attached to protected Worker/R2 media.
  // Dropping it here made private-account photos fail with HTTP 404.
  return toImageSource(media);
}

export function FeedPhoto({
  source,
  placeholder,
  altText,
  style,
  accessibilityLabel,
  onLoad,
}: {
  source: MediaSource;
  /** Small copy drawn while `source` loads. */
  placeholder?: MediaSource;
  altText?: string;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  onLoad?: () => void;
}) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  const pulse = useRef(new Animated.Value(0.55)).current;

  // A slow shimmer while the file downloads.
  useEffect(() => {
    if (status !== 'loading') return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.55, duration: 700, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, status]);

  return (
    <View style={[styles.wrap, style]}>
      {status === 'loading' ? (
        <Animated.View style={[StyleSheet.absoluteFill, styles.skeleton, { opacity: pulse }]} />
      ) : null}

      <Image
        key={`photo-${attempt}`}
        source={sourceOf(source)}
        placeholder={placeholder ? sourceOf(placeholder) : undefined}
        placeholderContentFit="cover"
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        cachePolicy="memory-disk"
        transition={200}
        accessible
        accessibilityLabel={altText || accessibilityLabel || 'Photo'}
        onLoad={() => {
          setStatus('ready');
          onLoad?.();
        }}
        onError={() => setStatus('error')}
      />

      {status === 'error' ? (
        <View style={styles.error}>
          <Ionicons name="image-outline" size={34} color="#737373" />
          <Text style={styles.errorText}>This photo could not load.</Text>
          <Pressable
            onPress={() => {
              setStatus('loading');
              setAttempt((value) => value + 1);
            }}
            style={styles.retry}
            accessibilityRole="button"
            accessibilityLabel="Retry loading the photo">
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // Fill the box the card gives the photo. Without a height the wrap collapsed
  // to 0 and the file loaded but never showed.
  wrap: { flex: 1, alignSelf: 'stretch', overflow: 'hidden', backgroundColor: '#EFEFEF' },
  skeleton: { backgroundColor: '#DBDBDB' },
  error: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#EFEFEF',
  },
  errorText: { fontSize: 12, color: '#737373' },
  retry: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#DBDBDB',
  },
  retryText: { fontSize: 12, fontWeight: '700', color: '#000000' },
});
