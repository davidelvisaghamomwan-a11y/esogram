import { StyleSheet, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { Icon } from '@/components/Icon';

type Props = {
  muted: boolean;
  onPress: () => void;
  label: string;
};

/** Small round mute toggle that sits on the corner of a video. */
export function MuteButton({ muted, onPress, label }: Props) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={styles.wrap}>
      <View style={styles.circle}>
        <Icon name={muted ? 'volume-off' : 'volume-on'} size={16} color="#FFFFFF" />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // A 48 x 48 target around the small circle, so the corner stays easy to hit.
  // It sits above the 18 px progress touch strip and off the right edge.
  wrap: {
    position: 'absolute',
    right: 6,
    bottom: 18,
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
