import { Ionicons } from '@expo/vector-icons';
import { ResizeMode, Video } from 'expo-av';
import { createElement, useEffect, useRef, useState } from 'react';
import { Modal, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { TOUCH_TARGET } from '@/lib/layout';
import { editorChromeColors as chrome, editorEffectColors as colors } from '@/lib/theme';
import type { EditorClip } from '@/src/types/create';
import { connectVoiceEffect, type WebVoiceEffect } from './voiceEffectAudition';

const presets = [
  ['Original', 'mic-outline', chrome.muted, 'original'],
  ['Chipmunk', 'paw-outline', colors.vintage, null],
  ['Baritone', 'mic-circle-outline', colors.sparkle, null],
  ['Robot', 'hardware-chip-outline', colors.blur, 'robot'],
  ['Megaphone', 'megaphone-outline', colors.glow, 'megaphone'],
  ['Echo', 'pulse-outline', colors.neon, 'echo'],
  ['Vibrato', 'swap-vertical-outline', colors.dreamy, null],
  ['Electronic', 'stats-chart-outline', colors.aurora, null],
  ['Helium', 'balloon-outline', colors.film, null],
  ['Mic', 'mic-outline', colors.prism, null],
  ['Synth', 'git-network-outline', colors.sunset, null],
  ['Giant', 'happy-outline', colors.confetti, null],
  ['Low Battery', 'battery-dead-outline', colors.glow, null],
] as const satisfies readonly (readonly [string, keyof typeof Ionicons.glyphMap, string, WebVoiceEffect | null])[];

function canProcessAudio(uri: string): boolean {
  if (Platform.OS !== 'web' || typeof AudioContext === 'undefined' || typeof window === 'undefined') return false;
  try { return new URL(uri, window.location.href).origin === window.location.origin; }
  catch { return false; }
}

export function VoiceEffectsSheet({ clip, onClose }: { clip: EditorClip; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const webVideo = useRef<HTMLVideoElement | null>(null);
  const nativeVideo = useRef<Video | null>(null);
  const graph = useRef<{ context: AudioContext; source: MediaElementAudioSourceNode; disconnect?: () => void } | null>(null);
  const [selected, setSelected] = useState<WebVoiceEffect>('original');
  const [error, setError] = useState(false);
  const canProcess = canProcessAudio(clip.uri);
  const request = useRef(0);

  useEffect(() => () => {
    request.current++;
    const current = graph.current;
    graph.current = null;
    current?.disconnect?.();
    if (current) void current.context.close().catch(() => {});
  }, []);

  const audition = async (preset: WebVoiceEffect) => {
    const attempt = ++request.current;
    setSelected(preset);
    setError(false);
    try {
      const player = webVideo.current;
      if (!player) {
        await nativeVideo.current?.setStatusAsync({ positionMillis: Math.round(clip.start * 1000), shouldPlay: true });
        return;
      }
      if (canProcess && (preset !== 'original' || graph.current)) {
        if (!graph.current) {
          const context = new AudioContext();
          try {
            graph.current = { context, source: context.createMediaElementSource(player) };
          } catch (cause) {
            void context.close().catch(() => {});
            throw cause;
          }
        }
        const current = graph.current;
        current.disconnect?.();
        current.disconnect = connectVoiceEffect(current.context, current.source, preset);
        await current.context.resume();
      }
      if (request.current !== attempt) return;
      player.currentTime = clip.start;
      await player.play();
    } catch {
      if (request.current === attempt) setError(true);
    }
  };

  return <Modal animationType="slide" onRequestClose={onClose}>
    <View accessibilityViewIsModal style={[styles.screen, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close Voice effects" onPress={onClose} style={styles.close}>
          <Ionicons name="close" color={chrome.text} size={28} />
        </Pressable>
        <Text accessibilityRole="header" style={styles.title}>Voice effects</Text>
      </View>
      <View style={styles.preview}>
        {Platform.OS === 'web' ? createElement('video', {
          ref: webVideo, src: clip.uri, playsInline: true, preload: 'auto',
          style: { width: '100%', height: '100%', objectFit: 'contain' },
          onError: () => setError(true),
          onTimeUpdate: () => { const player = webVideo.current; if (player && player.currentTime >= clip.end) player.pause(); },
        }) : <Video ref={nativeVideo} source={{ uri: clip.uri }} style={StyleSheet.absoluteFill}
          resizeMode={ResizeMode.CONTAIN} positionMillis={Math.round(clip.start * 1000)} onError={() => setError(true)}
          onPlaybackStatusUpdate={(status) => {
            if (status.isLoaded && status.isPlaying && status.positionMillis >= clip.end * 1000) {
              void nativeVideo.current?.pauseAsync().catch(() => {});
            }
          }} />}
      </View>
      <View style={styles.sheet}>
        <View style={styles.grip} />
        <View style={styles.heading}>
          <Text style={styles.title}>Voice effects</Text>
          <Pressable accessibilityRole="button" onPress={() => void audition('original')} style={styles.reset}>
            <Text style={styles.secondary}>Reset</Text>
          </Pressable>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
          {presets.map(([name, icon, color, effect]) => {
            const enabled = effect === 'original' || (canProcess && effect !== null);
            const active = enabled && selected === effect;
            return <Pressable key={name} accessibilityRole="button" accessibilityLabel={name}
              accessibilityState={{ disabled: !enabled, selected: active }} disabled={!enabled}
              onPress={() => { if (effect) void audition(effect); }}
              style={[styles.tile, !enabled && styles.unavailable]}>
              <View style={[styles.icon, { borderColor: color, backgroundColor: color + '26' }, active && styles.activeIcon]}>
                <Ionicons name={icon} size={30} color={color} />
                {active ? <View style={styles.check}><Ionicons name="checkmark" size={14} color={chrome.onLight} /></View> : null}
              </View>
              <Text style={styles.label}>{name}</Text>
              <View style={[styles.underline, active && styles.activeUnderline]} />
            </Pressable>;
          })}
        </ScrollView>
        <Text accessibilityLiveRegion="polite" style={styles.hint}>
          {error ? 'Could not preview this clip.' : canProcess ? 'Tap an available effect to preview it. Effects aren’t saved yet.' : 'Original audio preview is available. Voice filters aren’t available on this device yet.'}
        </Text>
        <View style={styles.footer}>
          <Pressable accessibilityRole="button" onPress={onClose} style={styles.done}><Text style={styles.title}>Done</Text></Pressable>
        </View>
      </View>
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: chrome.canvas },
  header: { minHeight: TOUCH_TARGET, justifyContent: 'center', alignItems: 'center' },
  close: { position: 'absolute', left: 8, minWidth: TOUCH_TARGET, minHeight: TOUCH_TARGET, justifyContent: 'center', alignItems: 'center' },
  title: { color: chrome.text, fontSize: 20, fontWeight: '700' },
  preview: { flex: 1, overflow: 'hidden', marginTop: 8 },
  sheet: { backgroundColor: chrome.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  grip: { alignSelf: 'center', width: 42, height: 4, backgroundColor: chrome.handle, borderRadius: 2, marginTop: 8 },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16 },
  reset: { minHeight: TOUCH_TARGET, minWidth: TOUCH_TARGET, alignItems: 'center', justifyContent: 'center' },
  secondary: { color: chrome.subtle, fontSize: 15 },
  row: { paddingHorizontal: 10, gap: 3 },
  tile: { width: 82, alignItems: 'center', gap: 6 },
  unavailable: { opacity: 0.52 },
  icon: { width: 56, aspectRatio: 1, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: chrome.surfaceRaised, borderWidth: 1 },
  activeIcon: { borderWidth: 2 },
  check: { position: 'absolute', right: -4, bottom: 0, borderRadius: 10, width: 20, height: 20, backgroundColor: chrome.text, alignItems: 'center', justifyContent: 'center' },
  label: { color: chrome.text, fontSize: 13, textAlign: 'center' },
  underline: { height: 2, width: 34, borderRadius: 1 },
  activeUnderline: { backgroundColor: chrome.text },
  hint: { color: chrome.subtle, paddingHorizontal: 16, paddingVertical: 10, fontSize: 13 },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: chrome.hairline, padding: 14 },
  done: { backgroundColor: chrome.control, borderRadius: 12, minHeight: TOUCH_TARGET, alignItems: 'center', justifyContent: 'center' },
});
