/**
 * "User not found" — the only profile a blocked person sees.
 *
 * Same screen for two cases, because the person must not learn which one:
 *   - I blocked them.
 *   - They blocked me.
 * The title, the body and the two buttons match Instagram's deleted-account
 * page, so a block stays private. No follow button, no avatar, no grid.
 */
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { NOT_FOUND_BODY, NOT_FOUND_TITLE } from '@/lib/mockBlocked';
import { go, goBack } from '@/utils/navigation';
import { PrimaryButton } from '@/components/profile/ui';

export function UserNotFound({
  title = NOT_FOUND_TITLE,
  body = NOT_FOUND_BODY,
  onBack,
}: {
  title?: string;
  body?: string;
  onBack?: () => void;
}) {
  const theme = useTheme();
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={styles.body}>
        <View style={[styles.circle, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Ionicons name="person-outline" size={40} color={theme.textMuted} />
        </View>
        <Text style={[styles.title, { color: theme.text }]}>{title}</Text>
        <Text style={[styles.text, { color: theme.textMuted }]}>{body}</Text>
        <View style={styles.actions}>
          <PrimaryButton label="Go back" onPress={onBack ?? (() => goBack('/home'))} />
          <PrimaryButton
            label="Find people"
            variant="secondary"
            onPress={() => go('/explore/people')}
          />
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12 },
  circle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  title: { fontSize: 22, fontWeight: '700' },
  text: { fontSize: 14, lineHeight: 20, textAlign: 'center', maxWidth: 320 },
  actions: { width: '100%', maxWidth: 320, gap: 10, marginTop: 10 },
});
