import { Skia, type SkRuntimeEffect } from "@shopify/react-native-skia";

/**
 * GLSL SkSL bilateral / surface blur shader for skin smoothing.
 *
 * Designed to be rendered inside a clipped region matching the face oval polygon
 * with cutouts (PathOp.Difference) for eyes, eyebrows, and lips so facial details
 * remain sharp while skin tone texture is softened.
 */
export const SKIN_SMOOTHING_SKSL = /* glsl */ `
uniform shader image;
uniform float2 resolution;
uniform float intensity;

// Fast 9-tap bilateral-weighted surface blur around the current pixel.
// Edge differences are attenuated exponentially so pores/noise smooth out
// while contours, nostrils, and shadows stay crisp.
half4 main(float2 fragCoord) {
  half4 center = image.eval(fragCoord);

  if (intensity <= 0.001) {
    return center;
  }

  float radius = mix(1.0, 4.5, clamp(intensity, 0.0, 1.0));
  float sigmaColor = mix(0.08, 0.22, clamp(intensity, 0.0, 1.0));
  float invTwoSigmaSq = 1.0 / (2.0 * sigmaColor * sigmaColor);

  half3 sum = center.rgb;
  float weightSum = 1.0;

  // 8 surrounding taps in two rings for smooth isotropic softening
  float2 offsets[8];
  offsets[0] = float2( 1.0,  0.0) * radius;
  offsets[1] = float2(-1.0,  0.0) * radius;
  offsets[2] = float2( 0.0,  1.0) * radius;
  offsets[3] = float2( 0.0, -1.0) * radius;
  offsets[4] = float2( 0.7,  0.7) * radius * 1.4;
  offsets[5] = float2(-0.7,  0.7) * radius * 1.4;
  offsets[6] = float2( 0.7, -0.7) * radius * 1.4;
  offsets[7] = float2(-0.7, -0.7) * radius * 1.4;

  for (int i = 0; i < 8; i++) {
    half3 sampleColor = image.eval(fragCoord + offsets[i]).rgb;
    half3 diff = sampleColor - center.rgb;
    float colorDistSq = dot(float3(diff), float3(diff));
    float spatialWeight = (i < 4) ? 0.85 : 0.65;
    float rangeWeight = exp(-colorDistSq * invTwoSigmaSq);
    float w = spatialWeight * rangeWeight;

    sum += sampleColor * w;
    weightSum += w;
  }

  half3 smoothed = sum / weightSum;
  // Blend original and smoothed based on intensity, keeping a subtle natural glow
  half3 result = mix(center.rgb, smoothed, clamp(intensity * 0.9, 0.0, 0.9));
  return half4(result, center.a);
}
`;

let cachedEffect: SkRuntimeEffect | null | undefined;

/**
 * Lazily compiles and caches the Skia RuntimeEffect for skin smoothing.
 * Returns null if Skia failed to compile the shader on the current runtime.
 */
export function getSkinSmoothingEffect(): SkRuntimeEffect | null {
  if (cachedEffect !== undefined) {
    return cachedEffect;
  }
  try {
    cachedEffect = Skia.RuntimeEffect.Make(SKIN_SMOOTHING_SKSL);
  } catch {
    cachedEffect = null;
  }
  return cachedEffect;
}
