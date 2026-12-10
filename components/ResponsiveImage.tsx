/**
 * A media block that keeps its ratio and never grows past the column.
 *
 * Phone: the image is the window width (no fixed 390, no fixed 375).
 * Tablet: the image stops at 600 and centres, so a photo is not a stretched
 * wall on an iPad.
 *
 * Pass `aspectRatio` from the file (1 for a square post, 9/16 for a reel).
 */
import {
  Image,
  StyleSheet,
  useWindowDimensions,
  type ImageSourcePropType,
  type ImageStyle,
  type StyleProp,
} from 'react-native';

export function ResponsiveImage({
  source,
  aspectRatio = 1,
  maxWidth = 600,
  radius = 0,
  style,
}: {
  source: ImageSourcePropType;
  aspectRatio?: number;
  /** 600 for a feed, the DM column for a chat photo. */
  maxWidth?: number;
  radius?: number;
  style?: StyleProp<ImageStyle>;
}) {
  const { width } = useWindowDimensions();
  // The live window width, capped for a tablet. Never a fixed phone width.
  const imageWidth = Math.min(width, maxWidth);

  return (
    <Image
      source={source}
      resizeMode="cover"
      style={[
        styles.image,
        { width: imageWidth, aspectRatio, borderRadius: radius, maxWidth: '100%' },
        style,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  image: { alignSelf: 'center', backgroundColor: '#EFEFEF' },
});
