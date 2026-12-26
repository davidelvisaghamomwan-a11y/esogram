import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { CustomSlider } from '@/components/create/editor/CustomSlider';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { DEFAULT_PHOTO_RETOUCH, normalizePhotoRetouch, type PhotoRetouch } from '@/lib/media/photoRetouch';
import { EditorWhiteSheet } from './editorSheets';

const ROWS: { key: keyof PhotoRetouch; label: string }[] = [
  { key: 'smooth', label: 'Smooth' },
  { key: 'brighten', label: 'Brighten' },
  { key: 'rosy', label: 'Rosy' },
];

export function PhotoRetouchSheet({ value, onChange, onInteractionChange, onClose }: {
  value?: PhotoRetouch;
  onChange: (value: PhotoRetouch) => void;
  onInteractionChange?: (active: boolean) => void;
  onClose: () => void;
}) {
  const current = normalizePhotoRetouch(value);
  const changed = current.smooth !== 0 || current.brighten !== 0 || current.rosy !== 0;
  const update = (key: keyof PhotoRetouch, amount: number) => onChange(normalizePhotoRetouch({ ...current, [key]: amount }));
  return (
    <EditorWhiteSheet title="Retouch" close={onClose}
      accessory={(
        <Pressable accessibilityRole="button" accessibilityLabel="Reset retouch" disabled={!changed}
          accessibilityState={{ disabled: !changed }} onPress={() => onChange(DEFAULT_PHOTO_RETOUCH)}
          style={[styles.reset, !changed && styles.disabled]}>
          <Ionicons name="refresh" size={20} color="#111111" />
        </Pressable>
      )}>
      <Text style={styles.note}>Soften skin, brighten the face and add a healthy rosy tone.</Text>
      {ROWS.map((row) => (
        <View key={row.key} style={styles.row}>
          <View style={styles.labelRow}>
            <Text style={styles.label}>{row.label}</Text>
            <Text style={styles.value}>{current[row.key]}</Text>
          </View>
          <CustomSlider label={`${row.label} strength`} value={current[row.key]} min={0} max={100} step={1}
            trackColor="#E4E4E4" fillColor="#111111" thumbColor="#111111" onInteractionChange={onInteractionChange}
            onChange={(amount) => update(row.key, amount)} onChangeEnd={(amount) => update(row.key, amount)} />
        </View>
      ))}
    </EditorWhiteSheet>
  );
}

const styles = StyleSheet.create({
  note: { color: '#555555', fontSize: 14, lineHeight: 20 },
  row: { gap: 4, paddingVertical: 2 },
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { color: '#171717', fontSize: 15, fontWeight: '700' },
  value: { color: '#555555', fontSize: 14, fontVariant: ['tabular-nums'] },
  reset: { width: 42, height: 42, borderRadius: 21, backgroundColor: '#F3F3F3', alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.35 },
});
