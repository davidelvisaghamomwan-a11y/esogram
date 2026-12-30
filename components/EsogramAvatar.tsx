/**
 * EsogramAvatar — the one avatar for every screen.
 *
 * The rule the app follows everywhere: try the picture first. A broken link, a
 * slow link and a missing link all end up as the same readable circle, never as
 * an empty grey hole.
 *
 *   picture  ->  expo-image, cached in memory and on disk, so a scroll back is
 *                instant and the photo does not flicker
 *   error    ->  the first letter of the username, white and bold on red
 *   no photo ->  the same letter circle
 *   icon     ->  an Ionicon instead of the letter, for the bottom tab bar
 *
 * A story ring is drawn outside the circle by `ringColor`.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { toImageSource, type MediaSource } from '@/lib/feed';
import { useTheme } from '@/lib/theme';

export type EsogramAvatarProps = {
  /** Photo URL, R2 key or bundled asset. Empty, null or broken shows the letter. */
  imageUrl?: MediaSource | null;
  /** Circle diameter in pixels. */
  size?: number;
  /** Used for the letter and the accessibility label. */
  username?: string;
  /** Extra styles for the outer box (margins, border). */
  style?: StyleProp<ViewStyle>;
  /** Colour of the ring drawn around the circle, if any. */
  ringColor?: string;
  /** Ring thickness. */
  ringWidth?: number;
  /** Drawn instead of the letter when there is no photo. */
  fallbackIcon?: keyof typeof Ionicons.glyphMap;
  accessibilityLabel?: string;
};

export function EsogramAvatar({
  imageUrl,
  size = 32,
  username,
  style,
  ringColor,
  ringWidth = 2,
  fallbackIcon,
  accessibilityLabel,
}: EsogramAvatarProps) {
  const theme = useTheme();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const image = toImageSource(imageUrl);
  const hasImage = Boolean(image);
  const retrying = failed && retry < 2;
  const showPhoto = hasImage && (!failed || retrying);

  // A new URL is a new chance: a retry must not stay stuck on the old failure.
  useEffect(() => {
    setFailed(false);
    setRetry(0);
  }, [imageUrl]);

  // A slow first load can fail while the phone is still busy after sign-in.
  // Try twice more before showing the letter, so a short network error does
  // not leave the inbox with a letter avatar until the app restarts.
  useEffect(() => {
    if (!failed || !hasImage || retry >= 2) return;
    const timer = setTimeout(() => {
      setFailed(false);
      setRetry((value) => value + 1);
    }, 700 * (retry + 1));
    return () => clearTimeout(timer);
  }, [failed, hasImage, imageUrl, retry]);

  const circle = {
    width: size,
    height: size,
    borderRadius: size / 2,
  };

  const initial = (username ?? '').trim().replace(/^@/, '').slice(0, 1).toUpperCase();

  return (
    <View
      style={[
        styles.ring,
        ringColor
          ? { width: size + ringWidth * 2 + 4, height: size + ringWidth * 2 + 4, borderRadius: (size + ringWidth * 2 + 4) / 2, borderWidth: ringWidth, borderColor: ringColor }
          : null,
        style,
      ]}
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel ?? (username ? `${username} profile photo` : 'Profile photo')}>
      <View style={[circle, { backgroundColor: showPhoto ? theme.skeleton : theme.danger }, styles.clip]}>
        {showPhoto ? (
          <Image
            key={`${typeof imageUrl === 'string' ? imageUrl : username ?? 'avatar'}-${retry}`}
            source={image}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            // Memory first, then disk: a photo already seen paints at once.
            cachePolicy="memory-disk"
            recyclingKey={typeof imageUrl === 'string' ? imageUrl : username}
            transition={120}
            onError={() => setFailed(true)}
            accessibilityIgnoresInvertColors
          />
        ) : fallbackIcon ? (
          <Ionicons name={fallbackIcon} size={Math.round(size * 0.58)} color="#FFFFFF" />
        ) : (
          <Text
            style={[styles.initial, { fontSize: Math.round(size * 0.42) }]}
            numberOfLines={1}
            allowFontScaling={false}>
            {initial || '?'}
          </Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  ring: { alignItems: 'center', justifyContent: 'center' },
  clip: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  initial: { color: '#FFFFFF', fontWeight: '800', textAlign: 'center' },
});
