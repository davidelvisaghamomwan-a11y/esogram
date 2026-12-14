/**
 * Shipping & fulfillment — /pay/shipping
 *
 * Three options from the spec: Priority USPS, Overnight FedEx and in-store
 * pickup. The first is selected on open. Continue is on only with a choice.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader } from '@/components/ui/AppHeader';
import { Badge } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { SPACE } from '@/lib/design';
import { payRepo } from '@/lib/spec/repository';
import type { ShippingOption } from '@/lib/spec/fixtures';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';
import { go } from '@/utils/navigation';

const money = (value: number) => (value === 0 ? 'Free' : `$${value.toFixed(2)}`);

export default function ShippingScreen() {
  const theme = useTheme();
  const [options, setOptions] = useState<ShippingOption[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    payRepo.shippingOptions().then((rows) => {
      setOptions(rows);
      setSelected(rows[0]?.id ?? null);
    });
  }, []);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['bottom']}>
      <AppHeader title="Shipping" />
      <View style={styles.content}>
        {options === null ? (
          <View style={styles.loading}>
            <ActivityIndicator color={theme.accent} />
          </View>
        ) : (
          options.map((option) => {
            const active = selected === option.id;
            return (
              <Pressable
                key={option.id}
                onPress={() => setSelected(option.id)}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`${option.label}, ${money(option.price)}, ${option.detail}`}
                style={[
                  styles.option,
                  {
                    borderColor: active ? theme.accent : theme.border,
                    borderWidth: active ? 2 : StyleSheet.hairlineWidth,
                    backgroundColor: theme.surface,
                  },
                ]}>
                <View style={styles.optionTop}>
                  <Ionicons
                    name={active ? 'radio-button-on' : 'radio-button-off'}
                    size={22}
                    color={active ? theme.accent : theme.textMuted}
                  />
                  <View style={styles.optionBody}>
                    <Text style={[type.bodyStrong, { color: theme.text }]}>{option.label}</Text>
                    <Text style={[type.caption, { color: theme.textMuted }]}>{option.detail}</Text>
                    {option.pickup ? (
                      <View style={styles.pickup}>
                        <Text style={[type.caption, { color: theme.textMuted }]}>
                          {option.pickup.address}
                        </Text>
                        <View style={styles.pickupRow}>
                          <Badge label={option.pickup.stock} tone="success" />
                          <Text style={[type.caption, { color: theme.textMuted }]}>
                            {option.pickup.distance} away
                          </Text>
                        </View>
                      </View>
                    ) : null}
                  </View>
                  <Text style={[type.bodyStrong, { color: theme.text }]}>{money(option.price)}</Text>
                </View>
              </Pressable>
            );
          })
        )}

        <View style={styles.footer}>
          <Button
            label="Continue"
            onPress={() => go('/pay/checkout')}
            disabled={!selected}
            fullWidth
          />
          <Text style={[type.caption, { color: theme.textMuted, textAlign: 'center' }]}>
            Checkout provided by Esogram.
          </Text>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: SPACE.lg, gap: SPACE.md, flex: 1 },
  loading: { paddingVertical: SPACE.huge, alignItems: 'center' },
  option: { borderRadius: 12, padding: SPACE.md },
  optionTop: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACE.md },
  optionBody: { flex: 1, gap: SPACE.xxs },
  pickup: { gap: SPACE.xs, marginTop: SPACE.xs },
  pickupRow: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm },
  footer: { marginTop: 'auto', gap: SPACE.sm },
});
