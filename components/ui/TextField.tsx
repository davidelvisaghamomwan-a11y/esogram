/**
 * The text field.
 *
 * A label above, the field, then one helper line. The helper turns red for an
 * error and the border turns red with it. A focused field gets a 2 px ring in
 * `theme.focus`; a disabled field is dimmed and cannot take a tap.
 */
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { BORDER, RADIUS, SPACE } from '@/lib/design';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';

type Props = Omit<TextInputProps, 'style'> & {
  label?: string;
  /** One line under the field: a hint, or the error when `error` is set. */
  helper?: string;
  error?: string;
  disabled?: boolean;
  /** Ionicons name, drawn at the left of the field. */
  icon?: keyof typeof Ionicons.glyphMap;
  /** A short action at the right of the field, e.g. "Show". */
  action?: { label: string; onPress: () => void };
};

export function TextField({
  label,
  helper,
  error,
  disabled = false,
  icon,
  action,
  multiline,
  ...input
}: Props) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);
  const message = error ?? helper;
  const ring = error ? theme.danger : theme.focus;

  return (
    <View style={styles.wrap}>
      {label ? (
        <Text style={[type.label, { color: disabled ? theme.textMuted : theme.text }]}>{label}</Text>
      ) : null}

      <View
        style={[
          styles.field,
          {
            backgroundColor: disabled ? theme.surfaceAlt : theme.input,
            borderColor: focused || error ? ring : theme.border,
            borderWidth: focused || error ? BORDER.focus : BORDER.thin,
            minHeight: multiline ? 96 : 48,
            alignItems: multiline ? 'flex-start' : 'center',
          },
        ]}>
        {icon ? <Ionicons name={icon} size={18} color={theme.textMuted} /> : null}
        <TextInput
          {...input}
          multiline={multiline}
          editable={!disabled}
          onFocus={(event) => {
            setFocused(true);
            input.onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            input.onBlur?.(event);
          }}
          placeholderTextColor={theme.textMuted}
          style={[
            type.body,
            styles.input,
            { color: disabled ? theme.textMuted : theme.text, minHeight: multiline ? 88 : undefined },
          ]}
        />
        {action ? (
          <Pressable
            onPress={action.onPress}
            accessibilityRole="button"
            accessibilityLabel={action.label}
            style={styles.action}>
            <Text style={[type.label, { color: theme.accent }]}>{action.label}</Text>
          </Pressable>
        ) : null}
      </View>

      {message ? (
        <Text style={[type.caption, { color: error ? theme.danger : theme.textMuted }]}>{message}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: SPACE.xs, alignSelf: 'stretch' },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.sm,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACE.md,
    paddingVertical: SPACE.sm,
  },
  input: { flex: 1, paddingVertical: SPACE.xs, textAlignVertical: 'top' },
  action: { minHeight: 32, justifyContent: 'center', paddingHorizontal: SPACE.xs },
});
