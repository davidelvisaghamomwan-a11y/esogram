/**
 * Guardian pairing — /family/pair
 *
 * A supervisor links a teen account with a code. The code format is checked on
 * Continue, and the success state is the spec's message. Nothing is linked for
 * real: `familyRepo.pair` is a stub.
 */
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader } from '@/components/ui/AppHeader';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/TextField';
import { SPACE } from '@/lib/design';
import { familyRepo } from '@/lib/spec/repository';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';
import { go } from '@/utils/navigation';

export default function GuardianPairingScreen() {
  const theme = useTheme();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [linked, setLinked] = useState('');

  const pair = async () => {
    setBusy(true);
    const result = await familyRepo.pair(code);
    setBusy(false);
    if (result.status === 'error') {
      setError(result.message);
      return;
    }
    setError('');
    setLinked(result.data.code);
  };

  if (linked) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['bottom']}>
        <AppHeader title="Guardian pairing" />
        <View style={styles.center}>
          <Ionicons name="checkmark-circle" size={56} color={theme.success} />
          <Text style={[type.h2, { color: theme.text, textAlign: 'center' }]}>Accounts linked</Text>
          <Text style={[type.body, { color: theme.textMuted, textAlign: 'center' }]}>
            Your account has been successfully linked.
          </Text>
          <Text style={[type.caption, { color: theme.textMuted }]}>Code {linked}</Text>
          <Button label="Open Family Center" onPress={() => go('/family')} fullWidth />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['bottom']}>
      <AppHeader title="Guardian pairing" />
      <View style={styles.content}>
        <View style={[styles.hero, { backgroundColor: theme.accentSoft }]}>
          <Ionicons name="people-outline" size={38} color={theme.accent} />
        </View>
        <Text style={[type.h2, { color: theme.text }]}>Enter the pairing code</Text>
        <Text style={[type.body, { color: theme.textMuted }]}>
          The teen account shows a code in Family Center. Type it here to link the two accounts.
        </Text>

        <TextField
          label="Pairing code"
          placeholder="IG-48291-XZ"
          value={code}
          onChangeText={(value) => {
            setCode(value.toUpperCase());
            if (error) setError('');
          }}
          autoCapitalize="characters"
          autoCorrect={false}
          error={error}
          icon="key-outline"
        />

        <Text style={[type.caption, { color: theme.textMuted }]}>
          {"A supervisor can see the teen's time today, set a daily limit and approve a first post."}
          {" Messages stay private."}
        </Text>

        <Button label="Continue" onPress={() => void pair()} loading={busy} fullWidth />
        <Button label="Use the demo code" variant="secondary" onPress={() => setCode('IG-48291-XZ')} fullWidth />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: SPACE.md, padding: SPACE.xxl },
  content: { padding: SPACE.lg, gap: SPACE.md },
  hero: {
    width: 84,
    height: 84,
    borderRadius: 42,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginVertical: SPACE.sm,
  },
});
