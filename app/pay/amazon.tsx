/**
 * Amazon account linking — /pay/amazon
 *
 * screens.md, "Amazon Account Linking Screen", "Account Linked Confirmation
 * Screen" and "Account Link Declined Screen". No Amazon account is linked:
 * the consent step only moves to the matching state.
 */
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader } from '@/components/ui/AppHeader';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { BORDER, RADIUS, SPACE } from '@/lib/design';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';
import { go, goBack } from '@/utils/navigation';

export default function AmazonLinkScreen() {
  const theme = useTheme();
  const [state, setState] = useState<'consent' | 'linked' | 'declined'>('consent');

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['bottom']}>
      <AppHeader
        title="Link Amazon account"
        onBack={() => (state === 'consent' ? goBack('/pay/methods') : setState('consent'))}
      />
      <View style={styles.body}>
        <Card style={styles.card}>
          {state === 'consent' ? (
            <>
              <View style={[styles.iconCircle, { backgroundColor: theme.surfaceAlt }]}>
                <Ionicons name="cart-outline" size={30} color={theme.text} />
              </View>
              <Text style={[type.h3, { color: theme.text, textAlign: 'center' }]}>
                Link your Amazon account
              </Text>
              <Text style={[type.body, { color: theme.textMuted, textAlign: 'center' }]}>
                Linking lets Esogram use your Amazon address and orders during checkout. Esogram
                does not get your Amazon password.
              </Text>
              <Button label="Allow" fullWidth onPress={() => setState('linked')} />
              <Button
                label="Not now"
                fullWidth
                variant="secondary"
                onPress={() => setState('declined')}
              />
            </>
          ) : state === 'linked' ? (
            <>
              <View style={[styles.iconCircle, { backgroundColor: theme.successSoft }]}>
                <Ionicons name="checkmark-circle" size={34} color={theme.success} />
              </View>
              <Text style={[type.h3, { color: theme.text, textAlign: 'center' }]}>
                Amazon account successfully linked
              </Text>
              <Button label="Done" fullWidth onPress={() => goBack('/pay/methods')} />
              <Button
                label="Continue"
                fullWidth
                variant="ghost"
                onPress={() => go('/pay/checkout')}
              />
            </>
          ) : (
            <>
              <View style={[styles.iconCircle, { backgroundColor: theme.surfaceAlt }]}>
                <Ionicons name="information-circle-outline" size={34} color={theme.textMuted} />
              </View>
              <Text style={[type.h3, { color: theme.text, textAlign: 'center' }]}>
                {"We won't link your Amazon account. You can still make a purchase."}
              </Text>
              <Button
                label="Continue"
                fullWidth
                onPress={() => go('/pay/checkout')}
              />
              <Button
                label="Cancel"
                fullWidth
                variant="ghost"
                onPress={() => setState('consent')}
              />
            </>
          )}
          <Text style={[type.caption, { color: theme.textMuted, textAlign: 'center' }]}>
            Stub: no Amazon account is linked in this build.
          </Text>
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
    gap: SPACE.md,
    padding: SPACE.xl,
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
