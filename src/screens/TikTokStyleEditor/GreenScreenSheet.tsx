import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';
import type { PersonTransform } from '@esogram/audio-mixer';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { EditorWhiteSheet } from './editorSheets';

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Choose or remove a local image behind the person in the active video clip. */
export function GreenScreenSheet({ backgroundUri, transform, canTransform = false, busy, onChoose, onRemove, onTransform, onClose }: {
  backgroundUri?: string;
  transform?: PersonTransform;
  canTransform?: boolean;
  busy: boolean;
  onChoose: () => void;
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
  return (
    <EditorWhiteSheet title="Green screen" close={onClose}>
      <Text style={styles.note}>
        Replace the background behind the person. The result appears in the preview and the exported video.
      </Text>
      {backgroundUri ? (
        <Image source={{ uri: backgroundUri }} style={styles.preview} contentFit="cover"
          accessibilityLabel="Green-screen background" />
      ) : null}
      {backgroundUri && canTransform && onTransform ? (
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
      <Pressable accessibilityRole="button" accessibilityLabel={backgroundUri ? 'Change green-screen background' : 'Choose green-screen background'}
        accessibilityState={{ disabled: busy }} disabled={busy} onPress={onChoose} style={[styles.primary, busy && styles.disabled]}>
        <Ionicons name="images-outline" size={20} color="#FFFFFF" />
        <Text style={styles.primaryText}>{backgroundUri ? 'Change background' : 'Choose background'}</Text>
      </Pressable>
      {backgroundUri ? (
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
  preview: { height: 160, borderRadius: 14, backgroundColor: '#F3F3F3' },
  positionGroup: { gap: 8 },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 },
  control: { width: 48, height: 48, borderRadius: 24, borderWidth: 1, borderColor: '#DDDDDD', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  primary: { minHeight: 48, borderRadius: 999, backgroundColor: '#111111', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  primaryText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  secondary: { minHeight: 48, borderRadius: 999, borderWidth: 1, borderColor: '#DDDDDD', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  secondaryText: { color: '#C62828', fontSize: 15, fontWeight: '700' },
  disabled: { opacity: 0.5 },
});
