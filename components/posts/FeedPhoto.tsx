/**
 * One feed photo, with the load, fail and accessibility states Instagram has.
 *
 * - expo-image keeps the file in the memory/disk cache, so a scroll back is
 *   instant.
 * - A 320 px thumbnail (from the Smart Media Engine) draws first, so the box is
 *   filled at once while the full picture downloads.
 * - A grey shimmer sits behind the photo until the first frame is ready, then
 *   the photo fades in (`transition`).
 * - A failed file retries itself twice with a short delay, then falls back to
 *   the JPEG preview/thumbnail before showing the error card. Every retry and
 *   every fallback bypasses the failed image cache, so a bad WebP file still
 *   shows the photo on phones that cannot decode it.
 * - Retry starts again from the full picture.
 * - A new source clears the old error, so a refreshed feed can recover.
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

/** Automatic retries before moving to the next fallback or the error card. */
const MAX_AUTO_RETRIES = 2;

/** Stable key for a source, so object sources do not reset on each render. */
function sourceKeyOf(media: MediaSource | null | undefined): string {
  if (typeof media === 'string') return media;
  if (media && typeof media === 'object') return String(media.uri ?? '');
  return String(media ?? '');
}

export function FeedPhoto({
  source,
  placeholder,
  fallback,
  altText,
  style,
  accessibilityLabel,
  onLoad,
}: {
  source: MediaSource;
  /** Small copy drawn while `source` loads. */
  placeholder?: MediaSource;
  /** Larger JPEG copy to try when `source` fails (for example a WebP). */
  fallback?: MediaSource;
  altText?: string;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  onLoad?: () => void;
}) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  const [stage, setStage] = useState(0);
  const pulse = useRef(new Animated.Value(0.55)).current;
  const autoRetries = useRef(0);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sourceKey = sourceKeyOf(source);
  const fallbackKey = sourceKeyOf(fallback);
  const placeholderKey = sourceKeyOf(placeholder);

  // Try the full picture first, then its bigger JPEG preview, then the small
  // JPEG thumbnail. Equal URLs are dropped so a file is never tried twice.
  const candidates: MediaSource[] = [];
  for (const candidate of [source, fallback, placeholder]) {
    if (candidate === null || candidate === undefined || candidate === '') continue;
    const key = sourceKeyOf(candidate);
    if (candidates.some((item) => sourceKeyOf(item) === key)) continue;
    candidates.push(candidate);
  }
  const activeSource = candidates[Math.min(stage, candidates.length - 1)] ?? source;
  const activeKey = sourceKeyOf(activeSource);
  const placeholderSource =
    placeholder && sourceKeyOf(placeholder) !== activeKey ? placeholder : undefined;

  // A new URL starts clean: drop any old error and pending auto retry.
  useEffect(() => {
    if (retryTimer.current) {
      clearTimeout(retryTimer.current);
      retryTimer.current = null;
    }
    autoRetries.current = 0;
    setStatus('loading');
    setAttempt(0);
    setStage(0);
  }, [sourceKey, fallbackKey, placeholderKey]);

  useEffect(
    () => () => {
      if (retryTimer.current) clearTimeout(retryTimer.current);
    },
    []
  );

  const handleError = () => {
    // A slow or cancelled request should not stick the card in the error
    // state. Try again twice before falling back or asking for Retry.
    if (autoRetries.current < MAX_AUTO_RETRIES) {
      autoRetries.current += 1;
      if (retryTimer.current) clearTimeout(retryTimer.current);
      const delay = 600 * autoRetries.current;
      retryTimer.current = setTimeout(() => {
        retryTimer.current = null;
        setStatus('loading');
        setAttempt((value) => value + 1);
      }, delay);
      return;
    }
    if (stage < candidates.length - 1) {
      autoRetries.current = 0;
      setStatus('loading');
      setStage((value) => value + 1);
      setAttempt((value) => value + 1);
      return;
    }
    setStatus('error');
  };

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
        key={`photo-${stage}-${attempt}`}
        source={sourceOf(activeSource)}
        placeholder={placeholderSource ? sourceOf(placeholderSource) : undefined}
        placeholderContentFit="cover"
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        cachePolicy={attempt === 0 ? 'memory-disk' : 'none'}
        transition={200}
        accessible
        accessibilityLabel={altText || accessibilityLabel || 'Photo'}
        onLoad={() => {
          if (retryTimer.current) {
            clearTimeout(retryTimer.current);
            retryTimer.current = null;
          }
          autoRetries.current = 0;
          setStatus('ready');
          onLoad?.();
        }}
        onError={handleError}
      />

      {status === 'error' ? (
        <View style={styles.error}>
          <Ionicons name="image-outline" size={34} color="#737373" />
          <Text style={styles.errorText}>This photo could not load.</Text>
          <Pressable
            onPress={() => {
              autoRetries.current = 0;
              setStatus('loading');
              setStage(0);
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
