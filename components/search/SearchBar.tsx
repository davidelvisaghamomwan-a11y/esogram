/**
 * The search bar.
 *
 * A grey pill with a magnifier, the field and a clear X. It sits in a sticky
 * header so the list scrolls under it, and it takes focus on open, which raises
 * the keyboard at once — the whole screen exists to type one word.
 *
 * "Cancel" goes back. On the results screen the same bar is used with a back
 * arrow instead, so the two screens feel like one place.
 */
import { Ionicons } from '@expo/vector-icons';
import { forwardRef } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useTheme } from '@/lib/theme';

export const SearchBar = forwardRef<
  TextInput,
  {
    value: string;
    onChangeText: (value: string) => void;
    /** Cancel or back. */
    onClose: () => void;
    onSubmit?: () => void;
    autoFocus?: boolean;
    placeholder?: string;
    /** "arrow" on the results screen, "text" on the live search. */
    closeKind?: 'text' | 'arrow';
    closeLabel?: string;
  }
>(function SearchBar(
  {
    value,
    onChangeText,
    onClose,
    onSubmit,
    autoFocus = true,
    placeholder = 'Search',
    closeKind = 'text',
    closeLabel,
  },
  ref
) {
  const theme = useTheme();
  return (
    <View style={styles.row}>
      {closeKind === 'arrow' ? (
        <Pressable
          onPress={onClose}
          style={styles.backButton}
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={6}>
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
      ) : null}

      {/* Instagram's grey pill, not a white card. */}
      <View
        style={[
          styles.pill,
          { backgroundColor: theme.isDark ? '#262626' : '#EFEFEF' },
        ]}>
        <Ionicons name="search" size={17} color={theme.textMuted} />
        <TextInput
          ref={ref}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={theme.textMuted}
          style={[styles.input, { color: theme.text }]}
          autoFocus={autoFocus}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          onSubmitEditing={onSubmit}
          accessibilityLabel="Search"
        />
        {value ? (
          <Pressable
            onPress={() => {
              onChangeText('');
            }}
            accessibilityRole="button"
            accessibilityLabel="Clear search"
            hitSlop={14}>
            <Ionicons name="close-circle" size={17} color={theme.textMuted} />
          </Pressable>
        ) : null}
      </View>

      {closeKind === 'text' ? (
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={closeLabel ?? 'Cancel'}
          hitSlop={6}
          style={styles.cancelButton}>
          <Text style={[styles.cancel, { color: theme.text }]}>{closeLabel ?? 'Cancel'}</Text>
        </Pressable>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  backButton: { width: 32, height: 44, alignItems: 'center', justifyContent: 'center' },
  pill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 40,
    borderRadius: 10,
    paddingHorizontal: 12,
  },
  // No browser focus ring: the pill itself is the field.
  input: { flex: 1, fontSize: 16, paddingVertical: 8, outlineWidth: 0 },
  cancelButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 2 },
  cancel: { fontSize: 16 },
});
