/**
 * Autofill offer — /pay/autofill
 *
 * The spec's "Autofill with saved info?" sheet as a screen: the saved card,
 * the two actions and the "Enter information manually" link. The sheet is also
 * used inline from the checkout in a real flow; this route is the deep link.
 */
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader } from '@/components/ui/AppHeader';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { SPACE } from '@/lib/design';
import { useNotice } from '@/components/profile/ui';
import { Notice } from '@/components/profile/ui';
import { payRepo, type SavedCard } from '@/lib/spec/repository';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';
import { goBack } from '@/utils/navigation';

const SAVED = {
  name: 'Sarah Johnson',
  address: '123 Main Street, San Francisco, CA 94105',
};

export default function AutofillOfferScreen() {
  const theme = useTheme();
  const router = useRouter();
  const [card, setCard] = useState<SavedCard | null>(null);
  const [open, setOpen] = useState(true);
  const { notice, show } = useNotice();

  useEffect(() => {
    payRepo.listCards().then((result) => {
      if (result.status === 'ok') setCard(result.data[0] ?? null);
    });
  }, []);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['bottom']}>
      <AppHeader title="Autofill" />
      <View style={styles.content}>
        <Card style={styles.preview}>
          <Text style={[type.label, { color: theme.textMuted }]}>{SAVED.name}</Text>
          <Text style={[type.body, { color: theme.text }]}>{SAVED.address}</Text>
          {card ? (
            <Text style={[type.body, { color: theme.text }]}>
              {`${card.brand} ••• ${card.last4} — Expires ${card.expiry}`}
            </Text>
          ) : null}
        </Card>
        <Button label="Open the sheet" onPress={() => setOpen(true)} />
      </View>

      <Sheet
        visible={open}
        onClose={() => {
          setOpen(false);
          goBack('/pay/checkout');
        }}
        title="Autofill with saved info?"
        description="Turn on autofill and use your saved info to complete this form.">
        <View style={[styles.cardRow, { borderColor: theme.border }]}>
          <Text style={[type.bodyStrong, { color: theme.text }]}>
            {card ? `${card.brand} ••• ${card.last4}` : 'Visa ••• 4242'}
          </Text>
          <Text style={[type.caption, { color: theme.textMuted }]}>
            {card ? `Expires ${card.expiry}` : 'Expires 08/27'}
          </Text>
        </View>
        <Button
          label="Autofill"
          onPress={() => {
            setOpen(false);
            show('Form filled with saved info');
            setTimeout(() => (router.canGoBack() ? router.back() : null), 700);
          }}
          fullWidth
        />
        <Button
          label="Not now"
          variant="secondary"
          onPress={() => {
            setOpen(false);
            goBack('/pay/checkout');
          }}
          fullWidth
        />
        <Button
          label="Enter information manually"
          variant="ghost"
          onPress={() => {
            setOpen(false);
            goBack('/pay/checkout');
          }}
          fullWidth
        />
        <Text style={[type.caption, { color: theme.textMuted, paddingTop: SPACE.sm }]}>
          Manage the contact and payment information that you save with Esogram Pay in Accounts
          Center.
        </Text>
      </Sheet>

      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: SPACE.lg, gap: SPACE.md },
  preview: { gap: SPACE.xs },
  cardRow: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    padding: SPACE.md,
    marginBottom: SPACE.md,
    gap: SPACE.xxs,
  },
});
