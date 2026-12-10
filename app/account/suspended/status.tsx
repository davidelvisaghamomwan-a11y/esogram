/**
 * Appeal status — /account/suspended/status
 * Deep link: instaclone://account/suspended/status
 *
 * One card shows the decision. The timeline shows submission, review and the
 * decision date. An approved appeal clears the block and returns to the feed.
 */
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { formatStatusDateTime } from '@/data/mockSuspended';
import { useSuspendedStore } from '@/store/suspendedStore';
import { DownloadDataSheet } from '@/components/suspended/DownloadDataSheet';
import {
  BodyText,
  InfoCard,
  InlineNotice,
  SUSPENDED,
  SuspendedButton,
  SuspendedHeader,
  SuspendedPage,
  SuspendedTitle,
} from '@/components/suspended/ui';

export default function SuspendedStatusScreen() {
  const appeal = useSuspendedStore((state) => state.appeal);
  const busy = useSuspendedStore((state) => state.busy);
  const refresh = useSuspendedStore((state) => state.refreshAppealStatus);
  const completeRestore = useSuspendedStore((state) => state.completeRestore);
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    if (checked || appeal?.status !== 'pending') return;
    setChecked(true);
    void refresh();
  }, [appeal?.status, checked, refresh]);

  const status = appeal?.status ?? 'none';
  const tone =
    status === 'approved'
      ? { background: SUSPENDED.greenBg, color: SUSPENDED.green, icon: 'checkmark-circle' as const, title: 'Appeal Approved!' }
      : status === 'rejected'
        ? { background: SUSPENDED.redBg, color: SUSPENDED.red, icon: 'close-circle' as const, title: 'Appeal Rejected' }
        : status === 'pending'
          ? { background: SUSPENDED.yellowBg, color: SUSPENDED.yellowText, icon: 'time' as const, title: 'Under Review' }
          : { background: SUSPENDED.secondaryBg, color: SUSPENDED.secondary, icon: 'mail-outline' as const, title: 'No Appeal Yet' };

  if (!appeal) {
    return (
      <SuspendedPage>
        <SuspendedHeader
          title="Appeal Status"
          onBack={() => router.back()}
          backFallback="/account/suspended"
        />
        <View style={styles.emptyIcon}>
          <Ionicons name="mail-outline" size={46} color={SUSPENDED.muted} />
        </View>
        <SuspendedTitle>No appeal submitted</SuspendedTitle>
        <BodyText>
          Request a review to tell the safety team why this account should be restored.
        </BodyText>
        <SuspendedButton
          label="Request a Review"
          onPress={() => router.push('/account/suspended/appeal' as never)}
        />
        <SuspendedButton
          label="Back to Account"
          variant="secondary"
          onPress={() => router.replace('/account/suspended' as never)}
        />
      </SuspendedPage>
    );
  }

  return (
    <SuspendedPage>
      <SuspendedHeader
        title="Appeal Status"
        onBack={() => router.back()}
        backFallback="/account/suspended"
        right={
          <Pressable
            onPress={() => void refresh()}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel="Refresh appeal status">
            {busy ? (
              <ActivityIndicator color={SUSPENDED.blue} size="small" />
            ) : (
              <Text style={styles.refresh}>Refresh</Text>
            )}
          </Pressable>
        }
      />

      <View style={[styles.statusCard, { backgroundColor: tone.background }]}>
        <Ionicons name={tone.icon} size={40} color={tone.color} />
        <Text style={[styles.statusTitle, { color: tone.color }]}>{tone.title}</Text>
        <Text style={[styles.statusCopy, { color: tone.color }]}>
          {status === 'approved'
            ? 'Your account will be restored. Open the feed to continue.'
            : status === 'rejected'
              ? 'Your account stays blocked. Read the reason below before you send another request.'
              : 'A reviewer is checking your request. Most reviews finish in 24 to 48 hours.'}
        </Text>
      </View>

      <InfoCard
        rows={[
          { label: 'Appeal ID', value: `#${appeal.id}` },
          { label: 'Submitted', value: formatStatusDateTime(appeal.submittedAt) },
          {
            label: 'Reviewed',
            value: appeal.reviewedAt ? formatStatusDateTime(appeal.reviewedAt) : 'Pending',
          },
          {
            label: 'Decision',
            value:
              status === 'approved'
                ? 'Approved'
                : status === 'rejected'
                  ? 'Rejected'
                  : 'Pending',
          },
        ]}
      />

      <Text style={styles.sectionTitle}>Timeline</Text>
      <View style={styles.timelineCard}>
        <TimelineRow
          title="Appeal Submitted"
          body={formatStatusDateTime(appeal.submittedAt)}
          state="complete"
          last={false}
        />
        <TimelineRow
          title="Under Review"
          body={
            status === 'pending'
              ? 'Waiting for a moderator'
              : `Review started${appeal.reviewedAt ? ` · ${formatStatusDateTime(appeal.reviewedAt)}` : ''}`
          }
          state={status === 'pending' ? 'current' : 'complete'}
          last={false}
        />
        <TimelineRow
          title="Decision"
          body={
            status === 'pending'
              ? 'Pending'
              : status === 'approved'
                ? 'Approved · account restored'
                : 'Rejected · restriction remains'
          }
          state={status === 'pending' ? 'pending' : status === 'approved' ? 'complete' : 'rejected'}
          last
        />
      </View>

      {status === 'approved' ? (
        <>
          <InlineNotice tone="success">
            Welcome back! Your posts, comments and messages are available again.
          </InlineNotice>
          <SuspendedButton
            label="Back to Feed"
            onPress={() => {
              void completeRestore().finally(() => router.replace('/feed'));
            }}
            icon="home-outline"
          />
        </>
      ) : null}

      {status === 'rejected' ? (
        <>
          <InlineNotice tone="error">
            {appeal.reason ?? 'The content still breaks the Community Guidelines.'}
          </InlineNotice>
          <SuspendedButton
            label="Submit New Appeal"
            onPress={() => router.push('/account/suspended/appeal?reappeal=1' as never)}
            icon="add-circle-outline"
          />
          <SuspendedButton
            label="Download Your Data"
            variant="secondary"
            onPress={() => setDownloadOpen(true)}
            icon="download-outline"
          />
          <SuspendedButton
            label="Delete Account"
            variant="danger"
            onPress={() => router.push('/settings/account/delete')}
            icon="trash-outline"
          />
          <Text style={styles.note}>Only submit a new appeal when you have new evidence.</Text>
        </>
      ) : null}

      {status === 'pending' ? (
        <InlineNotice tone="warning">
          Do not send the same documents again. A duplicate request can slow the review.
        </InlineNotice>
      ) : null}

      <SuspendedButton
        label="Back to Account"
        variant="ghost"
        onPress={() => router.replace('/account/suspended' as never)}
      />

      <DownloadDataSheet
        visible={downloadOpen}
        onClose={() => setDownloadOpen(false)}
        defaultEmail=""
      />
    </SuspendedPage>
  );
}

function TimelineRow({
  title,
  body,
  state,
  last,
}: {
  title: string;
  body: string;
  state: 'complete' | 'current' | 'pending' | 'rejected';
  last: boolean;
}) {
  const color =
    state === 'rejected'
      ? SUSPENDED.red
      : state === 'pending'
        ? SUSPENDED.border
        : state === 'current'
          ? SUSPENDED.yellowText
          : SUSPENDED.green;
  return (
    <View style={styles.timelineRow}>
      <View style={styles.timelineRail}>
        <View
          style={[
            styles.timelineDot,
            {
              backgroundColor: state === 'pending' ? '#FFFFFF' : color,
              borderColor: color,
            },
          ]}>
          {state === 'complete' ? <Ionicons name="checkmark" size={12} color="#FFFFFF" /> : null}
          {state === 'rejected' ? <Ionicons name="close" size={12} color="#FFFFFF" /> : null}
        </View>
        {!last ? <View style={[styles.timelineLine, { backgroundColor: SUSPENDED.border }]} /> : null}
      </View>
      <View style={styles.timelineBody}>
        <Text style={styles.timelineTitle}>{title}</Text>
        <Text style={styles.timelineCopy}>{body}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  refresh: { color: SUSPENDED.blue, fontSize: 13, fontWeight: '700', paddingHorizontal: 8 },
  emptyIcon: {
    alignSelf: 'center',
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: SUSPENDED.secondaryBg,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
  },
  statusCard: {
    width: '100%',
    borderRadius: 12,
    padding: 20,
    alignItems: 'center',
    gap: 8,
  },
  statusTitle: { fontSize: 22, fontWeight: '700', textAlign: 'center' },
  statusCopy: { fontSize: 14, lineHeight: 20, textAlign: 'center' },
  sectionTitle: { color: SUSPENDED.text, fontSize: 14, fontWeight: '700', marginTop: 3 },
  timelineCard: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: SUSPENDED.border,
    borderRadius: 10,
    padding: 14,
  },
  timelineRow: { flexDirection: 'row', gap: 12 },
  timelineRail: { width: 22, alignItems: 'center' },
  timelineDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timelineLine: { width: 2, flex: 1, minHeight: 26, marginVertical: 3 },
  timelineBody: { flex: 1, paddingBottom: 18 },
  timelineTitle: { color: SUSPENDED.text, fontSize: 14, fontWeight: '600' },
  timelineCopy: { color: SUSPENDED.secondary, fontSize: 12, lineHeight: 17, marginTop: 3 },
  note: { color: SUSPENDED.secondary, fontSize: 11, textAlign: 'center', lineHeight: 16 },
});
