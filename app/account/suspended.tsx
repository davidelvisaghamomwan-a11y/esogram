/**
 * Suspended account — /account/suspended
 * Deep link: instaclone://account/suspended
 *
 * The page blocks all normal use until an appeal is approved or the temporary
 * suspension ends. `?type=permanent` opens the permanent copy.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  ACTION_META,
  SUSPENDED_HELP_URL,
  formatStatusDate,
  suspendedDescription,
} from '@/data/mockSuspended';
import { useProfileStore } from '@/store/profileStore';
import { useSuspendedStore } from '@/store/suspendedStore';
import { DownloadDataSheet } from '@/components/suspended/DownloadDataSheet';
import {
  BlockedActionsList,
  BodyText,
  CountdownCard,
  InfoCard,
  InlineNotice,
  SUSPENDED,
  StatusPill,
  SuspendedButton,
  SuspendedHeader,
  SuspendedPage,
  SuspendedTitle,
  WarningIllustration,
} from '@/components/suspended/ui';

export default function SuspendedScreen() {
  const params = useLocalSearchParams<{ type?: string }>();
  const me = useProfileStore((state) => state.me);
  const info = useSuspendedStore((state) => state.suspendedInfo);
  const status = useSuspendedStore((state) => state.status);
  const appeal = useSuspendedStore((state) => state.appeal);
  const preview = useSuspendedStore((state) => state.preview);
  const seedPreview = useSuspendedStore((state) => state.seedPreview);
  const logout = useSuspendedStore((state) => state.logout);
  const [downloadOpen, setDownloadOpen] = useState(false);

  const requestedType = params.type === 'permanent' ? 'permanent' : undefined;

  useEffect(() => {
    if (!info || (requestedType && info.type !== requestedType) || (status !== 'suspended' && !info)) {
      seedPreview('suspended', requestedType ?? 'temporary');
    }
  }, [info, requestedType, seedPreview, status]);

  const current = useMemo(
    () =>
      info ?? {
        id: 'suspended-preview',
        username: me,
        type: 'temporary' as const,
        reason: 'Spam',
        reasonDetail: 'Automated behavior and repeated unwanted contact',
        suspendedAt: new Date().toISOString(),
        restoreAt: new Date(Date.now() + 86_400_000).toISOString(),
        appealDeadline: new Date(Date.now() + 30 * 86_400_000).toISOString(),
        violationsCount: 3,
      },
    [info, me]
  );

  const confirmLogout = () => {
    Alert.alert('Log out?', 'You can sign in again to check your account status.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Log Out',
        style: 'destructive',
        onPress: () => {
          void logout().finally(() => router.replace('/login'));
        },
      },
    ]);
  };

  const openAppeal = () => {
    if (appeal?.status === 'pending') router.push('/account/suspended/status' as never);
    else if (appeal?.status === 'rejected') router.push('/account/suspended/status' as never);
    else if (appeal?.status === 'approved') router.replace('/feed');
    else router.push('/account/suspended/appeal' as never);
  };

  const rows = [
    { label: 'Reason', value: `${current.reason} - ${current.reasonDetail}` },
    { label: 'Suspended On', value: formatStatusDate(current.suspendedAt) },
    {
      label: 'Restore On',
      value: current.restoreAt ? formatStatusDate(current.restoreAt) : 'Not scheduled',
    },
    { label: 'Appeal Deadline', value: formatStatusDate(current.appealDeadline) },
    { label: 'Violations', value: String(current.violationsCount) },
  ];

  return (
    <SuspendedPage>
      <SuspendedHeader
        right={
          <Pressable onPress={confirmLogout} accessibilityRole="button" accessibilityLabel="Log out">
            <Text style={styles.logout}>Log Out</Text>
          </Pressable>
        }
      />

      <WarningIllustration />
      <SuspendedTitle>Your account has been suspended</SuspendedTitle>
      <BodyText>{suspendedDescription(current)}</BodyText>

      {preview ? (
        <InlineNotice tone="info">
          Preview mode. This link shows the suspended page, but it does not block this device.
        </InlineNotice>
      ) : null}

      {appeal ? (
        <View style={styles.appealRow}>
          <StatusPill
            label={
              appeal.status === 'pending'
                ? 'Appeal under review'
                : appeal.status === 'approved'
                  ? 'Appeal approved'
                  : 'Appeal rejected'
            }
            tone={appeal.status}
          />
          {appeal.status === 'pending' ? (
            <Pressable onPress={() => router.push('/account/suspended/status' as never)}>
              <Text style={styles.appealLink}>View status</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      <InfoCard rows={rows} />

      {current.type === 'temporary' && current.restoreAt ? (
        <CountdownCard target={current.restoreAt} label="Restores in:" />
      ) : (
        <CountdownCard target={current.appealDeadline} label="Review request closes in:" />
      )}

      <Text style={styles.sectionTitle}>What you can&apos;t do</Text>
      <BlockedActionsList
        blocked={(['post', 'comment', 'like', 'follow', 'dm', 'live'] as const).map((key) => ({
          key,
          label: ACTION_META[key].label,
        }))}
      />

      <View style={styles.actions}>
        <SuspendedButton
          label={appeal?.status === 'pending' ? 'View Appeal Status' : 'Request Review'}
          onPress={openAppeal}
          icon="document-text-outline"
        />
        <SuspendedButton
          label="Learn More"
          variant="secondary"
          onPress={() => router.push('/account/suspended/learn' as never)}
          icon="help-circle-outline"
        />
        <SuspendedButton
          label="Log Out"
          variant="secondary"
          onPress={confirmLogout}
          icon="log-out-outline"
        />
        <SuspendedButton
          label="Download Your Data"
          variant="ghost"
          onPress={() => setDownloadOpen(true)}
          icon="download-outline"
        />
      </View>

      <View style={styles.footer}>
        <Text style={styles.footerText}>
          If you think this was a mistake, request a review.
        </Text>
        <Pressable
          onPress={() => void Linking.openURL(SUSPENDED_HELP_URL).catch(() => {})}
          accessibilityRole="link"
          accessibilityLabel="Open the Help Center">
          <Text style={styles.footerLink}>Help Center</Text>
        </Pressable>
      </View>

      <DownloadDataSheet
        visible={downloadOpen}
        onClose={() => setDownloadOpen(false)}
        defaultEmail=""
      />
    </SuspendedPage>
  );
}

const styles = StyleSheet.create({
  logout: { color: SUSPENDED.blue, fontSize: 14, fontWeight: '700', paddingHorizontal: 8 },
  appealRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  appealLink: { color: SUSPENDED.blue, fontSize: 13, fontWeight: '700' },
  sectionTitle: { color: SUSPENDED.text, fontSize: 14, fontWeight: '700', marginTop: 4 },
  actions: { width: '100%', gap: 10, marginTop: 2 },
  footer: { alignItems: 'center', gap: 7, paddingTop: 10 },
  footerText: { color: SUSPENDED.secondary, fontSize: 13, textAlign: 'center' },
  footerLink: { color: SUSPENDED.blue, fontSize: 13, fontWeight: '700' },
});
