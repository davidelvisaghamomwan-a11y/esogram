import { StyleSheet, View } from 'react-native';
import type { ReelEffectItem } from '@/lib/reelEffects';
import { EffectArtwork } from '@/components/effects/EffectArtwork';

/** The same artwork identifies an effect in the camera, editor and effect shelves. */
export function ReelEffectThumbnail({ effect, size, selected, borderColor, selectedColor }: {
  effect: ReelEffectItem;
  size: number;
  selected: boolean;
  borderColor: string;
  selectedColor: string;
}) {
  return (
    <View pointerEvents="none" style={[styles.tile, {
      width: size, height: size, borderColor: selected ? selectedColor : borderColor,
      borderWidth: selected ? 3 : 1,
    }]}>
      <EffectArtwork effect={effect} iconSize={Math.round(size * 0.48)} />
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { borderRadius: 15, overflow: 'hidden' },
});
