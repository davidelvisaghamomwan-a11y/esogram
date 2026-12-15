import { Platform, StyleSheet, Switch, Text, View } from 'react-native';
import { useTheme } from '@/lib/theme';
import { fonts2026 } from '@/src/theme/fonts2026';

export function TagToggleRow({ title, subtitle, value, disabled, fontsReady, onValueChange, color }: {
  title: string;
  subtitle: string;
  value: boolean;
  disabled?: boolean;
  fontsReady: boolean;
  onValueChange: (value: boolean) => void;
  color: 'pink' | 'purple';
}) {
  const theme = useTheme();
  return (
    <View style={[styles.row, { borderBottomColor: theme.border, opacity: disabled ? 0.55 : 1 }]}>
      <View style={styles.copy}>
        <Text style={[styles.title, fontsReady && styles.bold, { color: theme.text }]}>{title}</Text>
        <Text style={[styles.subtitle, fontsReady && styles.regular, { color: theme.textMuted }]}>{subtitle}</Text>
      </View>
      <Switch
        accessibilityLabel={title}
        value={value}
        disabled={disabled}
        onValueChange={onValueChange}
        trackColor={{ false: theme.border, true: color === 'pink' ? theme.tagRadioFrom : theme.tagRadioTo }}
        thumbColor={theme.onAccent}
        {...(Platform.OS === 'web' ? { activeThumbColor: theme.onAccent } : {})}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 105, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 18, borderBottomWidth: StyleSheet.hairlineWidth },
  copy: { flex: 1, gap: 4 },
  title: { fontSize: 20, fontWeight: '700' },
  subtitle: { fontSize: 15 },
  bold: { fontFamily: fonts2026.sansBold, fontWeight: 'normal' },
  regular: { fontFamily: fonts2026.body },
});
