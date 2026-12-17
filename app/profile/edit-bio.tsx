/**
 * Edit bio — /profile/edit-bio
 *
 * A focused editor for the bio alone: 150 characters, a live count, and Save.
 * It writes to the same profile store the Edit Profile screen uses, so both
 * screens show the same text afterwards.
 */
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useKeyboardPadding } from '@/lib/hooks/useKeyboardPadding';
import { AppHeader } from '@/components/ui/AppHeader';
import { Button } from '@/components/ui/Button';
import { SPACE } from '@/lib/design';
import { useProfileStore } from '@/store/profileStore';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';
import { goBack } from '@/utils/navigation';

const LIMIT = 150;

export default function EditBioScreen() {
  const theme = useTheme();
  const keyboardPad = useKeyboardPadding();
  const me = useProfileStore((state) => state.me);
  const account = useProfileStore((state) => state.users[state.me]);
  const updateUser = useProfileStore((state) => state.updateUser);
  const [bio, setBio] = useState(account?.bio ?? '');
  const [saved, setSaved] = useState(false);

  const save = () => {
    updateUser({ bio: bio.trim() });
    setSaved(true);
    setTimeout(() => goBack(`/profile/${me}`), 500);
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['bottom']}>
      <AppHeader
        title="Bio"
        textAction={{ label: 'Save', onPress: save, disabled: bio.trim().length === 0 }}
      />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        style={styles.flex}
        contentContainerStyle={[styles.content, { paddingBottom: SPACE.lg + keyboardPad }]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
        automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}>
        <View style={[styles.field, { borderColor: theme.border, backgroundColor: theme.input }]}>
          <TextInput
            value={bio}
            onChangeText={(value) => setBio(value.slice(0, LIMIT))}
            placeholder="Tell people about yourself"
            placeholderTextColor={theme.textMuted}
            multiline
            maxLength={LIMIT}
            accessibilityLabel="Bio"
            style={[type.body, styles.input, { color: theme.text }]}
          />
        </View>
        <Text
          style={[
            type.caption,
            { color: bio.length >= LIMIT ? theme.warning : theme.textMuted, textAlign: 'right' },
          ]}>
          {bio.length}/{LIMIT}
        </Text>
        <Text style={[type.caption, { color: theme.textMuted }]}>
          Your bio shows on your profile and in search results. Links do not work in the bio; use
          your profile links instead.
        </Text>
        {saved ? <Text style={[type.caption, { color: theme.success }]}>Bio saved</Text> : null}
        <Button label="Save" onPress={save} disabled={bio.trim().length === 0} fullWidth />
      </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  content: { padding: SPACE.lg, gap: SPACE.md },
  field: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    padding: SPACE.md,
    minHeight: 120,
  },
  input: { minHeight: 100, textAlignVertical: 'top' },
});
