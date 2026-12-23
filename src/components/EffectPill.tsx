/** Small dark pill that opens the effect page for the active effect. */
import { router } from 'expo-router';
import { StyleSheet, Text } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';

type Props = {
  effectId: string;
  name: string;
};

export function EffectPill({ effectId, name }: Props) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open effect ${name}`}
      onPress={() => router.push(`/effect/${effectId}` as never)}
      style={styles.pill}>
      <Text style={styles.text} numberOfLines={1} ellipsizeMode="tail">
        {`✦ Effect · ${name}`}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    minHeight: 32,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 16,
  },
});
