import { Canvas, Fill, ImageShader, Shader, Skia, useImage } from '@shopify/react-native-skia';
import { deleteAsync } from 'expo-file-system/legacy';
import { getThumbnailAsync } from 'expo-video-thumbnails';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { CustomSlider } from '@/components/create/editor/CustomSlider';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { DEFAULT_VIDEO_ADJUSTMENTS, VIDEO_ADJUSTMENT_KEYS, videoAdjustmentMatrix, videoDetailAdjustments, type VideoAdjustments } from '@/lib/media/videoAdjustments';
import { EditorWhiteSheet } from './editorSheets';

type Props = {
  value: VideoAdjustments;
  sourceUri: string;
  positionMs: number;
  canExport: boolean;
  canExportDetail: boolean;
  onPreview: (value: VideoAdjustments | null) => void;
  onCommit: (value: VideoAdjustments) => void;
  close: () => void;
};

let frameEffect: ReturnType<typeof Skia.RuntimeEffect.Make> | undefined | null;

function getFrameEffect() {
  if (frameEffect === undefined) frameEffect = Skia.RuntimeEffect.Make(`
    uniform shader frame;
    uniform float2 size;
    uniform float4x4 color;
    uniform float sharpen;
    uniform float vignette;
    float3 sampleAt(float2 p) {
      return (color * frame.eval(clamp(p, float2(0.5), size - 0.5))).rgb;
    }
    half4 main(float2 p) {
      float3 rgb = sampleAt(p);
      if (sharpen > 0.0) {
        float2 dx = float2(1.0, 0.0);
        float2 dy = float2(0.0, 1.0);
        rgb = max(float3(0.0), rgb + sharpen * (4.0 * rgb - sampleAt(p-dx)
          - sampleAt(p+dx) - sampleAt(p-dy) - sampleAt(p+dy)));
      }
      float r = length((p / size - 0.5) * 1.41421356);
      return half4(rgb * (1.0 - vignette * smoothstep(0.28, 1.0, r)), 1.0);
    }
  `);
  return frameEffect;
}

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

function FramePreview({ sourceUri, positionMs, value }: Pick<Props, 'sourceUri' | 'positionMs' | 'value'>) {
  const { width } = useWindowDimensions();
  const [uri, setUri] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    let temp: string | null = null;
    setUri(null);
    setFailed(false);
    void getThumbnailAsync(sourceUri, { time: positionMs, quality: 0.5 }).then((frame) => {
      if (active) { temp = frame.uri; setUri(frame.uri); }
      else void deleteAsync(frame.uri, { idempotent: true }).catch(() => {});
    }).catch(() => { if (active) setFailed(true); });
    return () => {
      active = false;
      if (temp) void deleteAsync(temp, { idempotent: true }).catch(() => {});
    };
  }, [positionMs, sourceUri]);
  const image = useImage(uri);
  const maxWidth = Math.max(1, Math.min(220, width - 48));
  const aspect = image ? image.width() / image.height() : 1;
  const previewHeight = Math.min(110, maxWidth / aspect);
  const previewWidth = previewHeight * aspect;
  const effect = image ? getFrameEffect() : null;
  return image && effect ? <Canvas style={{ width: previewWidth, height: previewHeight, alignSelf: 'center' }}>
    <Fill>
      <Shader source={effect} uniforms={{
        size: [previewWidth, previewHeight],
        color: videoAdjustmentMatrix(value) ?? IDENTITY,
        ...videoDetailAdjustments(value),
      }}>
        <ImageShader image={image} rect={{ x: 0, y: 0, width: previewWidth, height: previewHeight }}
          fit="contain" tx="clamp" ty="clamp" />
      </Shader>
    </Fill>
  </Canvas> : <Text style={styles.note}>{failed || image ? 'Frame preview unavailable.' : 'Loading preview frame…'}</Text>;
}

const names = { brightness: 'Brightness', contrast: 'Contrast', saturation: 'Saturation', temperature: 'Temperature', fade: 'Fade', sharpen: 'Sharpen', vignette: 'Vignette' };

export function TimelineAdjustSheet({ value, sourceUri, positionMs, canExport, canExportDetail, onPreview, onCommit, close }: Props) {
  const [draft, setDraft] = useState(value);
  const [live, setLive] = useState<VideoAdjustments | null>(null);
  const [sampleTime] = useState(positionMs);
  const canAdjust = canExport || Platform.OS === 'web';
  const update = (next: VideoAdjustments) => {
    setLive(null);
    setDraft(next);
    if (Platform.OS === 'web') onPreview(next);
  };
  return <EditorWhiteSheet title="Adjust" close={close} fixedContent={canExport && Platform.OS === 'android'
    ? <FramePreview sourceUri={sourceUri} positionMs={sampleTime} value={live ?? draft} /> : null}>
    {canExport ? <Text style={styles.note}>Preview frame · Adjustments apply to all video clips.</Text> :
      <Text style={styles.note}>{canAdjust ? 'Preview only. Export adjustments in the latest Android app.' : 'Video adjustments require the latest Android app.'}</Text>}
    {canExport && !canExportDetail ? <Text style={styles.note}>Update Esogram to use Sharpen and Vignette.</Text> : null}
    {VIDEO_ADJUSTMENT_KEYS.map((key) => {
      const detail = key === 'sharpen' || key === 'vignette';
      const min = detail || key === 'fade' ? 0 : -100;
      const disabled = !canAdjust || (detail && !canExportDetail && Platform.OS !== 'web');
      return <View key={key} style={styles.control}>
      <Text style={styles.label}>{names[key]} {(live ?? draft)[key]}</Text>
      <CustomSlider label={names[key]} value={draft[key]} min={min} max={100} bipolar={!detail && key !== 'fade'} disabled={disabled}
        trackColor="#DDDDDD" fillColor="#FE2C55" thumbColor="#181818"
        onChange={(number) => {
          const next = { ...draft, [key]: number };
          setLive(next);
          if (Platform.OS === 'web') onPreview(next);
        }}
        onChangeEnd={(number) => update({ ...draft, [key]: number })} />
      <View style={styles.buttons}>
        {[-5, 5].map((step) => <Pressable key={step} accessibilityRole="button"
          accessibilityLabel={`${step < 0 ? 'Decrease' : 'Increase'} ${names[key].toLowerCase()}`}
          disabled={disabled || (step < 0 ? draft[key] <= min : draft[key] >= 100)}
          style={styles.button} onPress={() => update({ ...draft, [key]: Math.max(min, Math.min(100, draft[key] + step)) })}>
          <Text style={styles.label}>{step < 0 ? '−' : '+'}</Text>
        </Pressable>)}
      </View>
      </View>;
    })}
    <View style={styles.buttons}>
      <Pressable accessibilityRole="button" disabled={!canAdjust} style={styles.button} onPress={() => update(DEFAULT_VIDEO_ADJUSTMENTS)}><Text style={styles.label}>Reset</Text></Pressable>
      <Pressable accessibilityRole="button" disabled={!canAdjust} style={styles.button} onPress={() => onCommit(draft)}><Text style={styles.label}>{canExport ? 'Apply' : 'Apply to preview'}</Text></Pressable>
    </View>
  </EditorWhiteSheet>;
}

const styles = StyleSheet.create({
  note: { color: '#555555' },
  control: { gap: 2 },
  label: { color: '#171717', fontWeight: '600' },
  buttons: { flexDirection: 'row', gap: 10 },
  button: { alignItems: 'center', justifyContent: 'center', minWidth: 44, minHeight: 44, paddingHorizontal: 12, borderRadius: 10, backgroundColor: '#EFEFEF' },
});
