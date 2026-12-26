import { Ionicons } from '@expo/vector-icons';
import { getVoiceFilterPreviewView, type VideoVoiceFilter } from '@esogram/audio-mixer';
import { ResizeMode, Video } from 'expo-av';
import { createElement, useEffect, useRef, useState } from 'react';
import { Modal, Platform, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { CustomSlider } from '@/components/create/editor/CustomSlider';
import { TOUCH_TARGET } from '@/lib/layout';
import { editorChromeColors as chrome, editorEffectColors as colors } from '@/lib/theme';
import type { EditorClip } from '@/src/types/create';
import { connectVoiceEffect, type WebVoiceEffect } from './voiceEffectAudition';

const presets = [
  ['Megaphone', 'megaphone-outline', colors.neon, 'megaphone'],
  ['Equalizer', 'options-outline', colors.sparkle, null],
  ['Echo', 'pulse-outline', colors.prism, 'echo'],
  ['Mic', 'mic-outline', colors.dreamy, null],
  ['Vibrato', 'swap-vertical-outline', colors.prism, 'vibrato'],
  ['Synth', 'musical-notes-outline', colors.glow, null],
  ['Magnetic', 'magnet-outline', colors.sparkle, null],
  ['Church', 'business-outline', colors.dreamy, null],
  ['Phonograph', 'disc-outline', colors.glow, null],
  ['Robot', 'hardware-chip-outline', colors.blur, 'robot'],
  ['Chipmunk', 'paw-outline', colors.vintage, null],
  ['Baritone', 'mic-circle-outline', colors.sparkle, null],
  ['Electronic', 'stats-chart-outline', colors.aurora, null],
  ['Helium', 'balloon-outline', colors.film, null],
  ['Giant', 'happy-outline', colors.confetti, null],
  ['Low Battery', 'battery-dead-outline', colors.glow, null],
] as const satisfies readonly (readonly [string, keyof typeof Ionicons.glyphMap, string, WebVoiceEffect | null])[];

function canProcessAudio(uri: string): boolean {
  if (Platform.OS !== 'web' || typeof AudioContext === 'undefined' || typeof window === 'undefined') return false;
  try { return new URL(uri, window.location.href).origin === window.location.origin; }
  catch { return false; }
}

export function VoiceEffectsSheet({ clip, onClose, onRecord, onSave }: {
  clip: EditorClip; onClose: () => void; onRecord: (sourceSeconds: number) => void;
  onSave: (filter: VideoVoiceFilter | null) => boolean;
}) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const webVideo = useRef<HTMLVideoElement | null>(null);
  const nativeVideo = useRef<Video | null>(null);
  const graph = useRef<{ context: AudioContext; source: MediaElementAudioSourceNode; disconnect?: () => void } | null>(null);
  const [selected, setSelected] = useState<WebVoiceEffect>(clip.voiceFilter ?? 'original');
  const [error, setError] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [starting, setStarting] = useState(false);
  const pendingPlayback = useRef(false);
  const [position, setPosition] = useState(clip.start);
  const [nativeControl, setNativeControl] = useState({ seekMs: Math.round(clip.start * 1000), seekToken: 0, revision: 0, playing: false });
  const nativeControlRef = useRef(nativeControl);
  const scrubbing = useRef(false);
  const NativePreview = /^(file|content):\/\//.test(clip.uri) ? getVoiceFilterPreviewView() : null;
  const canProcess = canProcessAudio(clip.uri) || NativePreview !== null;
  const request = useRef(0);
  const previewPlaying = NativePreview ? nativeControl.playing : playing || starting;
  const canSave = selected === 'original' || canProcess;
  const save = () => {
    setSaveFailed(false);
    if (!onSave(selected === 'original' ? null : selected)) { setSaveFailed(true); return; }
    onClose();
  };
  const auditionPosition = (time: number) =>
    Number.isFinite(time) && time >= clip.start && time < clip.end ? time : clip.start;

  const updateNativeControl = (patch: Partial<typeof nativeControl>) => {
    const next = { ...nativeControlRef.current, ...patch, revision: nativeControlRef.current.revision + 1 };
    nativeControlRef.current = next;
    setNativeControl(next);
  };

  useEffect(() => () => {
    request.current++;
    pendingPlayback.current = false;
    const current = graph.current;
    graph.current = null;
    current?.disconnect?.();
    if (current) void current.context.close().catch(() => {});
  }, []);

  const audition = async (preset: WebVoiceEffect) => {
    const attempt = ++request.current;
    setSelected(preset);
    setError(false);
    setSaveFailed(false);
    try {
      if (NativePreview) {
        const target = auditionPosition(position);
        setPosition(target);
        updateNativeControl({ seekMs: Math.round(target * 1000), seekToken: nativeControlRef.current.seekToken + 1, playing: true });
        return;
      }
      pendingPlayback.current = true;
      setStarting(true);
      const player = webVideo.current;
      if (!player) {
        await nativeVideo.current?.setStatusAsync({ positionMillis: Math.round(auditionPosition(position) * 1000), shouldPlay: true });
        return;
      }
      if (canProcess && (preset !== 'original' || graph.current)) {
        if (!graph.current) {
          const context = new AudioContext();
          try { graph.current = { context, source: context.createMediaElementSource(player) }; }
          catch (cause) { void context.close().catch(() => {}); throw cause; }
        }
        const current = graph.current;
        current.disconnect?.();
        current.disconnect = connectVoiceEffect(current.context, current.source, preset);
        await current.context.resume();
      }
      if (request.current !== attempt) return;
      const target = auditionPosition(player.currentTime);
      if (target !== player.currentTime) player.currentTime = target;
      await player.play();
    } catch {
      if (request.current === attempt) setError(true);
    } finally {
      if (request.current === attempt) { pendingPlayback.current = false; setStarting(false); }
    }
  };

  const togglePlayback = async () => {
    const attempt = ++request.current;
    try {
      if (NativePreview) {
        const restart = !nativeControlRef.current.playing && position >= clip.end;
        updateNativeControl({ playing: !nativeControlRef.current.playing,
          ...(restart ? { seekMs: Math.round(clip.start * 1000), seekToken: nativeControlRef.current.seekToken + 1 } : {}) });
        return;
      }
      const player = webVideo.current;
      if (pendingPlayback.current) {
        pendingPlayback.current = false;
        setStarting(false);
        if (player) player.pause();
        else await nativeVideo.current?.pauseAsync();
        return;
      }
      if (player) {
        if (playing) player.pause();
        else {
          pendingPlayback.current = true;
          setStarting(true);
          if (graph.current) await graph.current.context.resume();
          if (request.current !== attempt) return;
          if (player.currentTime >= clip.end) player.currentTime = clip.start;
          await player.play();
        }
      } else if (nativeVideo.current) {
        if (playing) await nativeVideo.current.pauseAsync();
        else {
          pendingPlayback.current = true;
          setStarting(true);
          await nativeVideo.current.setStatusAsync({
            ...(position >= clip.end ? { positionMillis: Math.round(clip.start * 1000) } : {}), shouldPlay: true,
          });
        }
      }
    } catch { if (request.current === attempt) setError(true); }
    finally { if (request.current === attempt) { pendingPlayback.current = false; setStarting(false); } }
  };

  const seek = async (seconds: number) => {
    const attempt = ++request.current;
    if (pendingPlayback.current) { pendingPlayback.current = false; setStarting(false); }
    const target = Math.max(clip.start, Math.min(clip.end, seconds));
    setPosition(target);
    try {
      if (NativePreview) updateNativeControl({ seekMs: Math.round(target * 1000), seekToken: nativeControlRef.current.seekToken + 1 });
      else if (webVideo.current) webVideo.current.currentTime = target;
      else if (nativeVideo.current) await nativeVideo.current.setPositionAsync(Math.round(target * 1000));
    } catch { if (request.current === attempt) setError(true); }
  };

  return <Modal animationType="slide" onRequestClose={onClose}>
    <View accessibilityViewIsModal style={[styles.screen, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Cancel voice effects" onPress={onClose} style={styles.headerButton}>
          <Text style={styles.headerText}>Cancel</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Save voice effects" accessibilityState={{ disabled: !canSave }}
          disabled={!canSave} onPress={save} style={[styles.headerButton, !canSave && styles.unavailable]}>
          <Text style={styles.headerText}>Save</Text>
        </Pressable>
      </View>
      <View style={styles.preview}>
        {Platform.OS === 'web' ? createElement('video', {
          ref: webVideo, src: clip.uri, playsInline: true, preload: 'auto',
          style: { width: '100%', height: '100%', objectFit: 'contain' },
          onLoadedMetadata: () => { const player = webVideo.current; if (player) player.currentTime = clip.start; },
          onPlay: () => setPlaying(true), onPause: () => setPlaying(false), onError: () => setError(true),
          onTimeUpdate: () => {
            const player = webVideo.current;
            if (!player) return;
            if (!scrubbing.current) setPosition(Math.max(clip.start, Math.min(clip.end, player.currentTime)));
            if (player.currentTime >= clip.end) player.pause();
          },
        }) : NativePreview ? <NativePreview sourceUri={clip.uri} effect={selected}
          startMs={Math.round(clip.start * 1000)} endMs={Math.round(clip.end * 1000)}
          {...nativeControl} style={StyleSheet.absoluteFill} onStatus={({ nativeEvent }) => {
            if (nativeEvent.revision !== nativeControlRef.current.revision) return;
            if (!scrubbing.current) setPosition(Math.max(clip.start, Math.min(clip.end, nativeEvent.positionMs / 1000)));
            if (nativeEvent.error) setError(true);
            if ((nativeEvent.ended || nativeEvent.error || nativeEvent.suspended) && nativeControlRef.current.playing) {
              updateNativeControl({ playing: false });
            }
          }} /> : <Video ref={nativeVideo} source={{ uri: clip.uri }} style={StyleSheet.absoluteFill}
          resizeMode={ResizeMode.CONTAIN} onError={() => setError(true)}
          onLoad={() => { void nativeVideo.current?.setPositionAsync(Math.round(clip.start * 1000)).catch(() => setError(true)); }}
          onPlaybackStatusUpdate={(status) => {
            if (!status.isLoaded) return;
            setPlaying(status.isPlaying);
            if (!scrubbing.current) setPosition(Math.max(clip.start, Math.min(clip.end, status.positionMillis / 1000)));
            if (status.isPlaying && status.positionMillis >= clip.end * 1000) void nativeVideo.current?.pauseAsync().catch(() => {});
          }} />}
        <Pressable accessibilityRole="button" accessibilityLabel={previewPlaying ? 'Pause preview' : 'Play preview'}
          onPress={() => void togglePlayback()} style={styles.playButton}>
          {!previewPlaying ? <Ionicons name="play" color={chrome.text} size={38} /> : null}
        </Pressable>
      </View>
      <View style={styles.seek}>
        <CustomSlider label="Preview position" value={position} min={clip.start} max={clip.end} step={0.1}
          disabled={clip.end <= clip.start} onInteractionChange={(active) => { scrubbing.current = active; }}
          onChange={setPosition} onChangeEnd={(value) => void seek(value)} />
      </View>
      <View style={styles.description}>
        <Text style={styles.hint}>Change your voice or record a voiceover</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Clear voice effect" onPress={() => void audition('original')} style={styles.clear}>
          <Text style={styles.headerText}>Clear</Text>
        </Pressable>
      </View>
      <ScrollView style={{ maxHeight: Math.max(110, height * 0.34) }} contentContainerStyle={styles.grid}>
        {presets.map(([name, icon, color, effect]) => {
          const enabled = canProcess && effect !== null;
          const active = selected === effect;
          return <Pressable key={name} accessibilityRole="button" accessibilityLabel={name}
            accessibilityState={{ disabled: !enabled, selected: active }} disabled={!enabled}
            onPress={() => { if (effect) void audition(effect); }} style={[styles.tile, !enabled && styles.unavailable]}>
            <View style={[styles.icon, { backgroundColor: color }, active && styles.activeIcon]}>
              <Ionicons name={icon} size={30} color={chrome.onLight} />
            </View>
            <Text numberOfLines={1} style={styles.label}>{name}</Text>
          </Pressable>;
        })}
      </ScrollView>
      <Text accessibilityLiveRegion="polite" style={styles.notice}>
        {saveFailed ? 'Could not save this voice effect. Try again.'
          : error ? 'Could not preview this clip.'
            : selected !== 'original' ? (!canProcess ? 'Voice filters are not available on this device yet.' : 'Select Save to apply this effect to the clip.')
              : clip.voiceFilter ? 'Select Save to remove the current voice effect.'
                : !canProcess ? 'Voice filters are not available on this device yet.' : 'Select an effect to preview it.'}
      </Text>
      <View style={styles.footer}>
        <Pressable accessibilityRole="button" accessibilityLabel="Record voiceover" accessibilityState={{ disabled: selected !== 'original' }}
          disabled={selected !== 'original'} onPress={() => onRecord(position)} style={[styles.record, selected !== 'original' && styles.unavailable]}>
          <Ionicons name="mic" color={chrome.text} size={18} /><Text style={styles.recordText}>Record</Text>
        </Pressable>
      </View>
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: chrome.canvas },
  header: { minHeight: TOUCH_TARGET, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 8 },
  headerButton: { minWidth: TOUCH_TARGET, minHeight: TOUCH_TARGET, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 8 },
  headerText: { color: chrome.text, fontSize: 15 },
  preview: { flex: 1, overflow: 'hidden' },
  playButton: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  seek: { paddingHorizontal: 18 },
  description: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingLeft: 12 },
  hint: { flex: 1, color: chrome.subtle, fontSize: 13, textAlign: 'center' },
  clear: { minWidth: TOUCH_TARGET, minHeight: TOUCH_TARGET, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 10 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 8 },
  tile: { width: '25%', minHeight: TOUCH_TARGET, alignItems: 'center', paddingVertical: 5, gap: 4 },
  unavailable: { opacity: 0.5 },
  icon: { width: 56, aspectRatio: 1, borderRadius: 9, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: 'transparent' },
  activeIcon: { borderColor: chrome.text },
  label: { color: chrome.text, fontSize: 12, textAlign: 'center' },
  notice: { color: chrome.subtle, fontSize: 12, textAlign: 'center', paddingHorizontal: 12, paddingVertical: 4 },
  footer: { alignItems: 'center', paddingVertical: 8 },
  record: { minWidth: 140, minHeight: TOUCH_TARGET, paddingHorizontal: 22, borderRadius: 24, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: chrome.control },
  recordText: { color: chrome.text, fontSize: 15, fontWeight: '600' },
});
