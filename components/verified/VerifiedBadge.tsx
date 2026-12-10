/**
 * The blue tick.
 *
 * It is small on purpose (13 px by default), so it reads as trust next to a
 * name and never as decoration. One component keeps the size and the blue the
 * same in the profile header, the verified cards and the settings rows.
 */
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';

/** Instagram's verified blue, the same in light and dark. */
export const VERIFIED_BLUE = '#0095F6';

export function VerifiedBadge({
  size = 13,
  label = 'Verified',
}: {
  size?: number;
  label?: string;
}) {
  return (
    <View
      style={styles.wrap}
      accessibilityRole="image"
      accessibilityLabel={label}>
      <Ionicons name="checkmark-circle" size={size} color={VERIFIED_BLUE} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center' },
});
