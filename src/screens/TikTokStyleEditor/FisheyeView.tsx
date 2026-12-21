/**
 * Real fisheye distortion for the Fisheye filter.
 *
 * A Skia runtime shader (SkSL) samples the source image with a barrel
 * remap: the centre is magnified, the edges are compressed into a circle,
 * the rim carries a rainbow fringe, and everything outside the circle is
 * black. It is a geometric distortion, not a colour overlay.
 */
import { Canvas, Fill, ImageShader, Shader, Skia, useImage } from '@shopify/react-native-skia';
import { useEffect } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

const FISHEYE_SKSL = `
uniform shader image;
uniform float2 size;
uniform float strength;

half4 main(float2 xy) {
  float2 center = size * 0.5;
  float minSide = min(size.x, size.y);
  float radius = minSide * 0.5;
  float2 p = (xy - center) / radius;
  float r = length(p);
  if (r > 1.0) {
    return half4(0.0, 0.0, 0.0, 1.0);
  }
  float k = clamp(strength, 0.0, 1.0) * 0.55;
  float rs = r * (1.0 - k + k * r * r);
  float2 dir = r > 0.0001 ? p / r : float2(0.0, 0.0);
  float2 src = center + dir * rs * radius;
  half4 c = image.eval(src);
  float rim = smoothstep(0.78, 1.0, r);
  float hue = atan(p.y, p.x) / 6.2831853 + 0.5;
  half3 rainbow = half3(
    0.5 + 0.5 * cos(6.2831853 * (hue + 0.0)),
    0.5 + 0.5 * cos(6.2831853 * (hue + 0.33)),
    0.5 + 0.5 * cos(6.2831853 * (hue + 0.67))
  );
  c.rgb = mix(c.rgb, c.rgb * 0.6 + rainbow * 0.55, rim * 0.75);
  c.rgb *= mix(1.0, 0.65, smoothstep(0.85, 1.0, r));
  c.rgb = mix(c.rgb, half3(1.0), 0.08);
  return half4(c.rgb, 1.0);
}
`;

let cachedEffect: ReturnType<typeof Skia.RuntimeEffect.Make> | null | undefined;

function fisheyeEffect() {
  if (cachedEffect === undefined) cachedEffect = Skia.RuntimeEffect.Make(FISHEYE_SKSL);
  return cachedEffect;
}

export function FisheyeView({
  uri,
  width,
  height,
  style,
  onLoaded,
}: {
  uri: string;
  width: number;
  height: number;
  style?: StyleProp<ViewStyle>;
  onLoaded?: () => void;
}) {
  const image = useImage(uri);
  const effect = fisheyeEffect();
  useEffect(() => {
    if (image) onLoaded?.();
  }, [image, onLoaded]);
  return (
    <View style={[{ width, height, backgroundColor: '#000000' }, style]}>
      {image && effect ? (
        <Canvas style={{ width, height }}>
          <Fill>
            <Shader source={effect} uniforms={{ size: [width, height], strength: 1 }}>
              <ImageShader
                image={image}
                rect={{ x: 0, y: 0, width, height }}
                fit="cover"
                tx="clamp"
                ty="clamp"
              />
            </Shader>
          </Fill>
        </Canvas>
      ) : null}
    </View>
  );
}
