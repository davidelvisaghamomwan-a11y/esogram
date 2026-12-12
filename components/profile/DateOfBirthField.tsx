/**
 * Date of birth: three boxes, DD MM YYYY.
 *
 * The parent keeps the value as text and turns it into a year-month-day date
 * with `isoFromParts` when the form saves.
 */
import { StyleSheet, Text, TextInput, View } from 'react-native';
import type { DobParts } from '@/lib/dob';
import { useTheme } from '@/lib/theme';

const BOXES = [
  { key: 'day' as const, label: 'DD', max: 2 },
  { key: 'month' as const, label: 'MM', max: 2 },
  { key: 'year' as const, label: 'YYYY', max: 4 },
];

export function DateOfBirthField({
  value,
  onChange,
  error,
  hint,
}: {
  value: DobParts;
  onChange: (next: DobParts) => void;
  /** Red text under the boxes. */
  error?: string;
  /** Grey text under the boxes, used when there is no error. */
  hint?: string;
}) {
  const theme = useTheme();

  return (
    <View>
      <View style={styles.row}>
        {BOXES.map((box) => (
          <View key={box.key} style={box.key === 'year' ? styles.yearBox : styles.box}>
            <Text style={[styles.label, { color: theme.textMuted }]}>{box.label}</Text>
            <TextInput
              value={value[box.key]}
              onChangeText={(text) =>
                onChange({ ...value, [box.key]: text.replace(/\D/g, '').slice(0, box.max) })
              }
              keyboardType="number-pad"
              maxLength={box.max}
              placeholder={box.label}
              placeholderTextColor={theme.textMuted}
              accessibilityLabel={box.label}
              style={[
                styles.input,
                {
                  color: theme.text,
                  backgroundColor: theme.background,
                  borderColor: error ? theme.danger : theme.border,
                },
              ]}
            />
          </View>
        ))}
      </View>
      {error ? (
        <Text style={[styles.helper, { color: theme.danger }]}>{error}</Text>
      ) : hint ? (
        <Text style={[styles.helper, { color: theme.textMuted }]}>{hint}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8 },
  box: { flex: 1 },
  yearBox: { flex: 1.4 },
  label: { fontSize: 11, fontWeight: '600', marginBottom: 4 },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    minHeight: 48,
    paddingHorizontal: 12,
    fontSize: 16,
  },
  helper: { fontSize: 12, marginTop: 6 },
});
