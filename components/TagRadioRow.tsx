import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '@/lib/theme';
import { fonts2026 } from '@/src/theme/fonts2026';

function blend(from: string, to: string, ratio: number) {
  const channel = (color: string, start: number) => parseInt(color.slice(start, start + 2), 16);
  return `rgb(${[1, 3, 5].map((start) => Math.round(channel(from, start) * (1 - ratio) + channel(to, start) * ratio)).join(',')})`;
}

export function TagRadioRow({ title, subtitle, selected, disabled, fontsReady, onPress }: {
  title: string;
  subtitle: string;
  selected: boolean;
  disabled?: boolean;
  fontsReady: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <TouchableOpacity
      accessibilityRole="radio"
      aria-checked={selected}
      accessibilityLabel={title}
      accessibilityState={{ checked: selected, disabled }}
      onPress={onPress}
      disabled={disabled}
      style={[styles.row, { backgroundColor: selected ? theme.tagRadioSelected : theme.background }]}>
      <View style={styles.copy}>
        <Text style={[styles.title, fontsReady && styles.bold, { color: theme.text }]}>{title}</Text>
        <Text style={[styles.subtitle, fontsReady && styles.regular, { color: theme.textMuted }]}>{subtitle}</Text>
      </View>
      <View style={[styles.radio, { borderColor: selected ? theme.tagRadioTo : theme.textMuted }]}>
        {selected ? (
          <View style={styles.gradient} accessible={false}>
            {Array.from({ length: 12 }, (_, index) => (
              <View key={index} style={{ flex: 1, backgroundColor: blend(theme.tagRadioFrom, theme.tagRadioTo, index / 11) }} />
            ))}
            <Text style={[styles.check, { color: theme.onAccent }]}>✓</Text>
          </View>
        ) : null}
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 94, paddingHorizontal: 16, paddingVertical: 15, flexDirection: 'row', alignItems: 'center', gap: 12 },
  copy: { flex: 1, gap: 3 },
  title: { fontSize: 20, fontWeight: '700' },
  subtitle: { fontSize: 15 },
  radio: { width: 30, height: 30, borderWidth: 2, borderRadius: 15, padding: 2 },
  gradient: { flex: 1, borderRadius: 13, overflow: 'hidden', flexDirection: 'row' },
  check: { position: 'absolute', textAlign: 'center', left: 0, right: 0, top: -1, fontSize: 17, fontWeight: '700' },
  bold: { fontFamily: fonts2026.sansBold, fontWeight: 'normal' },
  regular: { fontFamily: fonts2026.body },
});
