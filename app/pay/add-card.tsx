/**
 * Add card — /pay/add-card
 *
 * The spec's add-card form: number, expiry, CVV, a saved-CVV switch, and a
 * billing block that opens when "Billing address same as shipping" is off.
 * Every field checks on Save and shows the spec's exact message under itself.
 * The card is handed to `payRepo.saveCard`, which keeps only the last four.
 */
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader } from '@/components/ui/AppHeader';
import { Button } from '@/components/ui/Button';
import { Sheet, SheetRow } from '@/components/ui/Sheet';
import { TextField } from '@/components/ui/TextField';
import { SPACE } from '@/lib/design';
import { payRepo } from '@/lib/spec/repository';
import {
  US_STATES,
  canSaveCard,
  formatCardNumber,
  formatExpiry,
  validateBilling,
  validateCard,
  type CardErrors,
  type CardForm,
} from '@/lib/spec/payValidation';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';
import { goBack } from '@/utils/navigation';

const EMPTY: CardForm = {
  number: '',
  expiry: '',
  cvv: '',
  holder: '',
  email: '',
  phone: '',
  street: '',
  unit: '',
  city: '',
  state: '',
  zip: '',
  country: 'United States',
};

export default function AddCardScreen() {
  const theme = useTheme();
  const router = useRouter();
  const [form, setForm] = useState<CardForm>(EMPTY);
  const [errors, setErrors] = useState<CardErrors>({});
  const [saveCvv, setSaveCvv] = useState(false);
  const [billingOpen, setBillingOpen] = useState(false);
  const [statePicker, setStatePicker] = useState(false);
  const [saving, setSaving] = useState(false);

  const set = (key: keyof CardForm, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) setErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  const save = async () => {
    const next = { ...validateCard(form), ...(billingOpen ? validateBilling(form) : {}) };
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    setSaving(true);
    const result = await payRepo.saveCard(form, billingOpen);
    setSaving(false);
    if (result.status === 'error') {
      setErrors({ number: result.message });
      return;
    }
    if (router.canGoBack()) router.back();
    else router.replace('/pay/methods' as never);
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['bottom']}>
      <AppHeader title="Add card" />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <TextField
          label="Card Number"
          placeholder="Card Number"
          value={form.number}
          onChangeText={(value) => set('number', formatCardNumber(value))}
          keyboardType="number-pad"
          maxLength={23}
          error={errors.number}
          icon="card-outline"
        />

        <View style={styles.row}>
          <View style={styles.half}>
            <TextField
              label="Expiration Date"
              placeholder="MM/YY"
              value={form.expiry}
              onChangeText={(value) => set('expiry', formatExpiry(value))}
              keyboardType="number-pad"
              maxLength={5}
              error={errors.expiry}
            />
          </View>
          <View style={styles.half}>
            <TextField
              label="CVV"
              placeholder="Security code"
              value={form.cvv}
              onChangeText={(value) => set('cvv', value.replace(/\D/g, '').slice(0, 4))}
              keyboardType="number-pad"
              secureTextEntry
              maxLength={4}
              error={errors.cvv}
            />
          </View>
        </View>

        <TextField
          label="Name on card"
          placeholder="Sarah Johnson"
          value={form.holder}
          onChangeText={(value) => set('holder', value)}
          autoCapitalize="words"
          error={errors.holder}
        />

        <View style={styles.row}>
          <View style={styles.half}>
            <TextField
              label="Email"
              placeholder="you@email.com"
              value={form.email}
              onChangeText={(value) => set('email', value)}
              keyboardType="email-address"
              autoCapitalize="none"
              error={errors.email}
            />
          </View>
          <View style={styles.half}>
            <TextField
              label="Phone"
              placeholder="Phone"
              value={form.phone}
              onChangeText={(value) => set('phone', value)}
              keyboardType="phone-pad"
              error={errors.phone}
            />
          </View>
        </View>

        <View style={[styles.toggleRow, { borderColor: theme.border }]}>
          <View style={styles.toggleBody}>
            <Text style={[type.label, { color: theme.text }]}>Save CVV for future use.</Text>
            <Text style={[type.caption, { color: theme.textMuted }]}>
              Encrypted and only available on this device.
            </Text>
          </View>
          <Switch
            value={saveCvv}
            onValueChange={setSaveCvv}
            accessibilityLabel="Save CVV for future use"
            trackColor={{ true: theme.accent, false: theme.border }}
            thumbColor="#FFFFFF"
          />
        </View>

        <Pressable
          onPress={() => setBillingOpen((open) => !open)}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: billingOpen }}
          accessibilityLabel="Billing address same as shipping"
          style={styles.checkRow}>
          <Ionicons
            name={billingOpen ? 'square-outline' : 'checkbox'}
            size={22}
            color={billingOpen ? theme.textMuted : theme.accent}
          />
          <Text style={[type.body, { color: theme.text }]}>Billing address same as shipping</Text>
        </Pressable>

        {billingOpen ? (
          <View style={styles.billing}>
            <TextField
              label="Street address"
              placeholder="Street address"
              value={form.street}
              onChangeText={(value) => set('street', value)}
              error={errors.street}
            />
            <TextField
              label="Apt/ste"
              placeholder="Apt/ste (optional)"
              value={form.unit}
              onChangeText={(value) => set('unit', value)}
            />
            <View style={styles.row}>
              <View style={styles.half}>
                <TextField
                  label="City"
                  placeholder="City"
                  value={form.city}
                  onChangeText={(value) => set('city', value)}
                  error={errors.city}
                />
              </View>
              <View style={styles.half}>
                <TextField
                  label="ZIP"
                  placeholder="Postal code"
                  value={form.zip}
                  onChangeText={(value) => set('zip', value)}
                  keyboardType="number-pad"
                  maxLength={10}
                  error={errors.zip}
                />
              </View>
            </View>
            <Pressable
              onPress={() => setStatePicker(true)}
              accessibilityRole="button"
              accessibilityLabel="State"
              style={[styles.stateField, { borderColor: errors.state ? theme.danger : theme.border }]}>
              <Text style={[type.label, { color: theme.textMuted }]}>State</Text>
              <View style={styles.stateValue}>
                <Text style={[type.body, { color: form.state ? theme.text : theme.textMuted }]}>
                  {form.state || 'State'}
                </Text>
                <Ionicons name="chevron-down" size={18} color={theme.textMuted} />
              </View>
            </Pressable>
            {errors.state ? (
              <Text style={[type.caption, { color: theme.danger }]}>{errors.state}</Text>
            ) : null}
            <TextField
              label="Country"
              placeholder="Country"
              value={form.country}
              onChangeText={(value) => set('country', value)}
              error={errors.country}
            />
          </View>
        ) : null}

        <Text style={[type.caption, { color: theme.textMuted }]}>
          By tapping Save, this information, including your CVV, will be saved and synced with
          Esogram Pay, where it can be managed.{' '}
          <Text
            style={{ color: theme.accent }}
            onPress={() => void Linking.openURL('https://esogram.com/help/terms')}>
            Terms
          </Text>{' '}
          and{' '}
          <Text
            style={{ color: theme.accent }}
            onPress={() => void Linking.openURL('https://esogram.com/help/guidelines')}>
            Policies
          </Text>{' '}
          apply.
        </Text>

        <Button
          label="Save"
          onPress={() => void save()}
          loading={saving}
          disabled={!canSaveCard(form, billingOpen)}
          fullWidth
        />
        <Button label="Cancel" onPress={() => goBack('/pay/methods')} variant="ghost" fullWidth />
      </ScrollView>

      <Sheet visible={statePicker} onClose={() => setStatePicker(false)} title="State" tall>
        {US_STATES.map((name) => (
          <SheetRow
            key={name}
            label={name}
            selected={form.state === name}
            onPress={() => {
              set('state', name);
              setStatePicker(false);
            }}
          />
        ))}
      </Sheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: SPACE.lg, gap: SPACE.md, paddingBottom: SPACE.giant },
  row: { flexDirection: 'row', gap: SPACE.md },
  half: { flex: 1 },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    padding: SPACE.md,
  },
  toggleBody: { flex: 1, gap: SPACE.xxs },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm, minHeight: SPACE.giant },
  billing: { gap: SPACE.md },
  stateField: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    paddingHorizontal: SPACE.md,
    paddingVertical: SPACE.sm,
    gap: SPACE.xxs,
  },
  stateValue: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
