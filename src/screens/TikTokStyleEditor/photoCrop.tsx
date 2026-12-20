import { Image } from 'expo-image';
import { FlipType, manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { useMemo, useRef, useState } from 'react';
import { Modal, PanResponder, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import type { EditorClip } from '@/src/types/create';
import type { VideoTransform } from '@/lib/media/editorTimeline';
import { EditorIcon } from './editorChrome';

const RATIOS = { '3:4': 3 / 4, '9:16': 9 / 16, '1:1': 1, '4:5': 4 / 5 };
export type PhotoRatio = 'original' | keyof typeof RATIOS;
type CropOption = PhotoRatio | 'freeform';
const OPTIONS: { id: CropOption; label: string }[] = [
  { id: 'original', label: 'Original' },
  { id: 'freeform', label: 'Freeform' },
  { id: '3:4', label: '3:4' },
  { id: '9:16', label: '9:16' },
  { id: '1:1', label: '1:1' },
  { id: '4:5', label: '4:5' },
];

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
const INITIAL_BOUNDS = { left: 0.08, top: 0.08, right: 0.92, bottom: 0.92 };
type Bounds = typeof INITIAL_BOUNDS;
type Handle = { x?: 'left' | 'right'; y?: 'top' | 'bottom'; id: string };
const HANDLES: Handle[] = [
  { x: 'left', y: 'top', id: 'Top left' }, { y: 'top', id: 'Top' }, { x: 'right', y: 'top', id: 'Top right' },
  { x: 'left', id: 'Left' }, { x: 'right', id: 'Right' },
  { x: 'left', y: 'bottom', id: 'Bottom left' }, { y: 'bottom', id: 'Bottom' }, { x: 'right', y: 'bottom', id: 'Bottom right' },
];
const RESET_TRANSFORM = { scale: 1, x: 0, y: 0 };

function CropHandle({ handle, bounds, width, height, onDrag }: {
  handle: Handle; bounds: Bounds; width: number; height: number;
  onDrag: React.Dispatch<React.SetStateAction<Bounds>>;
}) {
  const latest = useRef(bounds);
  const origin = useRef(bounds);
  latest.current = bounds;
  const drag = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderGrant: () => { origin.current = latest.current; },
    onPanResponderMove: (_event, { dx, dy }) => {
      const old = origin.current;
      const next = { ...old };
      if (handle.x === 'left') next.left = clamp(old.left + dx / width, 0, old.right - 0.12);
      if (handle.x === 'right') next.right = clamp(old.right + dx / width, old.left + 0.12, 1);
      if (handle.y === 'top') next.top = clamp(old.top + dy / height, 0, old.bottom - 0.12);
      if (handle.y === 'bottom') next.bottom = clamp(old.bottom + dy / height, old.top + 0.12, 1);
      onDrag(next);
    },
  }), [handle, height, onDrag, width]);
  const left = (handle.x ? bounds[handle.x] : (bounds.left + bounds.right) / 2) * width;
  const top = (handle.y ? bounds[handle.y] : (bounds.top + bounds.bottom) / 2) * height;
  return (
    <View {...drag.panHandlers} accessibilityLabel={`${handle.id} crop handle`} style={[styles.handle, { left, top }]}>
      <View style={styles.handleMark} />
    </View>
  );
}

function clampTransform(frame: VideoTransform): VideoTransform {
  const scale = clamp(frame.scale, 1, 5);
  const limit = (scale - 1) / 2;
  return { scale, x: clamp(frame.x, -limit, limit), y: clamp(frame.y, -limit, limit) };
}

/** Stage edits locally so closing the crop panel cannot change the published media. */
export function EditorPhotoCrop({ clip, value, transform, onSave, onClose }: {
  clip: EditorClip;
  value: PhotoRatio;
  transform: VideoTransform;
  onSave: (clip: EditorClip, ratio: PhotoRatio, transform: VideoTransform) => void;
  onClose: () => void;
}) {
  const [ratio, setRatio] = useState<CropOption>(value);
  const [bounds, setBounds] = useState(INITIAL_BOUNDS);
  const [crop, setCrop] = useState(transform);
  const [source, setSource] = useState(clip);
  const [writing, setWriting] = useState(false);
  const [error, setError] = useState('');
  const { top, bottom } = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const freeform = ratio === 'freeform';
  const aspect = ratio === 'original' || freeform ? (source.width && source.height ? source.width / source.height : 1) : RATIOS[ratio];
  const frameWidth = Math.min(width - 32, Math.max(120, height - top - bottom - 210) * aspect);
  const frameHeight = frameWidth / aspect;

  const move = Gesture.Pan().runOnJS(true).maxPointers(1).onChange((event) => {
    setCrop((old) => clampTransform({ ...old, x: old.x + event.changeX / frameWidth, y: old.y + event.changeY / frameHeight }));
  });
  const zoom = Gesture.Pinch().runOnJS(true).onChange((event) => {
    setCrop((old) => clampTransform({ ...old, scale: old.scale * event.scaleChange }));
  });

  const orient = async (rotate: boolean) => {
    if (writing) return;
    setWriting(true);
    setError('');
    try {
      const next = await manipulateAsync(source.uri, rotate ? [{ rotate: 90 }] : [{ flip: FlipType.Horizontal }],
        { format: SaveFormat.PNG });
      setSource({ ...source, uri: next.uri, width: next.width, height: next.height });
    } catch {
      setError(rotate ? 'Could not rotate this photo.' : 'Could not mirror this photo.');
    } finally {
      setWriting(false);
    }
  };

  async function save() {
    if (ratio !== 'freeform') {
      onSave(source, ratio, crop);
      return;
    }
    if (!source.width || !source.height) {
      setError('Photo size is unavailable. Choose a fixed ratio instead.');
      return;
    }
    // The freeform stage has the source image's aspect ratio. Undo its preview
    // pan and zoom to turn each normalized edge into a source pixel.
    const toSource = (edge: number, offset: number, size: number) =>
      clamp(Math.round((0.5 + (edge - 0.5 - offset) / crop.scale) * size), 0, size);
    const originX = Math.min(source.width - 1, toSource(bounds.left, crop.x, source.width));
    const originY = Math.min(source.height - 1, toSource(bounds.top, crop.y, source.height));
    const width = Math.max(1, toSource(bounds.right, crop.x, source.width) - originX);
    const height = Math.max(1, toSource(bounds.bottom, crop.y, source.height) - originY);
    setWriting(true);
    setError('');
    try {
      const result = await manipulateAsync(source.uri, [{ crop: { originX, originY, width, height } }], { format: SaveFormat.PNG });
      onSave({ ...source, uri: result.uri, width: result.width, height: result.height }, 'original', RESET_TRANSFORM);
    } catch {
      setError('Could not crop this photo.');
      setWriting(false);
    }
  }

  return (
    <Modal visible statusBarTranslucent animationType="slide" onRequestClose={onClose}>
      <View style={[styles.screen, { paddingTop: top + 8, paddingBottom: bottom + 10 }]}>
        <View style={styles.header}>
          <EditorIcon label="Reset crop" icon="scan-outline" disabled={writing} onPress={() => {
            setSource(clip);
            setCrop(RESET_TRANSFORM);
            setRatio('original');
            setBounds(INITIAL_BOUNDS);
            setError('');
          }} />
          <View style={styles.actions}>
            <EditorIcon label="Mirror photo" icon="swap-horizontal-outline" onPress={() => void orient(false)} disabled={writing} />
            <EditorIcon label="Rotate photo 90 degrees" icon="refresh-outline" onPress={() => void orient(true)} disabled={writing} />
          </View>
        </View>
        <View style={styles.stage}>
          <View style={{ width: frameWidth, height: frameHeight }}>
          <GestureDetector gesture={Gesture.Simultaneous(move, zoom)}>
            <View style={[styles.frame, { width: frameWidth, height: frameHeight }]}>
              <Image source={{ uri: source.uri }} contentFit="cover" style={[
                StyleSheet.absoluteFill,
                { transform: [{ translateX: crop.x * frameWidth }, { translateY: crop.y * frameHeight }, { scale: crop.scale }] },
              ]} />
              {freeform ? (
                <View pointerEvents="none" style={[styles.bounds, {
                  left: bounds.left * frameWidth,
                  top: bounds.top * frameHeight,
                  width: (bounds.right - bounds.left) * frameWidth,
                  height: (bounds.bottom - bounds.top) * frameHeight,
                }]} />
              ) : (
                <>
                  <View pointerEvents="none" style={[styles.vertical, { left: '33.33%' }]} />
                  <View pointerEvents="none" style={[styles.vertical, { left: '66.66%' }]} />
                  <View pointerEvents="none" style={[styles.horizontal, { top: '33.33%' }]} />
                  <View pointerEvents="none" style={[styles.horizontal, { top: '66.66%' }]} />
                </>
              )}
            </View>
          </GestureDetector>
          {freeform && HANDLES.map((handle) => <CropHandle key={handle.id} handle={handle} bounds={bounds}
            width={frameWidth} height={frameHeight} onDrag={setBounds} />)}
          </View>
        </View>
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.options} contentContainerStyle={styles.optionList}>
          {OPTIONS.map(({ id, label }) => (
            <Pressable key={id} accessibilityRole="button" accessibilityState={{ selected: id === ratio }} onPress={() => setRatio(id)}
              style={[styles.option, id === ratio && styles.selected]}>
              <Text style={styles.text}>{label}</Text>
            </Pressable>
          ))}
        </ScrollView>
        <View style={styles.header}>
          <Pressable accessibilityRole="button" onPress={onClose} disabled={writing} style={styles.option}><Text style={styles.text}>Cancel</Text></Pressable>
          <Pressable accessibilityRole="button" disabled={writing} style={styles.option} onPress={() => void save()}>
            <Text style={styles.text}>{writing ? 'Working…' : 'Save'}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000000', paddingHorizontal: 14, gap: 10 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  actions: { flexDirection: 'row', gap: 8 },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  frame: { borderWidth: 2, borderColor: '#FFFFFF', overflow: 'hidden', backgroundColor: '#000000' },
  bounds: { position: 'absolute', borderWidth: 2, borderColor: '#FFFFFF' },
  handle: { position: 'absolute', height: 40, width: 40, marginLeft: -20, marginTop: -20, alignItems: 'center', justifyContent: 'center' },
  handleMark: { width: 12, height: 12, borderRadius: 2, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#000000' },
  vertical: { position: 'absolute', top: 0, bottom: 0, width: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.65)' },
  horizontal: { position: 'absolute', left: 0, right: 0, height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.65)' },
  options: { flexGrow: 0 },
  optionList: { flexGrow: 1, justifyContent: 'space-between', gap: 4 },
  option: { paddingHorizontal: 10, minHeight: 44, justifyContent: 'center', borderRadius: 10 },
  selected: { backgroundColor: '#333333' },
  text: { color: '#FFFFFF', fontWeight: '700' },
  error: { textAlign: 'center', color: '#FF91A8', fontWeight: '600' },
});
