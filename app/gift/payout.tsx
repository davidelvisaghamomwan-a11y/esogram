/**
 * Payout Method — /gift/payout
 *
 * Where the money from gifts goes. Two choices: a bank account or PayPal. The
 * bank form asks for the holder name, the account number, the routing number
 * (or IBAN and BIC outside the United States) and the country.
 *
 * Security: the account number is hidden as it is typed, and only the last four
 * digits are kept (`earningsStore`). The full number would go to the payout
 * provider; nothing here writes it to the device or to the Worker.
 *
 * Billing is not connected in this build: Save checks the form, waits two
 * seconds like the provider call, then stores the last four digits and the
 * country. A provider would verify the account first and answer with a token.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useEarningsStore, type PayoutMethod } from '@/store/earningsStore';
import { goBack } from '@/utils/navigation';

type Kind = 'bank' | 'paypal';

/** Countries the form knows, and the details each one needs. */
const COUNTRIES: { name: string; iban: boolean }[] = [
  { name: 'United States', iban: false },
  { name: 'Canada', iban: false },
  { name: 'United Kingdom', iban: true },
  { name: 'Italy', iban: true },
  { name: 'Germany', iban: true },
  { name: 'France', iban: true },
  { name: 'Spain', iban: true },
  { name: 'Netherlands', iban: true },
  { name: 'Ireland', iban: true },
  { name: 'Portugal', iban: true },
  { name: 'Belgium', iban: true },
  { name: 'Austria', iban: true },
  { name: 'Nigeria', iban: false },
  { name: 'India', iban: false },
  { name: 'Australia', iban: false },
];

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export default function PayoutMethodScreen() {
  const theme = useTheme();
  const { safeBottom, contentMax } = useLayout();
  const current = useEarningsStore((state) => state.payoutMethod);
  const setPayoutMethod = useEarningsStore((state) => state.setPayoutMethod);

  const [kind, setKind] = useState<Kind>(current?.kind ?? 'bank');
  const [country, setCountry] = useState(
    current?.country && COUNTRIES.some((row) => row.name === current.country)
      ? current.country
      : 'United States'
  );
  const [countryOpen, setCountryOpen] = useState(false);

  const [holder, setHolder] = useState('');
  const [account, setAccount] = useState('');
  const [routing, setRouting] = useState('');
  const [iban, setIban] = useState('');
  const [bic, setBic] = useState('');
  const [email, setEmail] = useState(current?.paypalEmail ?? '');

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState('');

  const needsIban = useMemo(
    () => COUNTRIES.find((row) => row.name === country)?.iban ?? false,
    [country]
  );

  const validate = () => {
    const next: Record<string, string> = {};
    if (kind === 'bank') {
      const words = holder.trim().split(/\s+/).filter(Boolean);
      if (holder.trim().length <= 3 || words.length < 2) {
        next.holder = 'Please enter full name';
      }
      const digits = account.replace(/\D/g, '');
      if (/[^\d\s]/.test(account) || digits.length < 8 || digits.length > 17) {
        next.account = 'Invalid account number';
      }
      if (!needsIban) {
        if (!/^\d{9}$/.test(routing.trim())) next.routing = 'Enter a 9-digit routing number';
      } else {
        const clean = iban.replace(/\s/g, '').toUpperCase();
        if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(clean)) {
          next.iban = 'Enter a valid IBAN';
        }
        const cleanBic = bic.replace(/\s/g, '').toUpperCase();
        if (!/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(cleanBic)) {
          next.bic = 'Enter a valid BIC';
        }
      }
    } else if (!EMAIL.test(email.trim())) {
      next.email = 'Enter a valid email address';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const save = async () => {
    setFailed('');
    if (!validate()) return;
    setSaving(true);
    // The payout provider is called here; the app shows the wait while the
    // account is checked. Only the last four digits come back.
    await new Promise((resolve) => setTimeout(resolve, 2000));
    setSaving(false);

    let method: PayoutMethod;
    if (kind === 'bank') {
      // The reference refuses one bad case so the error state is reachable:
      // an account number that is all zeros cannot be verified.
      const digits = account.replace(/\D/g, '');
      if (/^0+$/.test(digits)) {
        setFailed('Please check your bank details and try again.');
        return;
      }
      method = {
        kind: 'bank',
        label: 'Bank account',
        last4: digits.slice(-4),
        country,
      };
    } else {
      method = { kind: 'paypal', label: 'PayPal', paypalEmail: email.trim() };
    }
    setPayoutMethod(method);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    goBack('/gift/earnings');
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable
          onPress={() => goBack('/gift/earnings')}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Payout Method</Text>
        <View style={styles.iconButton} />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.body,
          { paddingBottom: safeBottom + 24, maxWidth: contentMax, alignSelf: 'center' },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        <Text style={[styles.lead, { color: theme.textMuted }]}>Select payout method</Text>

        <Pressable
          onPress={() => setKind('bank')}
          accessibilityRole="radio"
          accessibilityState={{ selected: kind === 'bank' }}
          accessibilityLabel="Bank Account"
          style={[
            styles.card,
            { backgroundColor: theme.surface, borderColor: kind === 'bank' ? theme.accent : theme.border },
          ]}>
          <View style={[styles.cardIcon, { backgroundColor: theme.accent }]}>
            <Ionicons name="business" size={20} color={theme.onAccent} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[styles.cardTitle, { color: theme.text }]}>Bank Account</Text>
            <Text style={[styles.cardText, { color: theme.textMuted }]}>
              Receive payouts directly to your bank account
            </Text>
          </View>
          <View
            style={[
              styles.check,
              {
                backgroundColor: kind === 'bank' ? theme.accent : 'transparent',
                borderColor: kind === 'bank' ? theme.accent : theme.border,
              },
            ]}>
            {kind === 'bank' ? (
              <Ionicons name="checkmark" size={15} color={theme.onAccent} />
            ) : null}
          </View>
        </Pressable>

        <Pressable
          onPress={() => setKind('paypal')}
          accessibilityRole="radio"
          accessibilityState={{ selected: kind === 'paypal' }}
          accessibilityLabel="PayPal"
          style={[
            styles.card,
            { backgroundColor: theme.surface, borderColor: kind === 'paypal' ? theme.accent : theme.border },
          ]}>
          <View style={[styles.cardIcon, { backgroundColor: theme.background }]}>
            <Ionicons name="logo-paypal" size={20} color={theme.accent} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[styles.cardTitle, { color: theme.text }]}>PayPal</Text>
            <Text style={[styles.cardText, { color: theme.textMuted }]}>
              Receive payouts to your PayPal account
            </Text>
          </View>
          <View
            style={[
              styles.check,
              {
                backgroundColor: kind === 'paypal' ? theme.accent : 'transparent',
                borderColor: kind === 'paypal' ? theme.accent : theme.border,
              },
            ]}>
            {kind === 'paypal' ? (
              <Ionicons name="checkmark" size={15} color={theme.onAccent} />
            ) : null}
          </View>
        </Pressable>

        {kind === 'bank' ? (
          <View>
            <Text style={[styles.section, { color: theme.text }]}>Bank Account Details</Text>

            <Field
              label="Account Holder Name"
              placeholder="Jordan Taylor"
              value={holder}
              onChange={(text) => {
                setHolder(text);
                setErrors((prev) => ({ ...prev, holder: '' }));
              }}
              error={errors.holder}
              autoCapitalize="words"
            />

            <Field
              label="Account Number"
              placeholder="•••• •••• •••• 4821"
              value={account}
              onChange={(text) => {
                setAccount(text.replace(/[^\d\s]/g, ''));
                setErrors((prev) => ({ ...prev, account: '' }));
              }}
              error={errors.account}
              keyboardType="number-pad"
              secureTextEntry
            />

            {needsIban ? (
              <>
                <Field
                  label="IBAN"
                  placeholder="IT60 X054 2811 1010 0000 0123 456"
                  value={iban}
                  onChange={(text) => {
                    setIban(text);
                    setErrors((prev) => ({ ...prev, iban: '' }));
                  }}
                  error={errors.iban}
                  autoCapitalize="characters"
                />
                <Field
                  label="BIC / SWIFT"
                  placeholder="UNCRITMM"
                  value={bic}
                  onChange={(text) => {
                    setBic(text);
                    setErrors((prev) => ({ ...prev, bic: '' }));
                  }}
                  error={errors.bic}
                  autoCapitalize="characters"
                />
              </>
            ) : (
              <Field
                label="Routing Number"
                placeholder="021000021"
                value={routing}
                onChange={(text) => {
                  setRouting(text.replace(/\D/g, '').slice(0, 9));
                  setErrors((prev) => ({ ...prev, routing: '' }));
                }}
                error={errors.routing}
                keyboardType="number-pad"
              />
            )}

            <Text style={[styles.label, { color: theme.textMuted }]}>Country</Text>
            <Pressable
              onPress={() => setCountryOpen(true)}
              accessibilityRole="button"
              accessibilityLabel={`Country, ${country}`}
              style={[styles.input, styles.select, { backgroundColor: theme.background, borderColor: theme.border }]}>
              <Text style={[styles.inputText, { color: theme.text }]}>{country}</Text>
              <Ionicons name="chevron-down" size={18} color={theme.text} />
            </Pressable>

            <View style={styles.infoRow}>
              <Ionicons name="information-circle-outline" size={14} color={theme.textMuted} />
              <Text style={[styles.infoText, { color: theme.textMuted }]}>
                Bank transfers usually take 1–3 business days. Your details are encrypted and
                secure.
              </Text>
            </View>
          </View>
        ) : (
          <View>
            <Text style={[styles.section, { color: theme.text }]}>PayPal Details</Text>
            <Field
              label="PayPal Email"
              placeholder="you@example.com"
              value={email}
              onChange={(text) => {
                setEmail(text);
                setErrors((prev) => ({ ...prev, email: '' }));
              }}
              error={errors.email}
              keyboardType="email-address"
              autoCapitalize="none"
            />
            <View style={styles.infoRow}>
              <Ionicons name="information-circle-outline" size={14} color={theme.textMuted} />
              <Text style={[styles.infoText, { color: theme.textMuted }]}>
                PayPal payouts usually arrive in 1 business day. We only keep the email, never a
                password.
              </Text>
            </View>
          </View>
        )}

        {failed ? <Text style={[styles.failed, { color: theme.danger }]}>{failed}</Text> : null}
      </ScrollView>

      <View style={[styles.footer, { borderTopColor: theme.border, backgroundColor: theme.background }]}>
        <Pressable
          onPress={() => void save()}
          disabled={saving}
          accessibilityRole="button"
          accessibilityLabel="Save payout method"
          style={[
            styles.saveButton,
            { backgroundColor: theme.accent, opacity: saving ? 0.8 : 1 },
          ]}>
          {saving ? (
            <ActivityIndicator color={theme.onAccent} />
          ) : (
            <Text style={[styles.saveText, { color: theme.onAccent }]}>Save</Text>
          )}
        </Pressable>
      </View>

      {/* Country list */}
      <Modal
        visible={countryOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setCountryOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setCountryOpen(false)} />
        <View style={[styles.sheet, { backgroundColor: theme.background, paddingBottom: safeBottom + 12 }]}>
          <Text style={[styles.sheetTitle, { color: theme.text }]}>Country</Text>
          <ScrollView style={{ maxHeight: 420 }}>
            {COUNTRIES.map((row) => (
              <Pressable
                key={row.name}
                onPress={() => {
                  setCountry(row.name);
                  setCountryOpen(false);
                  setErrors({});
                }}
                accessibilityRole="button"
                accessibilityLabel={row.name}
                style={[styles.countryRow, { borderBottomColor: theme.border }]}>
                <Text style={[styles.countryText, { color: theme.text }]}>{row.name}</Text>
                {country === row.name ? (
                  <Ionicons name="checkmark" size={18} color={theme.accent} />
                ) : null}
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  error,
  secureTextEntry,
  keyboardType,
  autoCapitalize,
}: {
  label: string;
  value: string;
  onChange: (text: string) => void;
  placeholder: string;
  error?: string;
  secureTextEntry?: boolean;
  keyboardType?: 'default' | 'number-pad' | 'email-address';
  autoCapitalize?: 'none' | 'words' | 'characters' | 'sentences';
}) {
  const theme = useTheme();
  return (
    <View style={{ marginTop: 12 }}>
      <Text style={[styles.label, { color: theme.textMuted }]}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={theme.textMuted}
        secureTextEntry={secureTextEntry}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        autoCorrect={false}
        accessibilityLabel={label}
        style={[
          styles.input,
          styles.inputText,
          {
            color: theme.text,
            backgroundColor: theme.background,
            borderColor: error ? theme.danger : theme.border,
          },
        ]}
      />
      {error ? <Text style={[styles.fieldError, { color: theme.danger }]}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontSize: 22, fontWeight: '700' },
  body: { paddingHorizontal: 16, paddingTop: 16, width: '100%' },

  lead: { fontSize: 14 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    marginTop: 12,
  },
  cardIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: { fontSize: 18, fontWeight: '700' },
  cardText: { fontSize: 13, marginTop: 2, lineHeight: 18 },
  check: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },

  section: { fontSize: 20, fontWeight: '700', marginTop: 22 },
  label: { fontSize: 13, marginTop: 12, fontWeight: '500' },
  input: {
    marginTop: 6,
    height: 50,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 16,
  },
  inputText: { fontSize: 16 },
  select: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  fieldError: { fontSize: 12, marginTop: 4 },
  infoRow: { flexDirection: 'row', gap: 6, marginTop: 16, alignItems: 'flex-start' },
  infoText: { flex: 1, fontSize: 12, lineHeight: 17 },
  failed: { fontSize: 13, marginTop: 14 },

  footer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 12,
  },
  saveButton: {
    height: 54,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveText: { fontSize: 18, fontWeight: '700' },

  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: { borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16 },
  sheetTitle: { fontSize: 18, fontWeight: '700', marginBottom: 6 },
  countryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  countryText: { fontSize: 15 },
});
