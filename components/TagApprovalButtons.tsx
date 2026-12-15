import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '@/lib/theme';
import type { TagDecision } from '@/types/TagApproval';
import { fonts2026 } from '@/src/theme/fonts2026';

type Props = {
  onDecision: (decision: TagDecision) => void;
  disabled?: boolean;
  all?: boolean;
  fontsReady: boolean;
};

export function TagApprovalButtons({ onDecision, disabled, all, fontsReady }: Props) {
  const theme = useTheme();
  return (
    <View style={styles.row}>
      {(['approved', 'declined'] as const).map((decision) => {
        const approve = decision === 'approved';
        const label = (approve ? 'Approve' : 'Decline') + (all ? ' All' : '');
        return (
          <TouchableOpacity
            key={decision}
            accessibilityRole="button"
            accessibilityState={{ disabled }}
            disabled={disabled}
            onPress={() => onDecision(decision)}
            style={[styles.button, {
              backgroundColor: approve ? theme.accent : theme.background,
              borderColor: approve ? theme.accent : theme.border,
              opacity: disabled ? 0.5 : 1,
            }]}>
            <Text style={[styles.label, fontsReady && styles.font, { color: approve ? theme.onAccent : theme.text }]}>{label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 10 },
  button: { flex: 1, minHeight: 48, borderWidth: 1, borderRadius: 12, padding: 8, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 20, fontWeight: '700', textAlign: 'center' },
  font: { fontFamily: fonts2026.sansBold, fontWeight: 'normal' },
});
