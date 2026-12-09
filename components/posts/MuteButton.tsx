import { Pressable, StyleSheet, View } from 'react-native';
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
      hitSlop={10}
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
  wrap: {
    position: 'absolute',
    right: 10,
    bottom: 10,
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
