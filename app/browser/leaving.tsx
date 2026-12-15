/**
 * Leaving the app — /browser/leaving?app=
 *
 * screens.md, "External App Launch Confirmation Dialog": a page in the in-app
 * browser tries to open another app. The user picks Continue or Cancel.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader } from '@/components/ui/AppHeader';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { BORDER, RADIUS, SPACE } from '@/lib/design';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';
import { goBack } from '@/utils/navigation';

export default function ExternalAppDialogScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ app?: string }>();
  const app = typeof params.app === 'string' && params.app ? params.app : 'the external app';
  const [state, setState] = useState<'open' | 'stay' | 'left'>('open');

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['bottom']}>
      <AppHeader title="External link" />
      <View style={styles.body}>
        <Card style={styles.card}>
          <View style={[styles.iconCircle, { backgroundColor: theme.warningSoft }]}>
            <Ionicons name="open-outline" size={26} color={theme.warning} />
          </View>
          <Text style={[type.h3, { color: theme.text, textAlign: 'center' }]}>
            {"You're leaving our app"}
          </Text>

          {state === 'open' ? (
            <>
              <Text style={[type.body, { color: theme.textMuted, textAlign: 'center' }]}>
                {"The website you're viewing is attempting to open an external app. Would you like to continue?"}
              </Text>
              <View style={styles.buttons}>
                <Button label="Cancel" variant="secondary" onPress={() => setState('stay')} />
                <Button label="Continue" onPress={() => setState('left')} />
              </View>
            </>
          ) : (
            <>
              <Text style={[type.body, { color: theme.textMuted, textAlign: 'center' }]}>
                {state === 'stay'
                  ? 'You stayed in the browser.'
                  : `This build does not open ${app}. You stayed in the browser.`}
              </Text>
              <Button label="Back to page" variant="secondary" onPress={() => goBack('/browser')} />
            </>
          )}
        </Card>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { flex: 1, justifyContent: 'center', padding: SPACE.lg },
  card: {
    borderRadius: RADIUS.lg,
    borderWidth: BORDER.hairline,
    alignItems: 'center',
    gap: SPACE.lg,
    padding: SPACE.xl,
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttons: { flexDirection: 'row', gap: SPACE.md, alignSelf: 'stretch' },
});
