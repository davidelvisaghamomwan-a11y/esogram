/**
 * Confirm card details — /pay/confirm?cardId=card_4242
 *
 * The extra security step: the card is masked, the user types its CVV, and
 * "Incorrect CVV" shows inline when the check fails. `payRepo.confirmCvv`
 * decides the answer.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader } from '@/components/ui/AppHeader';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/TextField';
import { SPACE } from '@/lib/design';
import { payRepo, type SavedCard } from '@/lib/spec/repository';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';
import { go, goBack } from '@/utils/navigation';

export default function ConfirmCardScreen() {
  const theme = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ cardId?: string; next?: string }>();
  const [card, setCard] = useState<SavedCard | null>(null);
  const [cvv, setCvv] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    payRepo.listCards().then((result) => {
      if (result.status !== 'ok') return;
      setCard(result.data.find((row) => row.id === params.cardId) ?? result.data[0] ?? null);
    });
  }, [params.cardId]);

  const confirm = async () => {
    if (!card) return;
    setBusy(true);
    const result = await payRepo.confirmCvv(card, cvv);
    setBusy(false);
    if (result.status === 'error') {
      setError(result.message);
      return;
    }
    if (router.canGoBack()) router.back();
    else go(params.next ?? '/pay/checkout');
  };

  const masked = card ? `${card.brand} ••• ${card.last4}` : 'Visa ••• 4242';

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['bottom']}>
      <AppHeader title="Confirm Card Details" />
      <View style={styles.content}>
        <View style={[styles.card, { borderColor: theme.border, backgroundColor: theme.surface }]}>
          <Ionicons name="card" size={22} color={theme.accent} />
          <View style={styles.cardBody}>
            <Text style={[type.bodyStrong, { color: theme.text }]}>{masked}</Text>
            {card ? (
              <Text style={[type.caption, { color: theme.textMuted }]}>{`Expires ${card.expiry}`}</Text>
            ) : null}
          </View>
        </View>

        <Text style={[type.body, { color: theme.textMuted }]}>
          {`Enter the 3- or 4-digit security code on your ${masked.replace(/ ••• /, ' • ')} to autofill this form.`}
        </Text>

        <TextField
          label="CVV"
          placeholder="Security code"
          value={cvv}
          onChangeText={(value) => {
            setCvv(value.replace(/\D/g, '').slice(0, 4));
            if (error) setError('');
          }}
          keyboardType="number-pad"
          secureTextEntry
          maxLength={4}
          error={error}
          icon="lock-closed-outline"
          autoFocus
        />

        <Button label="Confirm" onPress={() => void confirm()} loading={busy} fullWidth />
        <Button label="Cancel" variant="ghost" onPress={() => goBack('/pay/methods')} fullWidth />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: SPACE.lg, gap: SPACE.lg },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    padding: SPACE.lg,
  },
  cardBody: { flex: 1, gap: SPACE.xxs },
});
