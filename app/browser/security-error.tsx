/**
 * Security error — /browser/security-error?url=
 *
 * The spec's certificate warning: the message, the address, and two actions.
 * "Go back" is the only safe exit; a second button shows the risk and returns
 * to the same page.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader } from '@/components/ui/AppHeader';
import { Button } from '@/components/ui/Button';
import { SPACE } from '@/lib/design';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';
import { go, goBack } from '@/utils/navigation';

export default function SecurityErrorScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ url?: string }>();
  const url = typeof params.url === 'string' ? params.url : 'http://oldshop.example.com';

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['bottom']}>
      <AppHeader title="Security error" onBack={() => goBack('/browser')} />
      <View style={styles.body}>
        <Ionicons name="shield-half-outline" size={48} color={theme.warning} />
        <Text style={[type.h2, { color: theme.text, textAlign: 'center' }]}>Security error</Text>
        <Text style={[type.body, { color: theme.textMuted, textAlign: 'center' }]}>
          There are problems with the security certificate for this site.
        </Text>
        <View style={[styles.urlBox, { borderColor: theme.border, backgroundColor: theme.surface }]}>
          <Text style={[type.caption, { color: theme.textMuted }]} numberOfLines={2}>
            {url}
          </Text>
        </View>
        <Text style={[type.caption, { color: theme.textMuted, textAlign: 'center' }]}>
          The site may be pretending to be another site. Do not enter a password or card number.
        </Text>
        <View style={styles.actions}>
          <Button label="Go back" onPress={() => goBack('/browser')} fullWidth />
          <Button
            label="Browser settings"
            variant="ghost"
            onPress={() => go('/browser/settings')}
            fullWidth
          />
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: SPACE.md, padding: SPACE.xxl },
  urlBox: {
    alignSelf: 'stretch',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    padding: SPACE.md,
  },
  actions: { alignSelf: 'stretch', gap: SPACE.sm, marginTop: SPACE.sm },
});
