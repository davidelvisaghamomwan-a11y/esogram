import { Image, StyleSheet, Text, View } from 'react-native';
import { toImageSource, type MediaSource } from '@/lib/feed';

type Props = {
  /** Avatar URL or bundled asset. Empty shows the initial instead. */
  source?: MediaSource | null;
  /** Username, used for the initial when there is no photo. */
  name?: string;
  /** Square edge in pixels; the corner radius follows it. */
  size?: number;
  /** Extra styles (borders, margins). Width and height win over `size`. */
  style?: object;
};

/**
 * One avatar for the whole app: a real photo when the account has one, and a
 * neutral initial circle when it does not. No bundled photo of another person
 * is ever used in its place.
 */
export function Avatar({ source, name, size = 32, style }: Props) {
  const image = toImageSource(source);
  const frame = {
    width: size,
    height: size,
    borderRadius: size / 2,
    backgroundColor: '#2A2A2A',
  };

  if (image) {
    return <Image source={image} style={[frame, style]} />;
  }

  return (
    <View style={[frame, styles.initialWrap, style]}>
      <Text style={[styles.initial, { fontSize: Math.round(size * 0.42) }]}>
        {(name ?? '?').slice(0, 1).toUpperCase()}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  initialWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  initial: {
    color: '#A8A8A8',
    fontWeight: '700',
  },
});
