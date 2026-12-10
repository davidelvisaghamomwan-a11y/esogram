/**
 * Subscribe to Meta Verified — /settings/verified/subscribe
 *
 * Deep link: instaclone://settings/verified/subscribe
 *
 * Two plans, three ways to pay, one button. The card form only appears when
 * Card is selected; PayPal and Apple Pay take no fields here.
 *
 * Subscribe calls `verifiedStore.subscribe`, which sets the blue tick at once,
 * adds a receipt and fires POST /verified/subscribe. The toast says
 * "You're Verified!" and the screen moves to /settings/verified/status, where
 * the plan, the next charge and the cancel button live.
 *
 * A yearly plan is 12 × $11.99 = $143.88 at the monthly price, so $119.99
 * saves 17%.
 */
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useRef, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/lib/theme';
import {
  PAYMENT_METHODS,
  VERIFIED_PLANS,
  formatCardNumber,
  formatExpiry,
  isCardValid,
  lastFour,
  money,
  type PaymentMethodId,
  type VerifiedPlanId,
} from '@/lib/mockVerified';
import { useVerifiedStore } from '@/store/verifiedStore';
import { VerifiedBadge } from '@/components/verified/VerifiedBadge';
import {
  SectionLabel,
  VerifiedButton,
  VerifiedCard,
  VerifiedField,
  VerifiedNote,
  VerifiedScreen,
} from '@/components/verified/ui';
import { Notice, useNotice } from '@/components/profile/ui';
import { goReplace } from '@/utils/navigation';

const TERMS_URL = 'https://instaclone.app/terms';

export default function SubscribeVerifiedScreen() {
  const theme = useTheme();
  const subscribe = useVerifiedStore((state) => state.subscribe);
  const { notice, show } = useNotice();

  const [plan, setPlan] = useState<VerifiedPlanId>('monthly');
  const [method, setMethod] = useState<PaymentMethodId>('card');
  const [number, setNumber] = useState('');
  const [expiry, setExpiry] = useState('');
  const [cvc, setCvc] = useState('');
  const [name, setName] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const chosen = VERIFIED_PLANS.find((item) => item.id === plan) ?? VERIFIED_PLANS[0];

  const submit = async () => {
    const next: Record<string, string> = {};
    if (method === 'card' && !isCardValid({ number, expiry, cvc, name })) {
      const digits = number.replace(/\D/g, '');
      if (digits.length < 15 || digits.length > 16) next.number = 'Enter a 15 or 16 digit card number.';
      if (!/^\d{2}\/\d{2}$/.test(expiry)) next.expiry = 'Use MM/YY.';
      else {
        const month = Number(expiry.slice(0, 2));
        const year = 2000 + Number(expiry.slice(3));
        if (month < 1 || month > 12) next.expiry = 'Month must be 01 to 12.';
        else if (new Date(year, month, 1) <= new Date()) next.expiry = 'This card has expired.';
      }
      if (!/^\d{3,4}$/.test(cvc)) next.cvc = 'CVC is 3 or 4 digits.';
      if (name.trim().length < 3) next.name = 'Enter the name on the card.';
      setErrors(next);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      show('Check the card fields.');
      return;
    }
    setErrors({});
    setBusy(true);
    await subscribe(plan, method, method === 'card' ? lastFour(number) : undefined);
    setBusy(false);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    show("You're Verified!");
    // Let the toast land before the screen changes.
    timer.current = setTimeout(() => goReplace('/settings/verified/status'), 900);
  };

  return (
    <VerifiedScreen title="Subscribe" subtitle="Meta Verified">
      <View style={styles.headline}>
        <VerifiedBadge size={18} />
        <Text style={[styles.headlineText, { color: theme.text }]}>
          Pick a plan for the blue tick
        </Text>
      </View>

      <View style={styles.plans}>
        {VERIFIED_PLANS.map((option) => {
          const active = plan === option.id;
          return (
            <Pressable
              key={option.id}
              onPress={() => setPlan(option.id)}
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${option.label} plan, ${money(option.price)} per ${option.per}`}
              style={[
                styles.planCard,
                {
                  borderColor: active ? theme.accent : theme.border,
                  backgroundColor: active
                    ? theme.isDark
                      ? '#0B2335'
                      : '#F0F8FF'
                    : theme.surface,
                  borderWidth: active ? 2 : StyleSheet.hairlineWidth,
                },
              ]}>
              {option.saving ? (
                <View style={[styles.saving, { backgroundColor: theme.accent }]}>
                  <Text style={styles.savingText}>{option.saving}</Text>
                </View>
              ) : null}
              <View style={styles.planTop}>
                <Text style={[styles.planLabel, { color: theme.text }]}>{option.label}</Text>
                <Ionicons
                  name={active ? 'radio-button-on' : 'radio-button-off'}
                  size={20}
                  color={active ? theme.accent : theme.border}
                />
              </View>
              <Text style={[styles.planPrice, { color: theme.text }]}>{money(option.price)}</Text>
              <Text style={[styles.planPer, { color: theme.textMuted }]}>per {option.per}</Text>
              <Text style={[styles.planNote, { color: theme.textMuted }]}>{option.note}</Text>
            </Pressable>
          );
        })}
      </View>

      <SectionLabel>Payment</SectionLabel>
      <VerifiedCard style={styles.noPad}>
        {PAYMENT_METHODS.map((option, index) => {
          const active = method === option.id;
          return (
            <Pressable
              key={option.id}
              onPress={() => {
                setMethod(option.id);
                setErrors({});
              }}
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`Pay with ${option.label}`}
              style={[
                styles.methodRow,
                index === PAYMENT_METHODS.length - 1 ? null : { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border },
              ]}>
              <View style={[styles.methodIcon, { backgroundColor: theme.input }]}>
                <Ionicons
                  name={option.id === 'card' ? 'card-outline' : option.id === 'paypal' ? 'logo-paypal' : 'logo-apple'}
                  size={20}
                  color={theme.text}
                />
              </View>
              <View style={styles.methodBody}>
                <Text style={[styles.methodTitle, { color: theme.text }]}>{option.label}</Text>
                <Text style={[styles.methodText, { color: theme.textMuted }]}>{option.body}</Text>
              </View>
              <Ionicons
                name={active ? 'radio-button-on' : 'radio-button-off'}
                size={20}
                color={active ? theme.accent : theme.border}
              />
            </Pressable>
          );
        })}
      </VerifiedCard>

      {method === 'card' ? (
        <VerifiedCard style={styles.cardForm}>
          <VerifiedField
            label="Card number"
            value={number}
            onChangeText={(value) => {
              setNumber(formatCardNumber(value));
              setErrors((current) => ({ ...current, number: '' }));
            }}
            placeholder="1234 5678 9012 3456"
            keyboardType="number-pad"
            maxLength={19}
            error={errors.number}
          />
          <View style={styles.twoUp}>
            <View style={styles.grow}>
              <VerifiedField
                label="Expiry"
                value={expiry}
                onChangeText={(value) => {
                  setExpiry(formatExpiry(value));
                  setErrors((current) => ({ ...current, expiry: '' }));
                }}
                placeholder="MM/YY"
                keyboardType="number-pad"
                maxLength={5}
                error={errors.expiry}
              />
            </View>
            <View style={styles.grow}>
              <VerifiedField
                label="CVC"
                value={cvc}
                onChangeText={(value) => {
                  setCvc(value.replace(/\D/g, '').slice(0, 4));
                  setErrors((current) => ({ ...current, cvc: '' }));
                }}
                placeholder="123"
                keyboardType="number-pad"
                maxLength={4}
                error={errors.cvc}
              />
            </View>
          </View>
          <VerifiedField
            label="Name on card"
            value={name}
            onChangeText={(value) => {
              setName(value);
              setErrors((current) => ({ ...current, name: '' }));
            }}
            placeholder="Alex Rivera"
            autoCapitalize="words"
            error={errors.name}
          />
        </VerifiedCard>
      ) : (
        <VerifiedNote
          icon={method === 'paypal' ? 'logo-paypal' : 'logo-apple'}
          text={
            method === 'paypal'
              ? 'You will confirm the payment in PayPal. No card details are typed here.'
              : 'You will confirm with Face ID or your passcode before the charge.'
          }
        />
      )}

      <SectionLabel>Summary</SectionLabel>
      <VerifiedCard>
        <View style={styles.summaryRow}>
          <Text style={[styles.summaryLabel, { color: theme.textMuted }]}>
            Meta Verified · {chosen.label}
          </Text>
          <Text style={[styles.summaryValue, { color: theme.text }]}>{money(chosen.price)}</Text>
        </View>
        <View style={styles.summaryRow}>
          <Text style={[styles.summaryLabel, { color: theme.textMuted }]}>Due today</Text>
          <Text style={[styles.summaryValue, { color: theme.text }]}>{money(chosen.price)}</Text>
        </View>
        <Text style={[styles.summaryNote, { color: theme.textMuted }]}>
          Renews every {chosen.per} at {money(chosen.price)}. Cancel anytime in Meta Verified →
          Manage subscription.
        </Text>
      </VerifiedCard>

      <View style={styles.submit}>
        <VerifiedButton
          label={busy ? 'Processing…' : `Subscribe · ${money(chosen.price)}`}
          onPress={() => void submit()}
          disabled={busy}
        />
        <Text style={[styles.terms, { color: theme.textMuted }]}>
          By subscribing you agree to the{' '}
          <Text
            style={[styles.termsLink, { color: theme.accent }]}
            onPress={() => void Linking.openURL(TERMS_URL).catch(() => show('Could not open the terms.'))}>
            Terms of Use
          </Text>
          . Cancel anytime.
        </Text>
      </View>

      <VerifiedNote
        text="The blue tick appears on your profile as soon as the payment is confirmed."
        icon="checkmark-circle-outline"
      />

      <Notice message={notice} />
    </VerifiedScreen>
  );
}

const styles = StyleSheet.create({
  headline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingTop: 18,
  },
  headlineText: { fontSize: 15, fontWeight: '700' },
  plans: { flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingTop: 12 },
  planCard: {
    flex: 1,
    borderRadius: 14,
    padding: 14,
    minHeight: 150,
  },
  saving: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
    marginBottom: 8,
  },
  savingText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800' },
  planTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  planLabel: { fontSize: 14, fontWeight: '700' },
  planPrice: { fontSize: 22, fontWeight: '800', marginTop: 8 },
  planPer: { fontSize: 11, marginTop: 1 },
  planNote: { fontSize: 10, lineHeight: 14, marginTop: 8 },
  noPad: { paddingVertical: 0, paddingHorizontal: 0, marginHorizontal: 16, overflow: 'hidden' },
  methodRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 60,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  methodIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  methodBody: { flex: 1, minWidth: 0 },
  methodTitle: { fontSize: 14, fontWeight: '600' },
  methodText: { fontSize: 11, marginTop: 2 },
  cardForm: { marginHorizontal: 16, marginTop: 12 },
  twoUp: { flexDirection: 'row', gap: 12 },
  grow: { flex: 1 },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 5 },
  summaryLabel: { fontSize: 13 },
  summaryValue: { fontSize: 13, fontWeight: '700' },
  summaryNote: { fontSize: 11, lineHeight: 16, marginTop: 8 },
  submit: { paddingHorizontal: 16, paddingTop: 20, gap: 10 },
  terms: { fontSize: 11, lineHeight: 17, textAlign: 'center' },
  termsLink: { textDecorationLine: 'underline', fontWeight: '600' },
});
