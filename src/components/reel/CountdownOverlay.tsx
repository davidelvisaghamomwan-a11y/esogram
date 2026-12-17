/**
 * CountdownOverlay — big WHITE bold countdown number shown on the video box.
 * Used by ReelTimer (preview of 3 or 10) and by ReelUpload while it counts
 * down 3... 2... 1... before automatic hands-free recording.
 */
import { StyleSheet, Text, View } from 'react-native';
import { fonts2026 } from '../../theme/fonts2026';

type Props = {
  seconds: number | null | undefined;
};

export default function CountdownOverlay({ seconds }: Props) {
  if (seconds === null || seconds === undefined || seconds <= 0) return null;
  return (
    <View style={styles.wrap} pointerEvents="none">
      <Text style={styles.number} accessibilityLiveRegion="polite" accessibilityLabel={`Countdown ${seconds}`}>
        {seconds}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  number: {
    color: '#FFFFFF',
    fontSize: 150,
    lineHeight: 170,
    fontFamily: fonts2026.sansBold,
    includeFontPadding: false,
  },
});
