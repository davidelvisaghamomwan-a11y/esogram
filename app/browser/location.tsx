/**
 * Geolocation permission dialog — /browser/location?site=
 *
 * screens.md, "Geolocation Permission Request Dialog": the page asks for the
 * device location and the user picks Allow or Block. No real location is read:
 * the answer stays on this screen while `SPEC_STUBS.browser` is on.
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

export default function BrowserLocationScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ site?: string }>();
  const site = typeof params.site === 'string' && params.site ? params.site : 'maps.example.com';
  const [answer, setAnswer] = useState<'allow' | 'block' | null>(null);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['bottom']}>
      <AppHeader title="Permission request" />
      <View style={styles.body}>
        <Card style={styles.card}>
          <View style={[styles.iconCircle, { backgroundColor: theme.accentSoft }]}>
            <Ionicons name="location-outline" size={26} color={theme.accent} />
          </View>
          <Text style={[type.body, { color: theme.text, textAlign: 'center' }]}>
            {`“${site} wants to use your device's location.”`}
          </Text>

          {answer ? (
            <View style={styles.answer}>
              <Ionicons
                name={answer === 'allow' ? 'checkmark-circle' : 'close-circle'}
                size={22}
                color={answer === 'allow' ? theme.success : theme.danger}
              />
              <Text style={[type.label, { color: theme.text }]}>
                {answer === 'allow' ? 'Location allowed for this page.' : 'Location blocked.'}
              </Text>
              <Button label="Back" variant="secondary" onPress={() => goBack('/browser')} />
            </View>
          ) : (
            <View style={styles.buttons}>
              <Button label="Block" variant="secondary" onPress={() => setAnswer('block')} />
              <Button label="Allow" onPress={() => setAnswer('allow')} />
            </View>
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
  answer: { alignItems: 'center', gap: SPACE.md, alignSelf: 'stretch' },
});
