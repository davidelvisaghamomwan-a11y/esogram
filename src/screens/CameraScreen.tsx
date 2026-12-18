import { router } from 'expo-router';
import { effectById } from '@/lib/reels';
import { findPost, useFeedStore } from '@/store/feedStore';
import { Ionicons } from '@expo/vector-icons';
import { useIsFocused } from '@react-navigation/native';
import { ResizeMode, Video } from 'expo-av';
import { CameraView, useCameraPermissions, useMicrophonePermissions } from 'expo-camera';
import { Image } from 'expo-image';
import * as Picker from 'expo-image-picker';
import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { Alert, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FILTER_PRESETS } from '../data/editorPresets';
import type { RootStackScreenProps } from '../navigation/types';
import { colors, radius, TOUCH } from '../theme';
import type { MediaAsset } from '../types/create';

const speeds = [1, 1.5, 2, 3, 0.3, 0.5];
const looks = [
  { name: 'Effects', contrast: 0, saturation: 0 },
  { name: 'Vivid', contrast: 0.15, saturation: 0.4 },
  { name: 'Mono', contrast: 0.15, saturation: -1 },
  { name: 'Pastel', contrast: -0.18, saturation: -0.25 },
];
const timers = [0, 3, 10];
type Icon = ComponentProps<typeof Ionicons>['name'];

function Control({ icon, label, action, disabled }: {
  icon: Icon; label: string; action: () => void; disabled?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled}
    style={[styles.control, disabled && { opacity: 0.4 }]} onPress={action}>
    <Ionicons name={icon} size={25} color={colors.text} />
    <Text style={styles.label}>{label}</Text>
  </Pressable>;
}

export default function CameraScreen({ navigation, route }: RootStackScreenProps<'Camera'>) {
  const focused = useIsFocused();
  const [permission, askCamera] = useCameraPermissions();
  const [mic, askMic] = useMicrophonePermissions();
  const camera = useRef<CameraView>(null);
  const [front, flip] = useState(false);
  const [flash, setFlash] = useState(false);
  const [ready, setReady] = useState(false);
  const [duration, setDuration] = useState(60);
  const [speed, setSpeed] = useState(0);
  const [beauty, setBeauty] = useState(false);
  const [effect, setEffect] = useState(0);
  const { contrast, saturation } = looks[effect];
  const adjustments = { contrast: contrast - (beauty ? 0.08 : 0), saturation, brightness: beauty ? 0.08 : 0 };
  const cycleEffect = () => setEffect((effect + 1) % looks.length);
  const [timer, setTimer] = useState(0);
  const [look, setLook] = useState(() => Math.max(0, FILTER_PRESETS.findIndex(
    preset => preset.name === effectById(route.params?.effectId)?.createFilter)));
  const [parts, setParts] = useState<MediaAsset[]>([]);
  const [preview, setPreview] = useState<MediaAsset[]>([]);
  const [index, setIndex] = useState(0);
  const [countdown, setCountdown] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const session = useRef(0);
  const holding = useRef(false);
  const running = useRef(false);
  const current = preview[index];
  const filter = FILTER_PRESETS[look];
  const used = parts.reduce((sum, part) => sum + part.duration, 0);
  const photo = duration === 0;

  const postId = route.params?.postId;
  useEffect(() => {
    if (!postId) return;
    let cancelled = false;
    const load = async () => {
      if (useFeedStore.getState().status === 'idle') await useFeedStore.getState().load();
      const image = findPost(useFeedStore.getState().posts, postId)?.image;
      const uri = typeof image === 'string' ? image : (image as {uri?: string} | undefined)?.uri;
      if (!cancelled && uri) setPreview([{ id: postId, uri, width: 0, height: 0, type: 'photo', duration: 0 }]);
    };
    void load().catch(() => { if (!cancelled) Alert.alert('Could not open this post.'); });
    return () => { cancelled = true; };
  }, [postId]);

  const requested = useRef(false);
  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain && !requested.current) {
      requested.current = true;
      void askCamera();
    }
  }, [permission, askCamera]);

  useEffect(() => {
    if (!focused) {
      setReady(false);
      setRecording(false);
      setBusy(false);
      setCountdown(0);
      setElapsed(0);
    }
    const device = camera.current;
    return () => {
      session.current++;
      if (running.current) device?.stopRecording();
    };
  }, [focused]);

  const show = (items: MediaAsset[]) => {
    setReady(false);
    setIndex(0);
    setPreview(items);
  };

  const upload = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await Picker.launchImageLibraryAsync({
        mediaTypes: ['images', 'videos'], allowsMultipleSelection: true,
        orderedSelection: true, selectionLimit: 20 - parts.length, quality: 1,
      });
      if (result.canceled) return;
      const items = result.assets.map((item, i): MediaAsset => ({
        uri: item.uri, id: item.uri + i, width: item.width, height: item.height,
        type: item.type === 'video' ? 'video' : 'photo',
        duration: (item.duration ?? 0) / (process.env.EXPO_OS === 'web' ? 1 : 1000),
      }));
      if (items.some(item => item.type === 'video' && !(item.duration > 0))) {
        throw new Error('Could not read the video duration.');
      }
      show([...parts, ...items]);
    } catch (error) {
      Alert.alert('Upload', error instanceof Error ? error.message : 'Could not open gallery.');
    } finally { setBusy(false); }
  };

  const stop = () => {
    if (running.current) camera.current?.stopRecording();
    else if (busy) {
      session.current++;
      setBusy(false);
      setCountdown(0);
    }
  };

  const capture = async () => {
    if (busy) return stop();
    if (!ready || !camera.current) return;
    const remaining = Math.floor(duration - used);
    if (!photo && (remaining < 1 || parts.length >= 20)) return Alert.alert('Recording complete', 'Tap Done to preview.');
    const token = ++session.current;
    setBusy(true);
    let clock: ReturnType<typeof setInterval> | undefined;
    try {
      if (!photo && !mic?.granted && !(await askMic()).granted) {
        Alert.alert('Microphone access required', 'Allow microphone access to record sound.', [
          { text: 'Cancel' }, { text: 'Settings', onPress: () => void Linking.openSettings() },
        ]);
        return;
      }
      for (let i = timers[timer]; i > 0 && session.current === token; i--) {
        setCountdown(i);
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
      if (token !== session.current || !camera.current) return;
      setCountdown(0);
      if (photo) {
        const shot = await camera.current.takePictureAsync();
        if (shot && token === session.current) show([{ ...shot, type: 'photo', duration: 0, id: shot.uri }]);
        return;
      }
      const start = Date.now();
      running.current = true;
      setRecording(true);
      clock = setInterval(() => setElapsed((Date.now() - start) / 1000), 100);
      const video = await camera.current.recordAsync({ maxDuration: remaining });
      if (token !== session.current || !video) return;
      const length = Math.min(remaining, (Date.now() - start) / 1000);
      setParts(previous => [...previous, { id: video.uri, uri: video.uri, type: 'video',
        width: 0, height: 0, duration: length }]);
    } catch (error) {
      if (session.current === token) Alert.alert('Camera', error instanceof Error ? error.message : 'Try recording again.');
    } finally {
      clearInterval(clock);
      running.current = false;
      if (session.current === token) {
        setElapsed(0);
        setRecording(false);
        setBusy(false);
      }
    }
  };

  return <View style={styles.screen}>
    <View style={[StyleSheet.absoluteFill, (beauty || effect !== 0) && {
      filter: [{ brightness: 1 + adjustments.brightness }, { contrast: 1 + adjustments.contrast }, { saturate: 1 + saturation }],
    }]}>
    {current ? current.type === 'video' ?
      <Video key={current.uri} source={{ uri: current.uri }} style={StyleSheet.absoluteFill}
        resizeMode={ResizeMode.CONTAIN} shouldPlay={focused} isLooping useNativeControls /> :
      <Image source={{ uri: current.uri }} style={StyleSheet.absoluteFill} contentFit="contain" />
      : focused && permission?.granted ?
        <CameraView ref={camera} key={String(front) + photo} style={StyleSheet.absoluteFill}
          facing={front ? 'front' : 'back'} mode={photo ? 'picture' : 'video'}
          flash={flash ? 'on' : 'off'} enableTorch={!photo && flash && !front}
          onCameraReady={() => setReady(true)} onMountError={error => Alert.alert('Camera', error.message)} />
        : null}
    </View>
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: filter.tint, opacity: filter.opacity }]} />
    <SafeAreaView pointerEvents="box-none" style={styles.ui}>
      <View style={styles.row}>
        <Control icon="close" label="Back" action={() => current ? show([]) : navigation.goBack()} disabled={busy} />
        {!current && !busy && <Control icon="albums-outline" label="Drafts" action={() => router.push('/create/drafts' as never)} />}
        {!current && !photo && <Text style={styles.text}>{(used + elapsed).toFixed(1)}s / {duration}s</Text>}
      </View>
      {!current && !permission?.granted && <Control icon="camera" label="Allow camera access"
        action={() => permission?.canAskAgain ? void askCamera() : void Linking.openSettings()} />}
      {countdown > 0 && <Text style={[styles.text, { fontSize: 64 }]}>{countdown}</Text>}
      {current ? <View>
        <ScrollView horizontal style={{ flexGrow: 0 }}>
          {preview.map((item, i) => <Control key={item.id + i}
            icon={i === index ? 'checkmark-circle' : item.type === 'photo' ? 'image' : 'videocam'}
            label={String(i + 1)} action={() => setIndex(i)} />)}
        </ScrollView>
        <Pressable accessibilityRole="button" style={styles.next} onPress={() => navigation.navigate('Editor', {
          assets: beauty || effect ? preview.map(item => ({ ...item, adjustments })) : preview, audioId: route.params?.audioId, audioName: route.params?.audioName, speed: speeds[speed], filter: filter.name,
          type: preview.some(item => item.type === 'video') ? 'reel' : 'post',
        })}><Text style={styles.text}>Next</Text></Pressable>
      </View> : <>
        {!busy && <ScrollView style={styles.rail} showsVerticalScrollIndicator={false}>
          <Control icon="camera-reverse-outline" label="Flip" action={() => { setReady(false); setFlash(false); flip(!front); }} />
          <Control icon={flash ? 'flash' : 'flash-off'} label="Flash" disabled={front && !photo} action={() => setFlash(!flash)} />
          <Control icon="timer-outline" label={timer ? timers[timer] + 's' : 'Timer'} action={() => setTimer((timer + 1) % timers.length)} />
          {!photo && <Control icon="speedometer-outline" label={speeds[speed] + '×'} action={() => setSpeed((speed + 1) % speeds.length)} />}
          <Control icon="color-filter-outline" label={look ? filter.name : 'Filters'} action={() => setLook((look + 1) % FILTER_PRESETS.length)} />
          <Control icon="flower-outline" label={beauty ? 'Beauty on' : 'Beauty'} action={() => setBeauty(!beauty)} />
          <Control icon="sparkles-outline" label={looks[effect].name} action={cycleEffect} />
        </ScrollView>}
        <View>
          {parts.length > 0 && !busy && <View style={styles.row}>
            <Control icon="backspace-outline" label="Delete last" action={() => setParts(parts.slice(0, -1))} />
            <Control icon="checkmark-circle" label="Done" action={() => show(parts)} />
          </View>}
          {!busy && <View style={styles.row}>{[600, 60, 15, 0].map(option =>
            <Pressable accessibilityRole="button" key={option} accessibilityState={{ selected: option === duration }}
              disabled={!!parts.length} style={styles.control} onPress={() => {
                if (photo !== (option === 0)) setReady(false);
                setDuration(option);
                if (!option) setSpeed(0);
              }}>
              <Text style={option === duration ? styles.text : styles.label}>{option === 600 ? '10m' : option ? option + 's' : 'Photo'}</Text>
            </Pressable>)}</View>}
          <View style={styles.row}>
            <Control icon="sparkles-outline" label="Effects" disabled={busy} action={cycleEffect} />
            <Pressable accessibilityRole="button" accessibilityLabel={recording ? 'Pause' : photo ? 'Take photo' : 'Record'}
              disabled={!ready} onPress={() => void capture()}
              onLongPress={() => { if (!photo && !busy) { holding.current = true; void capture(); } }}
              onPressOut={() => { if (holding.current) { holding.current = false; stop(); } }}
              style={[styles.record, photo && { backgroundColor: colors.text }]}>
              {recording && <Ionicons name="pause" size={32} color={colors.text} />}
            </Pressable>
            <Control icon="images-outline" label="Upload" disabled={busy || parts.length >= 20} action={() => void upload()} />
          </View>
        </View>
      </>}
    </SafeAreaView>
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  ui: { flex: 1, justifyContent: 'space-between', padding: 12 },
  rail: { position: 'absolute', right: 8, top: '10%', bottom: '32%' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', gap: 8 },
  control: { minWidth: TOUCH, minHeight: TOUCH, alignItems: 'center', justifyContent: 'center', padding: 6 },
  label: { color: colors.text, fontSize: 12, textShadowColor: colors.background, textShadowRadius: 4 },
  text: { color: colors.text, fontWeight: 'bold', fontSize: 16, textAlign: 'center', textShadowColor: colors.background, textShadowRadius: 4 },
  record: { width: '22%', maxWidth: 90, aspectRatio: 1, borderRadius: radius.pill, backgroundColor: colors.danger,
    borderWidth: 4, borderColor: colors.text, alignItems: 'center', justifyContent: 'center' },
  next: { backgroundColor: colors.danger, padding: 16, borderRadius: radius.lg },
});
