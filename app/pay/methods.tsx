/**
 * Payment methods — /pay/methods
 *
 * Saved cards with a default badge, add a card, and the CVV note the spec
 * asks for. The list comes from `payRepo.listCards`.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader } from '@/components/ui/AppHeader';
import { Badge, Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { ListRow } from '@/components/ui/ListRow';
import { SPACE } from '@/lib/design';
import { payRepo, type SavedCard } from '@/lib/spec/repository';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';
import { go } from '@/utils/navigation';

export default function PaymentMethodsScreen() {
  const theme = useTheme();
  const [cards, setCards] = useState<SavedCard[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    payRepo
      .listCards()
      .then((result) => {
        if (!alive) return;
        if (result.status === 'error') setError(result.message);
        else setCards(result.data);
      })
      .catch(() => alive && setError('No connection to the payment service.'));
    return () => {
      alive = false;
    };
  }, []);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['bottom']}>
      <AppHeader title="Payment methods" />
      <View style={styles.content}>
        {error ? (
          <Card style={styles.empty}>
            <Ionicons name="cloud-offline-outline" size={28} color={theme.textMuted} />
            <Text style={[type.body, { color: theme.text, textAlign: 'center' }]}>{error}</Text>
            <Button label="Try again" variant="secondary" onPress={() => setError('')} />
          </Card>
        ) : cards === null ? (
          <View style={styles.empty}>
            <ActivityIndicator color={theme.accent} />
            <Text style={[type.caption, { color: theme.textMuted }]}>Loading cards…</Text>
          </View>
        ) : cards.length === 0 ? (
          <Card style={styles.empty}>
            <Ionicons name="card-outline" size={28} color={theme.textMuted} />
            <Text style={[type.body, { color: theme.text, textAlign: 'center' }]}>
              No cards saved yet.
            </Text>
            <Button label="Add card" onPress={() => go('/pay/add-card')} />
          </Card>
        ) : (
          <>
            {cards.map((card) => (
              <Card key={card.id} flat style={styles.card}>
                <View style={styles.cardTop}>
                  <View style={[styles.brand, { backgroundColor: theme.surfaceAlt }]}>
                    <Text style={[type.overline, { color: theme.text }]}>{card.brand}</Text>
                  </View>
                  {card.isDefault ? <Badge label="Default" tone="accent" /> : null}
                </View>
                <Text style={[type.h3, { color: theme.text }]}>•••• •••• •••• {card.last4}</Text>
                <Text style={[type.caption, { color: theme.textMuted }]}>Expires {card.expiry}</Text>
              </Card>
            ))}
            <View style={[styles.group, { borderColor: theme.border }]}>
              <ListRow
                title="Add card"
                icon="add-circle-outline"
                onPress={() => go('/pay/add-card')}
                divider={false}
              />
            </View>
          </>
        )}

        <Text style={[type.caption, { color: theme.textMuted }]}>
          Your CVV is encrypted and only available for autofill on this device. You can turn off
          autofill, manage your stored CVVs and change additional autofill settings any time in
          Browser settings.
        </Text>

        <View style={styles.actions}>
          <Button label="Add card" onPress={() => go('/pay/add-card')} />
          <Button
            label="Autofill settings"
            variant="secondary"
            onPress={() => go('/pay/autofill-settings')}
          />
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: SPACE.lg, gap: SPACE.md, flex: 1 },
  empty: { alignItems: 'center', gap: SPACE.sm, paddingVertical: SPACE.xxl },
  card: { gap: SPACE.xxs },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  brand: { borderRadius: 6, paddingHorizontal: SPACE.sm, paddingVertical: SPACE.xxs },
  group: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, overflow: 'hidden' },
  actions: { flexDirection: 'row', gap: SPACE.sm, marginTop: SPACE.sm, flexWrap: 'wrap' },
});
