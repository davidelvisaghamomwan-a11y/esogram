/**
 * Appeal status — /account/disabled/status
 *
 * Deep links:
 *   instaclone://account/disabled/status
 *   https://instaclone.app/account/disabled/status
 *
 * Pending is yellow, approved is green, rejected is red. The timeline shows the
 * three review steps. An approved account can log in again; a rejected one can
 * send a new appeal only with new evidence, download data or delete the account.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import {
  formatDisabledDate,
  type AppealStatus,
} from '@/data/mockDisabled';
import { useDisabledStore } from '@/store/disabledStore';
import { useAccountStore } from '@/store/accountStore';
import {
  deleteDisabledAccountCompletely,
  finishApprovedAppeal,
} from '@/lib/disabledActions';
import {
  ActionButton,
  DISABLED,
  DisabledHeader,
  DisabledPage,
  EmptyState,
  InfoCard,
  InlineNotice,
  SectionLabel,
  StatusPill,
} from '@/components/disabled/ui';
import { go, goReplace } from '@/utils/navigation';

const COPY: Record<
  AppealStatus,
  { title: string; body: string; icon: keyof typeof Ionicons.glyphMap; bg: string; color: string }
> = {
  none: {
    title: 'No appeal started',
    body: 'Send a review request if you think this decision is wrong.',
    icon: 'mail-outline',
    bg: DISABLED.greyBg,
    color: DISABLED.secondary,
  },
  pending: {
    title: 'Under Review',
    body: 'A reviewer is checking your appeal. Most decisions arrive in 24–48 hours.',
    icon: 'time-outline',
    bg: DISABLED.yellowBg,
    color: DISABLED.yellow,
  },
  approved: {
    title: 'Appeal Approved!',
    body: 'Your account will be restored. Log in again to continue.',
    icon: 'checkmark-circle',
    bg: DISABLED.greenBg,
    color: DISABLED.green,
  },
  rejected: {
    title: 'Appeal Rejected',
    body: 'The decision stands. Read the reason below before you send new evidence.',
    icon: 'alert-circle',
    bg: DISABLED.redBg,
    color: DISABLED.red,
  },
};

export default function DisabledAppealStatusScreen() {
  const info = useDisabledStore((state) => state.info);
  const refreshAppealStatus = useDisabledStore((state) => state.refreshAppealStatus);
  const requestDataDownload = useDisabledStore((state) => state.requestDataDownload);
  const email = useAccountStore(
    (state) => state.accounts.find((account) => account.id === state.activeId)?.email ?? ''
  );
  const [refreshing, setRefreshing] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [message, setMessage] = useState('');

  const status: AppealStatus = info?.appealStatus ?? 'none';

  useEffect(() => {
    if (status !== 'pending' || !info?.appealId) return;
    void refreshAppealStatus().catch(() => {});
    // Refresh once when the page opens; the button below refreshes again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!info) {
    return (
      <DisabledPage centered>
        <DisabledHeader title="Appeal status" onBack={() => go('/account/disabled')} />
        <EmptyState
          icon="time-outline"
          title="No appeal to show"
          body="This account has no restriction and no open appeal. Open the disabled page if you expected a decision."
          action={
            <ActionButton
              label="Open account status"
              onPress={() => go('/account/disabled')}
            />
          }
        />
      </DisabledPage>
    );
  }

  const refresh = async () => {
    setRefreshing(true);
    setMessage('');
    const next = await refreshAppealStatus();
    setRefreshing(false);
    if (next === 'pending') setMessage('Still under review. Check again later.');
    else if (next === 'approved') setMessage('Your appeal was approved.');
    else if (next === 'rejected') setMessage('Your appeal was rejected.');
  };

  const download = async () => {
    if (!email) {
      Alert.alert('No email on file', 'Add an email before you request your data.');
      return;
    }
    setDownloading(true);
    const result = await requestDataDownload(email);
    setDownloading(false);
    if (!result.ok) {
      Alert.alert('Could not start the download', result.message ?? 'Try again later.');
      return;
    }
    Alert.alert('Download requested', `We sent a link to ${result.email}. It can take up to 48 hours.`);
  };

  const askReappeal = () => {
    Alert.alert(
      'Do you have new evidence?',
      'Send a new appeal only when you have information the first review did not see. Repeated appeals can be ignored.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'I have new evidence',
          onPress: () => go('/account/disabled/appeal?new=1'),
        },
      ]
    );
  };

  const askDelete = () => {
    Alert.alert(
      'Delete this account?',
      'This removes the account and its data. You cannot undo it.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Account',
          style: 'destructive',
          onPress: async () => {
            setDeleting(true);
            const deleted = await deleteDisabledAccountCompletely();
            setDeleting(false);
            if (!deleted) {
              Alert.alert('Could not delete the account', 'Try again later.');
              return;
            }
            goReplace('/login');
          },
        },
      ]
    );
  };

  const copy = COPY[status];
  const submitted = info.appealSubmittedAt;
  const decisionDate = info.decisionAt;

  return (
    <DisabledPage>
      <DisabledHeader title="Appeal status" onBack={() => go('/account/disabled')} />

      <View style={[styles.statusCard, { backgroundColor: copy.bg }]}>
        <View style={styles.statusIcon}>
          <Ionicons name={copy.icon} size={32} color={copy.color} />
        </View>
        <Text style={[styles.statusTitle, { color: copy.color }]}>{copy.title}</Text>
        <Text style={styles.statusBody}>{copy.body}</Text>
        <StatusPill
          label={
            status === 'pending'
              ? 'Pending'
              : status === 'approved'
                ? 'Approved'
                : status === 'rejected'
                  ? 'Rejected'
                  : 'Not started'
          }
          tone={status === 'none' ? 'none' : status}
        />
      </View>

      {message ? <InlineNotice tone="info">{message}</InlineNotice> : null}

      {status === 'rejected' ? (
        <InlineNotice>
          {info.decisionReason ?? 'This account still breaks the Community Guidelines.'}
        </InlineNotice>
      ) : null}

      <InfoCard
        rows={[
          { label: 'Appeal ID', value: info.appealId ?? '—' },
          {
            label: 'Submitted',
            value: submitted ? formatDisabledDate(submitted) : '—',
          },
          {
            label: 'Decision',
            value:
              status === 'approved' || status === 'rejected'
                ? formatDisabledDate(decisionDate)
                : 'Pending',
          },
        ]}
      />

      <SectionLabel>Timeline</SectionLabel>
      <View style={styles.timeline}>
        <TimelineRow
          title="Appeal Submitted"
          date={submitted ? formatDisabledDate(submitted) : '—'}
          state={submitted ? 'done' : 'waiting'}
          first
        />
        <TimelineRow
          title="Under Review"
          date={submitted ? formatDisabledDate(submitted) : '—'}
          detail={status === 'pending' ? 'In review now' : undefined}
          state={
            submitted
              ? status === 'pending'
                ? 'active'
                : 'done'
              : 'waiting'
          }
        />
        <TimelineRow
          title="Decision"
          date={
            status === 'approved' || status === 'rejected'
              ? formatDisabledDate(decisionDate)
              : 'Pending'
          }
          state={
            status === 'approved'
              ? 'approved'
              : status === 'rejected'
                ? 'rejected'
                : 'waiting'
          }
          last
        />
      </View>

      <View style={styles.actions}>
        {status === 'none' ? (
          <ActionButton
            label="Request a Review"
            icon="mail-outline"
            onPress={() => go('/account/disabled/appeal')}
          />
        ) : null}

        {status === 'pending' ? (
          <ActionButton
            label="Refresh Status"
            variant="secondary"
            icon="refresh-outline"
            loading={refreshing}
            onPress={() => void refresh()}
          />
        ) : null}

        {status === 'approved' ? (
          <ActionButton
            label="Log In Again"
            icon="log-in-outline"
            onPress={async () => {
              await finishApprovedAppeal();
              goReplace('/login');
            }}
          />
        ) : null}

        {status === 'rejected' ? (
          <>
            <ActionButton
              label="Submit New Appeal"
              icon="add-circle-outline"
              onPress={askReappeal}
            />
            <ActionButton
              label="Download Your Data"
              variant="secondary"
              icon="download-outline"
              loading={downloading}
              onPress={() => void download()}
            />
            <ActionButton
              label="Delete Account"
              variant="danger"
              icon="trash-outline"
              loading={deleting}
              onPress={askDelete}
            />
          </>
        ) : null}
      </View>

      <Text style={styles.footer}>
        Reviews use the information you sent. We will not ask for your password.
      </Text>
    </DisabledPage>
  );
}

function TimelineRow({
  title,
  date,
  detail,
  state,
  first,
  last,
}: {
  title: string;
  date: string;
  detail?: string;
  state: 'waiting' | 'active' | 'done' | 'approved' | 'rejected';
  first?: boolean;
  last?: boolean;
}) {
  const color =
    state === 'approved'
      ? DISABLED.green
      : state === 'rejected'
        ? DISABLED.red
        : state === 'active'
          ? DISABLED.yellow
          : state === 'done'
            ? DISABLED.green
            : DISABLED.border;
  return (
    <View style={styles.timelineRow}>
      <View style={styles.timelineRail}>
        {!first ? <View style={[styles.timelineLine, styles.timelineLineTop]} /> : null}
        <View style={[styles.timelineDot, { borderColor: color }]}>
          <View style={[styles.timelineDotInner, { backgroundColor: color }]} />
        </View>
        {!last ? <View style={[styles.timelineLine, styles.timelineLineBottom]} /> : null}
      </View>
      <View style={styles.timelineBody}>
        <Text style={styles.timelineTitle}>{title}</Text>
        <Text style={styles.timelineDate}>
          {date}
          {detail ? ` · ${detail}` : ''}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  statusCard: {
    width: '100%',
    borderRadius: 14,
    padding: 20,
    alignItems: 'center',
    gap: 9,
  },
  statusIcon: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: 'rgba(255,255,255,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusTitle: { fontSize: 21, fontWeight: '700', textAlign: 'center' },
  statusBody: {
    color: DISABLED.secondary,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 4,
  },
  timeline: {
    width: '100%',
    borderWidth: 1,
    borderColor: DISABLED.border,
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  timelineRow: { flexDirection: 'row', minHeight: 64 },
  timelineRail: { width: 24, alignItems: 'center' },
  timelineLine: {
    position: 'absolute',
    width: 2,
    backgroundColor: DISABLED.border,
    left: 11,
  },
  timelineLineTop: { top: 0, height: 28 },
  timelineLineBottom: { top: 36, bottom: 0 },
  timelineDot: {
    marginTop: 27,
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2,
    backgroundColor: DISABLED.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timelineDotInner: { width: 6, height: 6, borderRadius: 3 },
  timelineBody: { flex: 1, paddingTop: 24, paddingBottom: 8, paddingLeft: 4 },
  timelineTitle: { color: DISABLED.text, fontSize: 14, fontWeight: '600' },
  timelineDate: { color: DISABLED.secondary, fontSize: 12, marginTop: 2 },
  actions: { width: '100%', gap: 12, marginTop: 2 },
  footer: {
    color: DISABLED.muted,
    fontSize: 11,
    lineHeight: 16,
    textAlign: 'center',
    paddingHorizontal: 10,
  },
});
