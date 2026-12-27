import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme } from '@/lib/theme';

type Props = {
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  accessibilityLabel: string;
};

/** Search input with an accessible clear button that restores the folder view. */
export function ModeratorSearchBox({ value, onChangeText, placeholder, accessibilityLabel }: Props) {
  const theme = useTheme();
  return (
    <View style={[s.wrap, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={theme.textMuted}
        accessibilityLabel={accessibilityLabel}
        autoCapitalize="none"
        autoCorrect={false}
        style={[s.input, { color: theme.text }]}
      />
      {value.length > 0 ? (
        <Pressable
          onPress={() => onChangeText('')}
          accessibilityRole="button"
          accessibilityLabel="Clear search"
          hitSlop={8}
          style={s.clear}>
          <Text style={[s.clearText, { color: theme.textMuted }]}>✕</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    paddingLeft: 12,
    marginTop: 12,
  },
  input: { flex: 1, minHeight: 46, fontSize: 14, paddingVertical: 10 },
  clear: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  clearText: { fontSize: 15, fontWeight: '800' },
});
