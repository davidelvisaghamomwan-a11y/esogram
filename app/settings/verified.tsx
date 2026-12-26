/**
 * Esogram Verified — /settings/verified
 *
 * Deep links: esogram://settings/verified
 *             https://esogram.app/settings/verified
 *
 * One screen, four states, because a person in a hurry should not hunt for the
 * next step:
 *
 *   none      blue gradient hero + benefits + price + Subscribe +
 *             Request verification (free route for public figures)
 *   pending   yellow "Under review" card with the date + Cancel request
 *   approved  blue "You're Verified" card + Manage + Cancel
 *   rejected  reason + Appeal + Apply again
 *
 * Sub-links:
 *   /settings/verified/request    free application form
 *   /settings/verified/subscribe  plans and payment
 *   /settings/verified/status     review state, receipts, cancel
 */
import * as Haptics from 'expo-haptics';
import { useEffect } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/lib/theme';
import {
  VERIFIED_BENEFITS,
  VERIFIED_PRICES,
  formatVerifiedDate,
  money,
  planLabel,
} from '@/data/mockVerified';
import { useVerifiedStore } from '@/store/verifiedStore';
import { useStaffStore } from '@/store/staffStore';
import { useProfileStore, followersOf } from '@/store/profileStore';
import { BlueGradient } from '@/components/verified/BlueGradient';
import {
  SectionLabel,
  VerifiedButton,
  VerifiedCard,
  VerifiedNote,
  VerifiedScreen,
} from '@/components/verified/ui';
import { Notice, useNotice } from '@/components/profile/ui';
import { go } from '@/utils/navigation';
import { confirm } from '@/utils/confirm';

export default function EsogramVerifiedScreen() {
  const theme = useTheme();
  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const following = useProfileStore((state) => state.following);
  const status = useVerifiedStore((state) => state.status);
  const isStaffVerified = useVerifiedStore((state) => state.isStaff);
  const refreshStatus = useVerifiedStore((state) => state.refreshStatus);
  const staffAccess = useStaffStore((state) => state.hasAccess);
  const checkStaff = useStaffStore((state) => state.check);
  const staffAccount = isStaffVerified || staffAccess === true;
  const request = useVerifiedStore((state) => state.request);
  const subscription = useVerifiedStore((state) => state.subscription);
  const rejectionReason = useVerifiedStore((state) => state.rejectionReason);
  const verifiedAt = useVerifiedStore((state) => state.verifiedAt);
  const cancelRequest = useVerifiedStore((state) => state.cancelRequest);
  const cancelSubscription = useVerifiedStore((state) => state.cancelSubscription);
  const { notice, show } = useNotice();

  useEffect(() => {
    void checkStaff();
    void refreshStatus().catch(() => {});
  }, [checkStaff, refreshStatus]);

  const followers = followersOf({ users, following }, me).length;

  const askCancelRequest = async () => {
    const ok = await confirm({
      title: 'Cancel this request?',
      message: 'You can apply again at any time. Nothing is charged.',
      confirmLabel: 'Cancel request',
      cancelLabel: 'Keep it',
      destructive: true,
    });
    if (!ok) return;
    cancelRequest();
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    show('Request cancelled');
  };

  const askCancelSubscription = async () => {
    const ok = await confirm({
      title: 'Cancel Esogram Verified?',
      message: 'The blue tick is removed at once. You can subscribe again later.',
      confirmLabel: 'Cancel subscription',
      cancelLabel: 'Keep it',
      destructive: true,
    });
    if (!ok) return;
    cancelSubscription();
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    show('Subscription cancelled. The badge is removed.');
  };

  return (
    <VerifiedScreen title="Esogram Verified">
      {/* Staff accounts are verified automatically and need no request. */}
      {staffAccount ? (
        <>
          <BlueGradient style={styles.hero} from="#0095F6" to="#7C3AED">
            <View style={styles.verifiedTop}>
              <View style={styles.heroBadge}>
                <Ionicons name="checkmark-circle" size={40} color="#FFFFFF" />
              </View>
              <Text style={styles.heroKicker}>STAFF ACCOUNT</Text>
            </View>
            <Text style={styles.heroTitle}>You&apos;re Verified</Text>
            <Text style={styles.heroBody}>@{me} is verified automatically as a staff account.</Text>
          </BlueGradient>
          <VerifiedCard>
            <Row label="Status" value="Verified automatically" />
            <Row label="Verification" value="Active · no request needed" />
            <Row label="Premium" value="Active automatically" last />
          </VerifiedCard>
          <View style={styles.stack}>
            <VerifiedButton
              label="View staff membership"
              onPress={() => go('/settings/subscription')}
            />
          </View>
          <VerifiedNote
            text="Staff accounts keep the blue tick and Esogram Premium while their staff role is active."
            icon="shield-checkmark-outline"
          />
        </>
      ) : null}

      {/* ---------------------------------------------------------------- */}
      {/* Not verified                                                      */}
      {/* ---------------------------------------------------------------- */}
      {!staffAccount && status === 'none' ? (
        <>
          <BlueGradient style={styles.hero}>
            <View style={styles.heroTop}>
              <View style={styles.heroBadge}>
                <Ionicons name="checkmark-circle" size={40} color="#FFFFFF" />
              </View>
              <Text style={styles.heroKicker}>ESOGRAM VERIFIED</Text>
            </View>
            <Text style={styles.heroTitle}>Get Esogram Verified</Text>
            <Text style={styles.heroBody}>
              A blue badge, stronger account protection and a direct line to support.
            </Text>
            <View style={styles.heroPriceRow}>
              <Text style={styles.heroPrice}>{money(VERIFIED_PRICES.monthly)}</Text>
              <Text style={styles.heroPer}>/ month</Text>
            </View>
          </BlueGradient>

          <Text style={[styles.priceLine, { color: theme.textMuted }]}>
            Billed monthly. Cancel anytime.
          </Text>

          <View style={styles.heroActions}>
            <VerifiedButton
              label="Subscribe"
              icon="checkmark-circle-outline"
              onPress={() => go('/settings/verified/subscribe')}
            />
            <VerifiedButton
              label="Request verification (free)"
              variant="secondary"
              onPress={() => go('/settings/verified/request')}
            />
            <Text style={[styles.freeLine, { color: theme.textMuted }]}>
              Free for public figures, creators and brands. We review within 30 days.
            </Text>
          </View>

          <SectionLabel>What you get</SectionLabel>
          <View style={[styles.benefits, { borderColor: theme.border }]}>
            {VERIFIED_BENEFITS.map((benefit) => (
              <View key={benefit.id} style={styles.benefitRow}>
                <View style={[styles.benefitIcon, { backgroundColor: theme.isDark ? '#0B2335' : '#E7F3FF' }]}>
                  <Ionicons name="checkmark" size={14} color={theme.accent} />
                </View>
                <View style={styles.benefitBody}>
                  <Text style={[styles.benefitTitle, { color: theme.text }]}>{benefit.title}</Text>
                  <Text style={[styles.benefitText, { color: theme.textMuted }]}>{benefit.body}</Text>
                </View>
              </View>
            ))}
          </View>

          <View style={styles.accountLine}>
            <Text style={[styles.accountText, { color: theme.textMuted }]}>
              Applying for <Text style={{ color: theme.text, fontWeight: '700' }}>@{me}</Text>
              {' · '}
              {followers} followers
            </Text>
          </View>

          <VerifiedNote
            text="Esogram Verified is a paid subscription for this account only. The free request is reviewed by a person and has no charge."
            icon="shield-checkmark-outline"
          />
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
            <View style={styles.statusRow}>
              <View style={[styles.statusIcon, { backgroundColor: theme.isDark ? '#4A3D12' : '#FCE9AE' }]}>
                <Ionicons name="time" size={26} color={theme.textMuted} />
              </View>
              <View style={styles.statusBody}>
                <Text style={[styles.statusTitle, { color: theme.isDark ? '#FFD166' : '#6B5200' }]}>
                  Under Review
                </Text>
                <Text style={[styles.statusText, { color: theme.isDark ? '#E4CC8A' : '#7A5F12' }]}>
                  We received your request on {formatVerifiedDate(request?.submittedAt)}. We&apos;ll review within 30 days.
                </Text>
              </View>
            </View>
            <View style={[styles.statusDivider, { backgroundColor: theme.isDark ? '#4A3D12' : '#F2D98C' }]} />
            <View style={styles.statusMetaRow}>
              <Text style={[styles.statusMeta, { color: theme.isDark ? '#E4CC8A' : '#7A5F12' }]}>
                Sent {formatVerifiedDate(request?.submittedAt)}
              </Text>
              <Text style={[styles.statusMeta, { color: theme.isDark ? '#E4CC8A' : '#7A5F12' }]}>
                Within 30 days
              </Text>
            </View>
          </View>

          <View style={styles.stack}>
            <VerifiedButton
              label="Check status"
              onPress={() => go('/settings/verified/status')}
            />
            <VerifiedButton
              label="Cancel request"
              variant="danger"
              onPress={() => void askCancelRequest()}
            />
          </View>

          <SectionLabel>What happens next</SectionLabel>
          <VerifiedCard>
            {[
              'A reviewer checks your name, photo and ID.',
              'We compare your account with the news links you sent.',
              'You get an answer in the app. No charge for this route.',
            ].map((line, index) => (
              <View key={line} style={styles.stepRow}>
                <View style={[styles.stepNumber, { borderColor: theme.border }]}>
                  <Text style={[styles.stepNumberText, { color: theme.text }]}>{index + 1}</Text>
                </View>
                <Text style={[styles.stepText, { color: theme.textMuted }]}>{line}</Text>
              </View>
            ))}
          </VerifiedCard>

          <VerifiedNote
            text="If a detail is wrong, cancel the request and send a new one. An approved request cannot be edited."
          />
        </>
      ) : null}

      {/* ---------------------------------------------------------------- */}
      {/* Approved                                                          */}
      {/* ---------------------------------------------------------------- */}
      {!staffAccount && status === 'approved' && subscription ? (
        <>
          <BlueGradient style={styles.hero} from="#0095F6" to="#7C3AED">
            <View style={styles.verifiedTop}>
              <View style={styles.heroBadge}>
                <Ionicons name="checkmark-circle" size={40} color="#FFFFFF" />
              </View>
              <Text style={styles.heroKicker}>ESOGRAM VERIFIED</Text>
            </View>
            <Text style={styles.heroTitle}>You&apos;re Verified</Text>
            <Text style={styles.heroBody}>
              Verified on {formatVerifiedDate(subscription.startedAt)} · @{me}
            </Text>
            <View style={styles.subChip}>
              <Text style={styles.subChipText}>
                {planLabel(subscription.plan)} · {money(subscription.price)}
              </Text>
            </View>
          </BlueGradient>

          <SectionLabel>Subscription</SectionLabel>
          <VerifiedCard>
            <Row label="Plan" value={`${planLabel(subscription.plan)} · ${money(subscription.price)}`} />
            <Row label="Next charge" value={formatVerifiedDate(subscription.renewsAt)} />
            <Row
              label="Payment"
              value={
                subscription.method === 'card'
                  ? `Card${subscription.last4 ? ` ···· ${subscription.last4}` : ''}`
                  : subscription.method === 'paypal'
                    ? 'PayPal'
                    : 'Apple Pay'
              }
            />
            <Row label="Member since" value={formatVerifiedDate(subscription.startedAt)} last />
          </VerifiedCard>

          <View style={styles.stack}>
            <VerifiedButton
              label="Manage subscription"
              onPress={() => go('/settings/verified/subscribe')}
            />
            <VerifiedButton
              label="Cancel subscription"
              variant="danger"
              onPress={() => void askCancelSubscription()}
            />
          </View>

          <VerifiedNote
            text="Cancelling removes the blue tick at once. Your posts and followers stay the same."
            icon="information-circle-outline"
          />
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
            <View style={styles.statusRow}>
              <View style={[styles.statusIcon, { backgroundColor: theme.isDark ? '#4A2020' : '#F8D7D7' }]}>
                <Ionicons name="close-circle" size={26} color={theme.danger} />
              </View>
              <View style={styles.statusBody}>
                <Text style={[styles.statusTitle, { color: theme.danger }]}>
                  Request not approved
                </Text>
                <Text style={[styles.statusText, { color: theme.isDark ? '#F0B4B4' : '#8A3B3B' }]}>
                  {rejectionReason || 'The profile did not meet every requirement this time.'}
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.stack}>
            <VerifiedButton
              label="Read the full status"
              onPress={() => go('/settings/verified/status')}
            />
            <VerifiedButton
              label="Apply again"
              variant="secondary"
              onPress={() => go('/settings/verified/request')}
            />
          </View>

          <SectionLabel>Before you apply again</SectionLabel>
          <VerifiedCard>
            {[
              'Use your real name and a clear photo of your face.',
              'Send news links that name this account.',
              'Keep the account public while we review it.',
            ].map((line) => (
              <View key={line} style={styles.tipRow}>
                <Ionicons name="ellipse" size={6} color={theme.textMuted} style={styles.tipDot} />
                <Text style={[styles.stepText, { color: theme.textMuted }]}>{line}</Text>
              </View>
            ))}
          </VerifiedCard>

          <VerifiedNote
            text={`Signed in as @${me}. You can also subscribe to Esogram Verified and skip the review.`}
          />
        </>
      ) : null}

      {!staffAccount && status === 'approved' && !subscription ? (
        <>
          <BlueGradient style={styles.hero}>
            <View style={styles.verifiedTop}>
              <View style={styles.heroBadge}>
                <Ionicons name="checkmark-circle" size={40} color="#FFFFFF" />
              </View>
              <Text style={styles.heroKicker}>VERIFIED</Text>
            </View>
            <Text style={styles.heroTitle}>You&apos;re Verified</Text>
            <Text style={styles.heroBody}>
              Verified on {formatVerifiedDate(verifiedAt)} · @{me}
            </Text>
          </BlueGradient>
          <VerifiedNote
            text="Your free review was approved. The blue tick is on your account. You can add Esogram Verified benefits at any time."
            icon="checkmark-circle-outline"
          />
          <View style={styles.stack}>
            <VerifiedButton
              label="See what Esogram Verified adds"
              onPress={() => go('/settings/verified/subscribe')}
            />
            <VerifiedButton
              label="View verification status"
              variant="secondary"
              onPress={() => go('/settings/verified/status')}
            />
          </View>
        </>
      ) : null}

      <Notice message={notice} />
    </VerifiedScreen>
  );
}

function Row({ label, value, last = false }: { label: string; value: string; last?: boolean }) {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.detailRow,
        last ? null : { borderBottomColor: theme.border, borderBottomWidth: StyleSheet.hairlineWidth },
      ]}>
      <Text style={[styles.detailLabel, { color: theme.textMuted }]}>{label}</Text>
      <Text style={[styles.detailValue, { color: theme.text }]} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { marginHorizontal: 16, marginTop: 16, padding: 20, minHeight: 196 },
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
  heroBody: { color: '#EAF4FF', fontSize: 13, lineHeight: 19, marginTop: 6, maxWidth: 300 },
  heroPriceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 4, marginTop: 16 },
  heroPrice: { color: '#FFFFFF', fontSize: 20, fontWeight: '800' },
  heroPer: { color: '#EAF4FF', fontSize: 13 },
  verifiedTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  subChip: {
    alignSelf: 'flex-start',
    marginTop: 16,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  subChipText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  priceLine: { fontSize: 12, marginTop: 10, marginHorizontal: 16 },
  heroActions: { paddingHorizontal: 16, paddingTop: 14, gap: 10 },
  freeLine: { fontSize: 11, lineHeight: 16, textAlign: 'center' },
  benefits: { marginHorizontal: 16, borderTopWidth: StyleSheet.hairlineWidth },
  benefitRow: { flexDirection: 'row', gap: 12, paddingVertical: 12, alignItems: 'flex-start' },
  benefitIcon: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  benefitBody: { flex: 1, minWidth: 0 },
  benefitTitle: { fontSize: 14, fontWeight: '700' },
  benefitText: { fontSize: 12, lineHeight: 17, marginTop: 2 },
  accountLine: { paddingHorizontal: 16, paddingTop: 18 },
  accountText: { fontSize: 12 },
  statusCard: {
    marginHorizontal: 16,
    marginTop: 16,
    borderRadius: 14,
    borderWidth: 1,
    padding: 16,
  },
  statusRow: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  statusIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  statusBody: { flex: 1, minWidth: 0 },
  statusTitle: { fontSize: 18, fontWeight: '800' },
  statusText: { fontSize: 12, lineHeight: 17, marginTop: 3 },
  statusDivider: { height: 1, marginVertical: 12 },
  statusMetaRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  statusMeta: { fontSize: 11 },
  stack: { paddingHorizontal: 16, paddingTop: 16, gap: 10 },
  stepRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', paddingVertical: 7 },
  stepNumber: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumberText: { fontSize: 11, fontWeight: '700' },
  stepText: { flex: 1, fontSize: 12, lineHeight: 18 },
  tipRow: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', paddingVertical: 5 },
  tipDot: { marginTop: 6 },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 12,
  },
  detailLabel: { fontSize: 13 },
  detailValue: { fontSize: 13, fontWeight: '600', maxWidth: '60%', textAlign: 'right' },
});
