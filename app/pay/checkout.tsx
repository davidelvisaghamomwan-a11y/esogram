/**
 * Checkout — /pay/checkout
 *
 * The spec's Checkout WebView, drawn in-app because no web view module is
 * installed. Order summary, card row, the "Checkout provided by Esogram"
 * footer and the spec's three error states (no network, page unavailable,
 * page can't be loaded). "Pay" is a stub: it shows the CVV step, then success.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader } from '@/components/ui/AppHeader';
import { Button } from '@/components/ui/Button';
import { Sheet, SheetRow } from '@/components/ui/Sheet';
import { SPACE } from '@/lib/design';
import { payRepo, type SavedCard } from '@/lib/spec/repository';
import type { OrderItem } from '@/lib/spec/fixtures';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';
import { go } from '@/utils/navigation';

type Phase = 'loading' | 'ready' | 'offline' | 'unavailable' | 'failed' | 'paid';

export default function CheckoutScreen() {
  const theme = useTheme();
  const [phase, setPhase] = useState<Phase>('loading');
  const [order, setOrder] = useState<{ merchant: string; items: OrderItem[]; total: number } | null>(null);
  const [card, setCard] = useState<SavedCard | null>(null);
  const [menu, setMenu] = useState(false);
  const [note, setNote] = useState('');

  useEffect(() => {
    let alive = true;
    Promise.all([payRepo.order(), payRepo.listCards()]).then(([nextOrder, cards]) => {
      if (!alive) return;
      setOrder(nextOrder);
      if (cards.status === 'ok') setCard(cards.data[0] ?? null);
      setPhase('ready');
    });
    return () => {
      alive = false;
    };
  }, []);

  const retry = () => {
    setPhase('loading');
    setTimeout(() => setPhase('ready'), 700);
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['bottom']}>
      <AppHeader
        title={order?.merchant ?? 'Checkout'}
        subtitle="Checkout"
        actions={[
          { icon: 'ellipsis-horizontal', label: 'More options', onPress: () => setMenu(true) },
          { icon: 'close', label: 'Close browser', onPress: () => go('/pay/methods') },
        ]}
      />

      {phase === 'loading' ? (
        <View style={styles.center}>
          <ActivityIndicator color={theme.accent} />
          <Text style={[type.caption, { color: theme.textMuted }]}>Loading…</Text>
        </View>
      ) : phase === 'offline' ? (
        <ErrorState
          icon="cloud-offline-outline"
          title="No network connection"
          body="Check your device's network connection and try again."
          button="Try again"
          onPress={retry}
        />
      ) : phase === 'unavailable' ? (
        <ErrorState
          icon="alert-circle-outline"
          title="Page isn't available right now"
          body="This may be because of a technical error that we're working to get fixed. Try reloading this page."
          button="Refresh"
          onPress={retry}
        />
      ) : phase === 'failed' ? (
        <ErrorState
          icon="warning-outline"
          title="Page can't be loaded"
          button="Refresh"
          onPress={retry}
        />
      ) : phase === 'paid' ? (
        <View style={styles.center}>
          <Ionicons name="checkmark-circle" size={56} color={theme.success} />
          <Text style={[type.h2, { color: theme.text }]}>Order placed</Text>
          <Text style={[type.body, { color: theme.textMuted, textAlign: 'center' }]}>
            {`${order?.merchant ?? 'The store'} will send a receipt to your email.`}
          </Text>
          <Button label="Done" onPress={() => go('/pay/methods')} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={[type.h2, { color: theme.text }]}>Order summary</Text>
          {(order?.items ?? []).map((item) => (
            <View key={item.name} style={styles.item}>
              <Image source={{ uri: item.image }} style={styles.thumb} />
              <View style={styles.itemBody}>
                <Text style={[type.label, { color: theme.text }]}>{item.name}</Text>
                <Text style={[type.caption, { color: theme.textMuted }]}>${item.price.toFixed(2)}</Text>
              </View>
            </View>
          ))}

          <View style={[styles.divider, { backgroundColor: theme.border }]} />

          <View style={styles.totalRow}>
            <Text style={[type.bodyStrong, { color: theme.text }]}>Total</Text>
            <Text style={[type.bodyStrong, { color: theme.text }]}>
              ${(order?.total ?? 0).toFixed(2)}
            </Text>
          </View>

          <Pressable
            onPress={() => go('/pay/methods')}
            style={[styles.cardRow, { borderColor: theme.border, backgroundColor: theme.surface }]}
            accessibilityRole="button"
            accessibilityLabel="Change payment method">
            <Ionicons name="card-outline" size={20} color={theme.text} />
            <View style={styles.itemBody}>
              <Text style={[type.label, { color: theme.text }]}>
                {card ? `${card.brand} ••• ${card.last4}` : 'Add a card'}
              </Text>
              <Text style={[type.caption, { color: theme.textMuted }]}>
                {card ? `Expires ${card.expiry}` : 'No card saved'}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
          </Pressable>

          <Button
            label="Confirm and pay"
            onPress={() => go('/pay/confirm?next=/pay/checkout&paid=1')}
            disabled={!card}
            fullWidth
          />
          <Button
            label="Show error states"
            variant="ghost"
            onPress={() => setPhase('offline')}
            fullWidth
          />
          <Text style={[type.caption, { color: theme.textMuted, textAlign: 'center' }]}>
            Checkout provided by Esogram.
          </Text>
        </ScrollView>
      )}

      <Sheet visible={menu} onClose={() => setMenu(false)} title="More options">
        <SheetRow label="Share" icon="share-outline" onPress={() => setNote('Link copied')} />
        <SheetRow label="Report website" icon="flag-outline" onPress={() => setMenu(false)} />
        <SheetRow
          label="View in reader mode"
          icon="reader-outline"
          onPress={() => {
            setMenu(false);
            setNote('Viewing in reader mode');
          }}
        />
        <SheetRow
          label="Translate to English"
          icon="language-outline"
          onPress={() => {
            setMenu(false);
            setNote('Web page translated — Spanish to English');
          }}
        />
      </Sheet>

      {note ? (
        <Pressable onPress={() => setNote('')} style={[styles.toast, { backgroundColor: theme.text }]}>
          <Text style={[type.caption, { color: theme.background }]}>{note}</Text>
        </Pressable>
      ) : null}
    </SafeAreaView>
  );
}

function ErrorState({
  icon,
  title,
  body,
  button,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  body?: string;
  button: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <View style={styles.center}>
      <Ionicons name={icon} size={40} color={theme.textMuted} />
      <Text style={[type.h3, { color: theme.text, textAlign: 'center' }]}>{title}</Text>
      {body ? (
        <Text style={[type.body, { color: theme.textMuted, textAlign: 'center' }]}>{body}</Text>
      ) : null}
      <Button label={button} variant="secondary" onPress={onPress} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: SPACE.md, padding: SPACE.xxl },
  content: { padding: SPACE.lg, gap: SPACE.md },
  item: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md },
  thumb: { width: 56, height: 56, borderRadius: 8, backgroundColor: '#EFEFEF' },
  itemBody: { flex: 1, gap: SPACE.xxs },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: SPACE.xs },
  totalRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    padding: SPACE.md,
  },
  toast: {
    position: 'absolute',
    bottom: SPACE.xxxl,
    alignSelf: 'center',
    borderRadius: 20,
    paddingHorizontal: SPACE.lg,
    paddingVertical: SPACE.sm,
  },
});
