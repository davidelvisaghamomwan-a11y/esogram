import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Image, type ImageSource } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import type { ReelEffectItem, ReelEffectKind } from '@/lib/reelEffects';
import { cameraEffectSwatches, editorChromeColors } from '@/lib/theme';

const EFFECT_ARTWORK: Record<Exclude<ReelEffectKind, 'normal'>, ImageSource> = {
  sparkle: require('@/assets/camera-effects/sparkle.png'),
  glow: require('@/assets/camera-effects/glow.png'),
  vintage: require('@/assets/camera-effects/vintage.png'),
  blur: require('@/assets/camera-effects/blur.png'),
  neon: require('@/assets/camera-effects/neon.png'),
  dreamy: require('@/assets/camera-effects/dreamy.png'),
  film: require('@/assets/camera-effects/film.png'),
  sunset: require('@/assets/camera-effects/sunset.png'),
  confetti: require('@/assets/camera-effects/confetti.png'),
  prism: require('@/assets/camera-effects/prism.png'),
  aurora: require('@/assets/camera-effects/aurora.png'),
};

/** The same artwork identifies an effect in the camera and the editor. */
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
      {effect.kind === 'normal' ? (
        <>
          <LinearGradient colors={cameraEffectSwatches.normal} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill} />
          <Ionicons name="ban" size={Math.round(size * 0.48)}
            color={editorChromeColors.text} style={styles.tileIcon} />
        </>
      ) : <Image source={EFFECT_ARTWORK[effect.kind]} style={StyleSheet.absoluteFill} contentFit="cover" />}
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { borderRadius: 15, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  tileIcon: { textShadowColor: editorChromeColors.iconShadow, textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3 },
});
