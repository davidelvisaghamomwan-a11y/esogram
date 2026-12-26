import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { PersonTransform } from '@esogram/audio-mixer';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { EditorWhiteSheet } from './editorSheets';

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

function BackgroundVideoThumb({ uri }: { uri: string }) {
  const player = useVideoPlayer({ uri }, (instance) => {
    instance.muted = true;
    instance.loop = true;
    instance.play();
  });
  useEffect(() => {
    try { player.play(); } catch {}
    return () => { try { player.pause(); } catch {} };
  }, [player]);
  return <VideoView player={player} style={styles.preview} contentFit="cover" nativeControls={false} pointerEvents="none" />;
}

/** Choose or remove a photo or video behind the person in the active video clip. */
export function GreenScreenSheet({ backgroundUri, backgroundVideoUri, transform, canTransform = false, canVideo = false, busy, onChoose, onRemove, onTransform, onClose }: {
  backgroundUri?: string;
  backgroundVideoUri?: string;
  transform?: PersonTransform;
  canTransform?: boolean;
  canVideo?: boolean;
  busy: boolean;
  onChoose: (kind: 'photo' | 'video') => void;
  onRemove: () => void;
  onTransform?: (transform: PersonTransform) => void;
  onClose: () => void;
}) {
  const current = transform ?? { scale: 1, x: 0, y: 0 };
  const update = (change: Partial<PersonTransform>) => onTransform?.({
    scale: Math.min(1.5, Math.max(0.5, round(change.scale ?? current.scale))),
    x: Math.min(0.5, Math.max(-0.5, round(change.x ?? current.x))),
    y: Math.min(0.5, Math.max(-0.5, round(change.y ?? current.y))),
  });
  const adjusted = current.scale !== 1 || current.x !== 0 || current.y !== 0;
  const hasBackground = Boolean(backgroundUri || backgroundVideoUri);
  const selectedKind: 'photo' | 'video' = backgroundVideoUri ? 'video' : 'photo';
  return (
    <EditorWhiteSheet title="Green screen" close={onClose}>
      <Text style={styles.note}>
        Replace the background behind the person with a photo or a looping video. The result appears in the preview and the exported video.
      </Text>
      {backgroundVideoUri ? (
        <View style={styles.videoWrap}>
          <BackgroundVideoThumb uri={backgroundVideoUri} />
          <View style={styles.videoBadge} pointerEvents="none">
            <Ionicons name="videocam" size={13} color="#FFFFFF" />
            <Text style={styles.videoBadgeText}>Video background</Text>
          </View>
        </View>
      ) : backgroundUri ? (
        <Image source={{ uri: backgroundUri }} style={styles.preview} contentFit="cover"
          accessibilityLabel="Green-screen background" />
      ) : null}
      {hasBackground && canTransform && onTransform ? (
        <View style={styles.positionGroup}>
          <Text style={styles.note}>Move and resize the person over the background.</Text>
          <View style={styles.controls}>
            <Pressable accessibilityRole="button" accessibilityLabel="Move person left" disabled={busy} onPress={() => update({ x: current.x - 0.1 })}
              style={[styles.control, busy && styles.disabled]}><Ionicons name="arrow-back" size={20} color="#111111" /></Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Move person up" disabled={busy} onPress={() => update({ y: current.y - 0.1 })}
              style={[styles.control, busy && styles.disabled]}><Ionicons name="arrow-up" size={20} color="#111111" /></Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Move person down" disabled={busy} onPress={() => update({ y: current.y + 0.1 })}
              style={[styles.control, busy && styles.disabled]}><Ionicons name="arrow-down" size={20} color="#111111" /></Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Move person right" disabled={busy} onPress={() => update({ x: current.x + 0.1 })}
              style={[styles.control, busy && styles.disabled]}><Ionicons name="arrow-forward" size={20} color="#111111" /></Pressable>
          </View>
          <View style={styles.controls}>
            <Pressable accessibilityRole="button" accessibilityLabel="Make person smaller" disabled={busy} onPress={() => update({ scale: current.scale - 0.1 })}
              style={[styles.control, busy && styles.disabled]}><Ionicons name="remove" size={20} color="#111111" /></Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Make person bigger" disabled={busy} onPress={() => update({ scale: current.scale + 0.1 })}
              style={[styles.control, busy && styles.disabled]}><Ionicons name="add" size={20} color="#111111" /></Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Reset person size and position" disabled={busy || !adjusted} onPress={() => update({ scale: 1, x: 0, y: 0 })}
              style={[styles.control, (busy || !adjusted) && styles.disabled]}><Ionicons name="refresh" size={20} color="#111111" /></Pressable>
          </View>
        </View>
      ) : null}
      <Text style={styles.sectionLabel}>{hasBackground ? 'Replace background' : 'Choose a background'}</Text>
      <View style={styles.choices}>
        <Pressable accessibilityRole="button" accessibilityLabel={backgroundUri ? 'Change green-screen photo' : 'Choose green-screen photo'}
          accessibilityState={{ selected: selectedKind === 'photo', disabled: busy }} disabled={busy} onPress={() => onChoose('photo')}
          style={[styles.choice, selectedKind === 'photo' && hasBackground && styles.choiceSelected, busy && styles.disabled]}>
          <View style={styles.choiceIcon}><Ionicons name="image-outline" size={22} color="#111111" /></View>
          <Text style={styles.choiceTitle}>Photo</Text>
          <Text style={styles.choiceHint}>Still image</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={backgroundVideoUri ? 'Change green-screen video' : 'Choose green-screen video'}
          accessibilityState={{ selected: selectedKind === 'video', disabled: busy || !canVideo }}
          disabled={busy || !canVideo} onPress={() => onChoose('video')}
          style={[styles.choice, selectedKind === 'video' && hasBackground && styles.choiceSelected, (busy || !canVideo) && styles.disabled]}>
          <View style={styles.choiceIcon}><Ionicons name="videocam-outline" size={22} color="#111111" /></View>
          <Text style={styles.choiceTitle}>Video</Text>
          <Text style={styles.choiceHint}>{canVideo ? 'Loops behind you' : 'Needs debug build'}</Text>
        </Pressable>
      </View>
      {!canVideo ? (
        <Text style={styles.note}>Video backgrounds are in device testing. Photo backgrounds work in every build.</Text>
      ) : null}
      {hasBackground ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Remove green-screen background"
          accessibilityState={{ disabled: busy }} disabled={busy} onPress={onRemove} style={styles.secondary}>
          <Ionicons name="close-circle-outline" size={20} color="#C62828" />
          <Text style={styles.secondaryText}>Remove background</Text>
        </Pressable>
      ) : null}
    </EditorWhiteSheet>
  );
}

const styles = StyleSheet.create({
  note: { color: '#555555', fontSize: 14, lineHeight: 20 },
  sectionLabel: { color: '#171717', fontSize: 14, fontWeight: '700', marginTop: 2 },
  preview: { height: 160, borderRadius: 14, backgroundColor: '#F3F3F3' },
  videoWrap: { height: 160, borderRadius: 14, overflow: 'hidden', backgroundColor: '#111111' },
  videoBadge: { position: 'absolute', left: 10, top: 10, flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: 'rgba(0,0,0,0.58)', borderRadius: 12, paddingHorizontal: 9, paddingVertical: 5 },
  videoBadgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  positionGroup: { gap: 8 },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 },
  control: { width: 48, height: 48, borderRadius: 24, borderWidth: 1, borderColor: '#DDDDDD', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  choices: { flexDirection: 'row', gap: 10 },
  choice: { flex: 1, minHeight: 98, borderRadius: 16, borderWidth: 1.5, borderColor: '#E5E5E5', backgroundColor: '#FAFAFA',
    alignItems: 'flex-start', justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 10, gap: 1 },
  choiceSelected: { borderColor: '#111111', backgroundColor: '#F2F2F2' },
  choiceIcon: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', marginBottom: 4,
    borderWidth: 1, borderColor: '#EEEEEE' },
  choiceTitle: { color: '#111111', fontSize: 15, fontWeight: '700' },
  choiceHint: { color: '#777777', fontSize: 12 },
  secondary: { minHeight: 48, borderRadius: 999, borderWidth: 1, borderColor: '#DDDDDD', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  secondaryText: { color: '#C62828', fontSize: 15, fontWeight: '700' },
  disabled: { opacity: 0.5 },
});
