import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { StyleSheet, Text } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { EditorWhiteSheet } from './editorSheets';

/** Choose or remove a local image behind the person in the active video clip. */
export function GreenScreenSheet({ backgroundUri, busy, onChoose, onRemove, onClose }: {
  backgroundUri?: string;
  busy: boolean;
  onChoose: () => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  return (
    <EditorWhiteSheet title="Green screen" close={onClose}>
      <Text style={styles.note}>
        Replace the background behind the person. The result appears in the preview and the exported video.
      </Text>
      {backgroundUri ? (
        <Image source={{ uri: backgroundUri }} style={styles.preview} contentFit="cover"
          accessibilityLabel="Green-screen background" />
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
  primary: { minHeight: 48, borderRadius: 999, backgroundColor: '#111111', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  primaryText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  secondary: { minHeight: 48, borderRadius: 999, borderWidth: 1, borderColor: '#DDDDDD', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  secondaryText: { color: '#C62828', fontSize: 15, fontWeight: '700' },
  disabled: { opacity: 0.5 },
});
