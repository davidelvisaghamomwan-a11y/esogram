/**
 * Lightweight camera effect preview overlay.
 *
 * Draws only plain React Native views: a tint layer, a brightness layer and a
 * soft vignette edge. It never blocks touches and never loads native AR code.
 */
import { StyleSheet, View } from 'react-native';
import type { EffectItem } from '@/src/lib/effects';
import {
  getPreviewFilterStyle,
  parseEffectParams,
  scaleEffectParams,
} from '@/src/lib/effectRenderer';

type Props = {
  effect: EffectItem | null;
  /** Optional 0..1 intensity. Defaults to 100%. */
  intensity?: number;
};

function hasValidParamsObject(paramsJson?: string | null): boolean {
  if (typeof paramsJson !== 'string' || !paramsJson.trim()) return false;
  try {
    const parsed: unknown = JSON.parse(paramsJson);
    return Boolean(parsed && typeof parsed === 'object' && !Array.isArray(parsed));
  } catch {
    return false;
  }
}

export function EffectPreviewOverlay({ effect, intensity = 1 }: Props) {
  if (!effect || !hasValidParamsObject(effect.params_json)) return null;

  const params = scaleEffectParams(parseEffectParams(effect.params_json), intensity);
  const style = getPreviewFilterStyle(params);
  const hasTint = Boolean(style.tintColor && style.tintOpacity > 0);
  const hasBrightness = Boolean(style.brightnessColor && style.brightnessOpacity > 0);
  const hasVignette = style.vignetteOpacity > 0;

  if (!hasTint && !hasBrightness && !hasVignette) return null;

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {hasTint ? (
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: style.tintColor ?? undefined, opacity: style.tintOpacity },
          ]}
        />
      ) : null}
      {hasBrightness ? (
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: style.brightnessColor ?? undefined, opacity: style.brightnessOpacity },
          ]}
        />
      ) : null}
      {hasVignette ? (
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            styles.vignette,
            { borderColor: `rgba(0,0,0,${style.vignetteOpacity})` },
          ]}
        />
      ) : null}
    </View>
  );
}

export default EffectPreviewOverlay;

const styles = StyleSheet.create({
  vignette: {
    borderWidth: 48,
    borderRadius: 32,
  },
});
