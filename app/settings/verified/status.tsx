/**
 * Verification status and subscription management —
 * /settings/verified/status
 *
 * Deep link: esogram://settings/verified/status
 *
 * What this screen answers, in one place:
 *   pending   when it was sent, what happens next, how to withdraw it
 *   approved  plan, next charge, payment method, receipts, cancel
 *   rejected  the reason, the appeal form, a fresh application
 *
 * Manage actions:
 *   Update payment   opens a sheet, POST /verified/payment
 *   View receipts    every charge this device has recorded
 *   Cancel           confirm → POST /verified/cancel → tick removed at once
 */
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/lib/theme';
import {
  PAYMENT_METHODS,
  formatCardNumber,
  formatExpiry,
  formatVerifiedDate,
  isCardValid,
  lastFour,
  money,
  paymentLabel,
  planLabel,
  type PaymentMethodId,
} from '@/data/mockVerified';
import { useVerifiedStore } from '@/store/verifiedStore';
import { useStaffStore } from '@/store/staffStore';
import { useProfileStore } from '@/store/profileStore';
import { BlueGradient } from '@/components/verified/BlueGradient';
import {
  SectionLabel,
  VerifiedButton,
  VerifiedCard,
  VerifiedField,
  VerifiedLink,
  VerifiedNote,
  VerifiedScreen,
} from '@/components/verified/ui';
import { Notice, Sheet, useNotice } from '@/components/profile/ui';
import { go } from '@/utils/navigation';
import { confirm } from '@/utils/confirm';

export default function VerifiedStatusScreen() {
  const theme = useTheme();
  const me = useProfileStore((state) => state.me);
  const status = useVerifiedStore((state) => state.status);
  const request = useVerifiedStore((state) => state.request);
  const subscription = useVerifiedStore((state) => state.subscription);
  const receipts = useVerifiedStore((state) => state.receipts);
  const rejectionReason = useVerifiedStore((state) => state.rejectionReason);
  const appeal = useVerifiedStore((state) => state.appeal);
  const cancelRequest = useVerifiedStore((state) => state.cancelRequest);
  const cancelSubscription = useVerifiedStore((state) => state.cancelSubscription);
  const updatePayment = useVerifiedStore((state) => state.updatePayment);
  const fileAppeal = useVerifiedStore((state) => state.fileAppeal);
  const refreshStatus = useVerifiedStore((state) => state.refreshStatus);
  const verifiedAt = useVerifiedStore((state) => state.verifiedAt);
  const isStaffVerified = useVerifiedStore((state) => state.isStaff);
  const staffAccess = useStaffStore((state) => state.hasAccess);
  const checkStaff = useStaffStore((state) => state.check);
  const staffAccount = isStaffVerified || staffAccess === true;
  const { notice, show } = useNotice();

  useEffect(() => {
    void checkStaff();
    void refreshStatus().catch(() => {});
  }, [checkStaff, refreshStatus]);

  const [checking, setChecking] = useState(false);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [receiptsOpen, setReceiptsOpen] = useState(false);
  const [appealText, setAppealText] = useState(appeal);
  const [appealError, setAppealError] = useState('');

  const [method, setMethod] = useState<PaymentMethodId>(subscription?.method ?? 'card');
  const [number, setNumber] = useState('');
  const [expiry, setExpiry] = useState('');
  const [cvc, setCvc] = useState('');
  const [name, setName] = useState('');
  const [cardError, setCardError] = useState('');

  const askCancelRequest = async () => {
    const ok = await confirm({
      title: 'Cancel this request?',
      message: 'Nothing is charged. You can send a new request at any time.',
      confirmLabel: 'Cancel request',
      cancelLabel: 'Keep it',
      destructive: true,
    });
    if (!ok) return;
    cancelRequest();
    show('Request cancelled');
  };

  const askCancelSubscription = async () => {
    const ok = await confirm({
      title: 'Cancel Esogram Verified?',
      message: 'The blue tick is removed now. You keep your account and posts.',
      confirmLabel: 'Cancel subscription',
      cancelLabel: 'Keep it',
      destructive: true,
    });
    if (!ok) return;
    cancelSubscription();
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    show('Subscription cancelled. The badge is removed.');
  };

  const savePayment = () => {
    if (method === 'card' && !isCardValid({ number, expiry, cvc, name })) {
      setCardError('Check the card number, expiry, CVC and name.');
      return;
    }
    updatePayment(method, method === 'card' ? lastFour(number) : undefined);
    setPaymentOpen(false);
    setNumber('');
    setExpiry('');
    setCvc('');
    setName('');
    setCardError('');
    show('Payment method updated');
  };

  const sendAppeal = () => {
    const body = appealText.trim();
    if (body.length < 20) {
      setAppealError('Write at least 20 characters so a reviewer has something to check.');
      return;
    }
    setAppealError('');
    fileAppeal(body);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    show('Appeal sent. Your request is under review again.');
  };

  return (
    <VerifiedScreen title="Verification status" subtitle={`@${me}`}>
      {/* Staff accounts are verified automatically and have no subscription. */}
      {staffAccount ? (
        <>
          <View
            style={[
              styles.approvedCard,
              {
                backgroundColor: theme.isDark ? '#102A18' : '#EAF8EF',
                borderColor: theme.isDark ? '#1D4D2C' : '#BCE8C9',
              },
            ]}>
            <Ionicons name="checkmark-circle" size={22} color="#1DB954" />
            <View style={styles.approvedBody}>
              <Text style={[styles.approvedTitle, { color: theme.isDark ? '#8FE3AA' : '#146C2E' }]}>Staff account verified</Text>
              <Text style={[styles.approvedText, { color: theme.isDark ? '#B9E8C7' : '#2F6B41' }]}>
                The blue tick and Esogram Premium are active automatically.
              </Text>
            </View>
          </View>
          <VerifiedNote text="Staff accounts do not need a verification request, payment or subscription." />
          <View style={styles.stack}>
            <VerifiedButton
              label="View staff membership"
              onPress={() => go('/settings/subscription')}
            />
          </View>
        </>
      ) : null}

      {/* ---------------------------------------------------------------- */}
      {/* Pending                                                           */}
      {/* ---------------------------------------------------------------- */}
      {!staffAccount && status === 'pending' ? (
        <>
          <View
            style={[
              styles.statusCard,
              {
                backgroundColor: theme.isDark ? '#2A2410' : '#FFF8E1',
                borderColor: theme.isDark ? '#4A3D12' : '#F2D98C',
              },
            ]}>
            <View style={styles.statusTop}>
              <View style={[styles.statusIcon, { backgroundColor: theme.isDark ? '#4A3D12' : '#FCE9AE' }]}>
                <Ionicons name="time" size={28} color={theme.textMuted} />
              </View>
              <View style={styles.statusBody}>
                <Text style={[styles.statusTitle, { color: theme.isDark ? '#FFD166' : '#6B5200' }]}>
                  Under Review
                </Text>
                <Text style={[styles.statusText, { color: theme.isDark ? '#E4CC8A' : '#7A5F12' }]}>
                  {appeal
                    ? 'Your appeal is with a reviewer.'
                    : `We received your request on ${formatVerifiedDate(request?.submittedAt)}. We'll review within 30 days.`}
                </Text>
              </View>
            </View>
            <View style={[styles.divider, { backgroundColor: theme.isDark ? '#4A3D12' : '#F2D98C' }]} />
            <View style={styles.metaRow}>
              <Text style={[styles.meta, { color: theme.isDark ? '#E4CC8A' : '#7A5F12' }]}>
                Sent {formatVerifiedDate(request?.submittedAt)}
              </Text>
              <Text style={[styles.meta, { color: theme.isDark ? '#E4CC8A' : '#7A5F12' }]}>
                {appeal ? 'Appeal sent' : 'Within 30 days'}
              </Text>
            </View>
          </View>

          <SectionLabel>Timeline</SectionLabel>
          <VerifiedCard>
            <Timeline
              steps={[
                { title: 'Request sent', body: formatVerifiedDate(request?.submittedAt), done: true },
                { title: 'Under review', body: 'A reviewer checks your profile, links and ID.', done: true, active: true },
                { title: 'Decision', body: 'You get an answer in the app.', done: false },
              ]}
            />
          </VerifiedCard>

          <SectionLabel>Your request</SectionLabel>
          <VerifiedCard>
            <Detail label="Name" value={request?.fullName ?? '—'} />
            <Detail label="Known as" value={request?.knownAs ?? '—'} />
            <Detail label="Category" value={request?.category ? capitalise(request.category) : '—'} />
            <Detail label="Audience" value={`${request?.audience ?? '0'} followers`} />
            <Detail
              label="News links"
              value={`${request?.links.length ?? 0} added`}
              last
            />
          </VerifiedCard>

          <View style={styles.stack}>
            <VerifiedButton
              label={checking ? 'Checking…' : 'Check for updates'}
              disabled={checking}
              onPress={() => {
                setChecking(true);
                void refreshStatus()
                  .then((next) =>
                    show(
                      next === 'pending'
                        ? 'No decision yet. Your request is still under review.'
                        : 'Your status has changed.'
                    )
                  )
                  .finally(() => setChecking(false));
              }}
            />
            <VerifiedButton
              label="Cancel request"
              variant="danger"
              onPress={() => void askCancelRequest()}
            />
          </View>

          <VerifiedNote
            text="You can cancel while the request is under review. After a decision, the card on the main page changes."
          />
        </>
      ) : null}

      {/* ---------------------------------------------------------------- */}
      {/* Approved + subscription                                           */}
      {/* ---------------------------------------------------------------- */}
      {!staffAccount && status === 'approved' && subscription ? (
        <>
          <View
            style={[
              styles.approvedCard,
              {
                backgroundColor: theme.isDark ? '#102A18' : '#EAF8EF',
                borderColor: theme.isDark ? '#1D4D2C' : '#BCE8C9',
              },
            ]}>
            <Ionicons name="checkmark-circle" size={22} color="#1DB954" />
            <View style={styles.approvedBody}>
              <Text style={[styles.approvedTitle, { color: theme.isDark ? '#8FE3AA' : '#146C2E' }]}>Approved</Text>
              <Text style={[styles.approvedText, { color: theme.isDark ? '#B9E8C7' : '#2F6B41' }]}>
                Your account passed review. The blue tick is active.
              </Text>
            </View>
          </View>
          <BlueGradient style={styles.hero} from="#0095F6" to="#7C3AED">
            <View style={styles.heroTop}>
              <View style={styles.heroBadge}>
                <Ionicons name="checkmark-circle" size={40} color="#FFFFFF" />
              </View>
              <Text style={styles.heroKicker}>ESOGRAM VERIFIED</Text>
            </View>
            <Text style={styles.heroTitle}>You&apos;re Verified</Text>
            <Text style={styles.heroBody}>
              Verified on {formatVerifiedDate(subscription.startedAt)}
            </Text>
          </BlueGradient>

          <SectionLabel>Subscription</SectionLabel>
          <VerifiedCard>
            <Detail label="Plan" value={`${planLabel(subscription.plan)} · ${money(subscription.price)}`} />
            <Detail label="Next charge" value={formatVerifiedDate(subscription.renewsAt)} />
            <Detail
              label="Payment"
              value={
                subscription.method === 'card'
                  ? `Card${subscription.last4 ? ` ···· ${subscription.last4}` : ''}`
                  : paymentLabel(subscription.method)
              }
            />
            <Detail label="Started" value={formatVerifiedDate(subscription.startedAt)} last />
          </VerifiedCard>

          <SectionLabel>Manage</SectionLabel>
          <VerifiedCard style={styles.manageCard}>
            <ManageRow
              icon="card-outline"
              title="Update payment"
              body="Change the card or switch to PayPal."
              onPress={() => {
                setMethod(subscription.method);
                setPaymentOpen(true);
              }}
            />
            <ManageRow
              icon="receipt-outline"
              title="View receipts"
              body={`${receipts.length} ${receipts.length === 1 ? 'charge' : 'charges'} on this device.`}
              onPress={() => setReceiptsOpen(true)}
            />
            <ManageRow
              icon="close-circle-outline"
              title="Cancel subscription"
              body="Removes the blue tick now."
              destructive
              onPress={() => void askCancelSubscription()}
              last
            />
          </VerifiedCard>

          <VerifiedNote
            text="Cancelling keeps your account, posts and followers. Only the badge and the subscription benefits stop."
          />
        </>
      ) : null}

      {/* Free review approved: a legacy badge with no subscription. */}
      {!staffAccount && status === 'approved' && !subscription ? (
        <>
          <View
            style={[
              styles.approvedCard,
              {
                backgroundColor: theme.isDark ? '#102A18' : '#EAF8EF',
                borderColor: theme.isDark ? '#1D4D2C' : '#BCE8C9',
              },
            ]}>
            <Ionicons name="checkmark-circle" size={22} color="#1DB954" />
            <View style={styles.approvedBody}>
              <Text style={[styles.approvedTitle, { color: theme.isDark ? '#8FE3AA' : '#146C2E' }]}>Approved</Text>
              <Text style={[styles.approvedText, { color: theme.isDark ? '#B9E8C7' : '#2F6B41' }]}>
                Verified on {formatVerifiedDate(verifiedAt)}. The blue tick is active.
              </Text>
            </View>
          </View>
          <VerifiedNote text="This was the free review route. It has no monthly charge and no subscription to manage." />
          <View style={styles.stack}>
            <VerifiedButton
              label="Add Esogram Verified benefits"
              onPress={() => go('/settings/verified/subscribe')}
            />
          </View>
        </>
      ) : null}

      {/* ---------------------------------------------------------------- */}
      {/* Rejected                                                          */}
      {/* ---------------------------------------------------------------- */}
      {!staffAccount && status === 'rejected' ? (
        <>
          <View
            style={[
              styles.statusCard,
              {
                backgroundColor: theme.isDark ? '#2A1414' : '#FDECEC',
                borderColor: theme.isDark ? '#4A2020' : '#F5C2C2',
              },
            ]}>
            <View style={styles.statusTop}>
              <View style={[styles.statusIcon, { backgroundColor: theme.isDark ? '#4A2020' : '#F8D7D7' }]}>
                <Ionicons name="close-circle" size={28} color={theme.danger} />
              </View>
              <View style={styles.statusBody}>
                <Text style={[styles.statusTitle, { color: theme.danger }]}>Not approved</Text>
                <Text style={[styles.statusText, { color: theme.isDark ? '#F0B4B4' : '#8A3B3B' }]}>
                  {rejectionReason || 'The profile did not meet every requirement this time.'}
                </Text>
              </View>
            </View>
          </View>

          <SectionLabel>Appeal</SectionLabel>
          <VerifiedCard>
            <Text style={[styles.help, { color: theme.textMuted }]}>
              Tell the reviewer what changed, or which detail looks wrong. One appeal per decision.
            </Text>
            <VerifiedField
              label="Your appeal"
              value={appealText}
              onChangeText={(value) => {
                setAppealText(value);
                setAppealError('');
              }}
              placeholder="For example: the news links now include a profile of this account."
              multiline
              maxLength={600}
              error={appealError}
            />
            <VerifiedButton label="Send appeal" onPress={sendAppeal} />
          </VerifiedCard>

          <View style={styles.stack}>
            <VerifiedButton
              label="Send a new request"
              variant="secondary"
              onPress={() => go('/settings/verified/request')}
            />
          </View>

          <VerifiedNote text="A new application can use the same profile and documents. There is no charge." />
        </>
      ) : null}

      {/* ---------------------------------------------------------------- */}
      {/* No request                                                        */}
      {/* ---------------------------------------------------------------- */}
      {!staffAccount && status === 'none' ? (
        <>
          <VerifiedCard style={styles.emptyCard}>
            <View style={[styles.emptyIcon, { backgroundColor: theme.input }]}>
              <Ionicons name="checkmark-circle-outline" size={30} color={theme.textMuted} />
            </View>
            <Text style={[styles.emptyTitle, { color: theme.text }]}>No request yet</Text>
            <Text style={[styles.emptyText, { color: theme.textMuted }]}>
              Subscribe for the blue badge, or send a free request for review.
            </Text>
          </VerifiedCard>
          <View style={styles.stack}>
            <VerifiedButton label="Subscribe" onPress={() => go('/settings/verified/subscribe')} />
            <VerifiedButton
              label="Request verification"
              variant="secondary"
              onPress={() => go('/settings/verified/request')}
            />
          </View>
        </>
      ) : null}

      {/* Receipts: one row per charge, newest first. */}
      <Sheet visible={receiptsOpen} onClose={() => setReceiptsOpen(false)} title="Receipts">
        {receipts.length === 0 ? (
          <Text style={[styles.emptyText, { color: theme.textMuted }]}>
            No charges yet. The first receipt appears after a payment.
          </Text>
        ) : (
          receipts.map((receipt) => (
            <View
              key={receipt.id}
              style={[styles.receiptRow, { borderBottomColor: theme.border }]}>
              <View style={styles.receiptBody}>
                <Text style={[styles.receiptTitle, { color: theme.text }]}>
                  Esogram Verified · {planLabel(receipt.plan)}
                </Text>
                <Text style={[styles.receiptMeta, { color: theme.textMuted }]}>
                  {formatVerifiedDate(receipt.paidAt)} · {paymentLabel(receipt.method)}
                  {receipt.last4 ? ` ···· ${receipt.last4}` : ''}
                </Text>
              </View>
              <Text style={[styles.receiptAmount, { color: theme.text }]}>
                {money(receipt.amount)}
              </Text>
            </View>
          ))
        )}
      </Sheet>

      {/* Update payment: method choice plus the card fields when needed. */}
      <Sheet visible={paymentOpen} onClose={() => setPaymentOpen(false)} title="Update payment">
        {PAYMENT_METHODS.map((option) => (
          <Pressable
            key={option.id}
            onPress={() => setMethod(option.id)}
            accessibilityRole="radio"
            accessibilityState={{ selected: method === option.id }}
            accessibilityLabel={`Pay with ${option.label}`}
            style={[styles.sheetRow, { borderBottomColor: theme.border }]}>
            <Text style={[styles.sheetLabel, { color: theme.text }]}>{option.label}</Text>
            <Ionicons
              name={method === option.id ? 'radio-button-on' : 'radio-button-off'}
              size={20}
              color={method === option.id ? theme.accent : theme.border}
            />
          </Pressable>
        ))}

        {method === 'card' ? (
          <View style={styles.sheetForm}>
            <VerifiedField
              label="New card number"
              value={number}
              onChangeText={(value) => setNumber(formatCardNumber(value))}
              placeholder="1234 5678 9012 3456"
              keyboardType="number-pad"
              maxLength={19}
            />
            <View style={styles.twoUp}>
              <View style={styles.grow}>
                <VerifiedField
                  label="Expiry"
                  value={expiry}
                  onChangeText={(value) => setExpiry(formatExpiry(value))}
                  placeholder="MM/YY"
                  keyboardType="number-pad"
                  maxLength={5}
                />
              </View>
              <View style={styles.grow}>
                <VerifiedField
                  label="CVC"
                  value={cvc}
                  onChangeText={(value) => setCvc(value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="123"
                  keyboardType="number-pad"
                  maxLength={4}
                />
              </View>
            </View>
            <VerifiedField
              label="Name on card"
              value={name}
              onChangeText={setName}
              placeholder="Alex Rivera"
              autoCapitalize="words"
            />
            {cardError ? (
              <Text style={[styles.help, { color: theme.danger }]}>{cardError}</Text>
            ) : null}
          </View>
        ) : null}

        <View style={styles.sheetSave}>
          <VerifiedButton label="Save payment method" onPress={savePayment} />
        </View>
      </Sheet>

      <VerifiedLink label="Back to Esogram Verified" onPress={() => go('/settings/verified')} />

      <Notice message={notice} />
    </VerifiedScreen>
  );
}

function Detail({ label, value, last = false }: { label: string; value: string; last?: boolean }) {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.detailRow,
        last
          ? null
          : { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border },
      ]}>
      <Text style={[styles.detailLabel, { color: theme.textMuted }]}>{label}</Text>
      <Text style={[styles.detailValue, { color: theme.text }]} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

function ManageRow({
  icon,
  title,
  body,
  onPress,
  destructive = false,
  last = false,
}: {
  icon: 'card-outline' | 'receipt-outline' | 'close-circle-outline';
  title: string;
  body: string;
  onPress: () => void;
  destructive?: boolean;
  last?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={[
        styles.manageRow,
        last
          ? null
          : { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border },
      ]}>
      <Ionicons name={icon} size={20} color={destructive ? theme.danger : theme.text} />
      <View style={styles.manageBody}>
        <Text style={[styles.manageTitle, { color: destructive ? theme.danger : theme.text }]}>
          {title}
        </Text>
        <Text style={[styles.manageText, { color: theme.textMuted }]}>{body}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
    </Pressable>
  );
}

function Timeline({
  steps,
}: {
  steps: { title: string; body: string; done: boolean; active?: boolean }[];
}) {
  const theme = useTheme();
  return (
    <View>
      {steps.map((step, index) => (
        <View key={step.title} style={styles.timelineRow}>
          <View style={styles.timelineLeft}>
            <View
              style={[
                styles.timelineDot,
                {
                  backgroundColor: step.done ? theme.accent : theme.input,
                  borderColor: step.done ? theme.accent : theme.border,
                },
              ]}>
              {step.done ? <Ionicons name="checkmark" size={11} color="#FFFFFF" /> : null}
            </View>
            {index < steps.length - 1 ? (
              <View style={[styles.timelineLine, { backgroundColor: theme.border }]} />
            ) : null}
          </View>
          <View style={styles.timelineBody}>
            <Text
              style={[
                styles.timelineTitle,
                { color: step.active ? theme.accent : theme.text },
              ]}>
              {step.title}
            </Text>
            <Text style={[styles.timelineText, { color: theme.textMuted }]}>{step.body}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

function capitalise(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

const styles = StyleSheet.create({
  hero: { marginHorizontal: 16, marginTop: 12, padding: 20, minHeight: 170 },
  approvedCard: {
    marginHorizontal: 16,
    marginTop: 16,
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
  },
  approvedBody: { flex: 1, minWidth: 0 },
  approvedTitle: { fontSize: 15, fontWeight: '800' },
  approvedText: { fontSize: 12, lineHeight: 17, marginTop: 2 },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  heroBadge: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(255,255,255,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroKicker: { color: '#EAF4FF', fontSize: 11, fontWeight: '800', letterSpacing: 1.4 },
  heroTitle: { color: '#FFFFFF', fontSize: 26, fontWeight: '800', marginTop: 14 },
  heroBody: { color: '#EAF4FF', fontSize: 12, marginTop: 6 },
  statusCard: {
    marginHorizontal: 16,
    marginTop: 16,
    borderRadius: 14,
    borderWidth: 1,
    padding: 16,
  },
  statusTop: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  statusIcon: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  statusBody: { flex: 1, minWidth: 0 },
  statusTitle: { fontSize: 18, fontWeight: '800' },
  statusText: { fontSize: 12, lineHeight: 17, marginTop: 3 },
  divider: { height: 1, marginVertical: 12 },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  meta: { fontSize: 11 },
  stack: { paddingHorizontal: 16, paddingTop: 16, gap: 10 },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 11 },
  detailLabel: { fontSize: 13 },
  detailValue: { fontSize: 13, fontWeight: '600', maxWidth: '62%', textAlign: 'right' },
  manageCard: { marginHorizontal: 16, paddingVertical: 0, paddingHorizontal: 0, overflow: 'hidden' },
  manageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 60,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  manageBody: { flex: 1, minWidth: 0 },
  manageTitle: { fontSize: 14, fontWeight: '600' },
  manageText: { fontSize: 11, marginTop: 2 },
  help: { fontSize: 12, lineHeight: 17, marginBottom: 10 },
  emptyCard: { marginHorizontal: 16, marginTop: 16, alignItems: 'center', gap: 8 },
  emptyIcon: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { fontSize: 17, fontWeight: '700' },
  emptyText: { fontSize: 12, lineHeight: 18, textAlign: 'center' },
  receiptRow: { flexDirection: 'row', gap: 12, alignItems: 'center', paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth },
  receiptBody: { flex: 1, minWidth: 0 },
  receiptTitle: { fontSize: 14, fontWeight: '600' },
  receiptMeta: { fontSize: 11, marginTop: 3 },
  receiptAmount: { fontSize: 14, fontWeight: '700' },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  sheetLabel: { fontSize: 16 },
  sheetForm: { paddingTop: 14 },
  sheetSave: { paddingTop: 16 },
  twoUp: { flexDirection: 'row', gap: 12 },
  grow: { flex: 1 },
  timelineRow: { flexDirection: 'row', gap: 12 },
  timelineLeft: { alignItems: 'center', width: 22 },
  timelineDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  timelineLine: { width: 1, flex: 1, minHeight: 22 },
  timelineBody: { flex: 1, paddingBottom: 16 },
  timelineTitle: { fontSize: 14, fontWeight: '600' },
  timelineText: { fontSize: 11, lineHeight: 16, marginTop: 2 },
});
