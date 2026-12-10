/**
 * Account status — /settings/account-status
 * Deep link: instaclone://settings/account-status
 *
 * One screen shows the current standing, the live countdown, the violations
 * history and the detail behind each action. `?preview=restricted|suspended`
 * opens a demo state without changing the device.
 */
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  appealDeadlineOpen,
  formatStatusDate,
  formatStatusDateTime,
  violationActionLabel,
  type Violation,
} from '@/data/mockSuspended';
import { useSuspendedStore } from '@/store/suspendedStore';
import {
  CountdownCard,
  InfoCard,
  InlineNotice,
  SUSPENDED,
  SuspendedButton,
  SuspendedHeader,
  SuspendedPage,
  ViolationRow,
} from '@/components/suspended/ui';

export default function AccountStatusScreen() {
  const params = useLocalSearchParams<{ preview?: string }>();
  const insets = useSafeAreaInsets();
  const status = useSuspendedStore((state) => state.status);
  const suspendedInfo = useSuspendedStore((state) => state.suspendedInfo);
  const restrictedInfo = useSuspendedStore((state) => state.restrictedInfo);
  const appeal = useSuspendedStore((state) => state.appeal);
  const violations = useSuspendedStore((state) => state.violations);
  const preview = useSuspendedStore((state) => state.preview);
  const checking = useSuspendedStore((state) => state.checking);
  const seedPreview = useSuspendedStore((state) => state.seedPreview);
  const checkStatus = useSuspendedStore((state) => state.checkAccountStatus);
  const seeded = useRef(false);
  const [detail, setDetail] = useState<Violation | null>(null);

  useEffect(() => {
    if (seeded.current) return;
    seeded.current = true;
    if (params.preview === 'suspended' || params.preview === 'restricted') {
      seedPreview(params.preview);
      return;
    }
    void checkStatus();
  }, [checkStatus, params.preview, seedPreview]);

  const activeViolations = useMemo(
    () => violations.filter((item) => item.actionTaken !== 'warning'),
    [violations]
  );

  const tone =
    status === 'suspended'
      ? {
          background: SUSPENDED.redBg,
          color: SUSPENDED.red,
          icon: 'ban' as const,
          title: 'Suspended',
          body:
            suspendedInfo?.type === 'permanent'
              ? 'This account is permanently suspended.'
              : 'This account is suspended until the date below.',
        }
      : status === 'restricted'
        ? {
            background: SUSPENDED.yellowBg,
            color: SUSPENDED.yellowText,
            icon: 'warning' as const,
            title: 'Restricted',
            body: 'Some actions are blocked. Browsing stays open.',
          }
        : {
            background: SUSPENDED.greenBg,
            color: SUSPENDED.green,
            icon: 'checkmark-circle' as const,
            title: 'Good Standing',
            body:
              activeViolations.length === 0
                ? 'Your account is in good standing. No active violations.'
                : 'No restriction is active. Review the past actions below.',
          };

  const target =
    status === 'suspended'
      ? suspendedInfo?.restoreAt ?? suspendedInfo?.appealDeadline
      : status === 'restricted'
        ? restrictedInfo?.restrictedUntil
        : null;

  return (
    <SuspendedPage>
      <SuspendedHeader
        title="Account status"
        onBack={() => router.back()}
        backFallback="/settings"
        right={
          checking ? <ActivityIndicator size="small" color={SUSPENDED.blue} /> : null
        }
      />

      <View style={[styles.hero, { backgroundColor: tone.background }]}>
        <Ionicons name={tone.icon} size={46} color={tone.color} />
        <Text style={[styles.heroTitle, { color: tone.color }]}>{tone.title}</Text>
        <Text style={[styles.heroBody, { color: tone.color }]}>{tone.body}</Text>
      </View>

      {preview ? (
        <InlineNotice tone="info">
          Preview mode. This state is not enforced on the device.
        </InlineNotice>
      ) : null}

      {status === 'suspended' && suspendedInfo ? (
        <>
          <InfoCard
            rows={[
              { label: 'Reason', value: `${suspendedInfo.reason} - ${suspendedInfo.reasonDetail}` },
              { label: 'Suspended on', value: formatStatusDate(suspendedInfo.suspendedAt) },
              {
                label: 'Restore on',
                value: suspendedInfo.restoreAt
                  ? formatStatusDate(suspendedInfo.restoreAt)
                  : 'No scheduled restore',
              },
              { label: 'Appeal deadline', value: formatStatusDate(suspendedInfo.appealDeadline) },
              { label: 'Violations', value: String(suspendedInfo.violationsCount) },
            ]}
          />
          {target ? (
            <CountdownCard
              target={target}
              label={suspendedInfo.type === 'temporary' ? 'Restores in:' : 'Review closes in:'}
            />
          ) : null}
          <SuspendedButton
            label={appeal?.status === 'pending' ? 'View Appeal Status' : 'Appeal'}
            onPress={() =>
              appeal?.status === 'pending'
                ? router.push('/account/suspended/status' as never)
                : router.push('/account/suspended/appeal' as never)
            }
          />
        </>
      ) : null}

      {status === 'restricted' && restrictedInfo ? (
        <>
          <InfoCard
            rows={[
              { label: 'Reason', value: `${restrictedInfo.reason} - ${restrictedInfo.reasonDetail}` },
              { label: 'Restriction ends', value: formatStatusDate(restrictedInfo.restrictedUntil) },
              {
                label: 'Blocked actions',
                value: restrictedInfo.blockedActions.join(', '),
              },
            ]}
          />
          <CountdownCard target={restrictedInfo.restrictedUntil} label="Ends in:" red={false} />
          <SuspendedButton
            label={appeal?.status === 'pending' ? 'View Appeal Status' : 'Appeal'}
            onPress={() =>
              appeal?.status === 'pending'
                ? router.push('/account/suspended/status' as never)
                : router.push('/account/suspended/appeal?from=restricted' as never)
            }
          />
        </>
      ) : null}

      <View style={styles.sectionRow}>
        <Text style={styles.sectionTitle}>Violations History</Text>
        <Text style={styles.sectionMeta}>{violations.length} entries</Text>
      </View>

      <View style={styles.historyCard}>
        {violations.map((violation) => (
          <ViolationRow
            key={violation.id}
            violation={violation}
            onPress={() => setDetail(violation)}
          />
        ))}
      </View>

      <InlineNotice tone="info">
        An appeal is open for 30 days after an action. A warning alone does not block the account.
      </InlineNotice>

      <SuspendedButton
        label="Learn More"
        variant="secondary"
        onPress={() =>
          router.push(
            (status === 'restricted' ? '/account/restricted/learn' : '/account/suspended/learn') as never
          )
        }
        icon="help-circle-outline"
      />

      <ViolationDetail
        violation={detail}
        onClose={() => setDetail(null)}
        insetsBottom={insets.bottom}
        canAppeal={Boolean(detail && appealDeadlineOpen(detail.appealDeadline))}
      />
    </SuspendedPage>
  );
}

function ViolationDetail({
  violation,
  onClose,
  insetsBottom,
  canAppeal,
}: {
  violation: Violation | null;
  onClose: () => void;
  insetsBottom: number;
  canAppeal: boolean;
}) {
  if (!violation) return null;
  const learnRoute =
    violation.actionTaken === 'restricted'
      ? '/account/restricted/learn'
      : '/account/suspended/learn';
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.modalRoot}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
        <View style={[styles.sheet, { paddingBottom: Math.max(insetsBottom, 18) }]}>
          <View style={styles.handle} />
          <View style={styles.sheetTitleRow}>
            <View style={styles.flex}>
              <Text style={styles.sheetTitle}>{violation.reason}</Text>
              <Text style={styles.sheetMeta}>
                {formatStatusDateTime(violation.date)} ·{' '}
                {violationActionLabel(violation.actionTaken, violation.durationDays)}
              </Text>
            </View>
            <Pressable
              onPress={onClose}
              style={styles.sheetClose}
              accessibilityRole="button"
              accessibilityLabel="Close">
              <Ionicons name="close" size={22} color={SUSPENDED.text} />
            </Pressable>
          </View>

          <Text style={styles.detailLabel}>What caused it</Text>
          <Text style={styles.detailValue}>{violation.contentLabel}</Text>

          <Text style={styles.detailLabel}>Action taken</Text>
          <Text style={styles.detailValue}>
            {violationActionLabel(violation.actionTaken, violation.durationDays)}
          </Text>

          <Text style={styles.detailLabel}>Appeal deadline</Text>
          <Text style={styles.detailValue}>{formatStatusDate(violation.appealDeadline)}</Text>

          {violation.contentRoute ? (
            <SuspendedButton
              label="View Content"
              variant="secondary"
              onPress={() => {
                onClose();
                router.push(violation.contentRoute as never);
              }}
              icon="eye-outline"
            />
          ) : null}
          <SuspendedButton
            label="Learn More"
            variant="ghost"
            onPress={() => {
              onClose();
              router.push(learnRoute as never);
            }}
          />
          {canAppeal ? (
            <SuspendedButton
              label="Appeal"
              onPress={() => {
                onClose();
                router.push('/account/suspended/appeal' as never);
              }}
              icon="document-text-outline"
            />
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  hero: {
    width: '100%',
    borderRadius: 12,
    paddingVertical: 22,
    paddingHorizontal: 20,
    alignItems: 'center',
    gap: 7,
  },
  heroTitle: { fontSize: 24, fontWeight: '700' },
  heroBody: { fontSize: 14, lineHeight: 20, textAlign: 'center' },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  sectionTitle: { color: SUSPENDED.text, fontSize: 15, fontWeight: '700' },
  sectionMeta: { color: SUSPENDED.secondary, fontSize: 12 },
  historyCard: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: SUSPENDED.border,
    borderRadius: 10,
    overflow: 'hidden',
  },
  flex: { flex: 1 },
  modalRoot: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingHorizontal: 20,
    paddingTop: 10,
    gap: 10,
  },
  handle: {
    alignSelf: 'center',
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: SUSPENDED.border,
    marginBottom: 6,
  },
  sheetTitleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  sheetTitle: { color: SUSPENDED.text, fontSize: 20, fontWeight: '700' },
  sheetMeta: { color: SUSPENDED.secondary, fontSize: 12, marginTop: 4 },
  sheetClose: { width: 36, height: 36, alignItems: 'flex-end', justifyContent: 'center' },
  detailLabel: {
    color: SUSPENDED.secondary,
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginTop: 6,
  },
  detailValue: { color: SUSPENDED.text, fontSize: 14, lineHeight: 20 },
});
