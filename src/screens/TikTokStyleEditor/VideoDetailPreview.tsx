import { Canvas, Fill, RadialGradient, Shader, Skia, vec } from '@shopify/react-native-skia';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

/** Live sharpen needs a native video shader; the export applies it in VideoDetailEffect. */
export function VideoSharpenFilter(_props: { id: string; strength: number }) {
  return null;
}

/** Signed vignette overlay: positive darkens the edges, negative brightens them. */
export function VideoVignette({ strength }: { strength: number }) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  if (Math.abs(strength) < 0.002) return null;
  const alpha = Math.min(0.85, Math.abs(strength));
  const color = strength > 0 ? '0,0,0' : '255,255,255';
  return <View pointerEvents="none" style={StyleSheet.absoluteFill}
    onLayout={(event) => {
      const { width, height } = event.nativeEvent.layout;
      setSize((previous) => previous.width === width && previous.height === height ? previous : { width, height });
    }}>
    {size.width > 0 && size.height > 0 ? <Canvas pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Fill>
        <RadialGradient
          c={vec(size.width / 2, size.height / 2)}
          r={Math.hypot(size.width, size.height) / 2}
          colors={[`rgba(${color},0)`, `rgba(${color},0)`, `rgba(${color},${alpha})`]}
          positions={[0, 0.45, 1]}
        />
      </Fill>
    </Canvas> : null}
  </View>;
}

let grainEffect: ReturnType<typeof Skia.RuntimeEffect.Make> | undefined | null;

function getGrainEffect() {
  if (grainEffect === undefined) grainEffect = Skia.RuntimeEffect.Make(`
    uniform float2 size;
    uniform float amount;
    uniform float seed;
    half4 main(float2 p) {
      float n = fract(sin(dot(floor(p) + vec2(seed * 0.37, seed * 0.71), vec2(12.9898, 78.233))) * 43758.5453);
      float alpha = abs(n - 0.5) * 2.0 * amount;
      float v = n > 0.5 ? 1.0 : 0.0;
      return half4(vec3(v), alpha);
    }
  `);
  return grainEffect;
}

/** Film grain overlay drawn over the live preview. */
export function VideoGrain({ amount }: { amount: number }) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const effect = getGrainEffect();
  if (amount <= 0.001 || !effect) return null;
  return <View pointerEvents="none" style={StyleSheet.absoluteFill}
    onLayout={(event) => {
      const { width, height } = event.nativeEvent.layout;
      setSize((previous) => previous.width === width && previous.height === height ? previous : { width, height });
    }}>
    {size.width > 0 && size.height > 0 ? <Canvas pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Fill>
        <Shader source={effect} uniforms={{ size: [size.width, size.height], amount: Math.min(0.5, amount * 1.6), seed: 7 }} />
      </Fill>
    </Canvas> : null}
  </View>;
}
