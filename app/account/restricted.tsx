/**
 * Restricted account — /account/restricted
 * Deep link: esogram://account/restricted
 *
 * A restriction is softer than a suspension: the feed stays open, the yellow
 * banner stays visible, and only the actions in `blockedActions` stop.
 */
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  ACTION_META,
  demoRestrictedInfo,
  formatStatusDate,
  restrictedDescription,
} from '@/data/mockSuspended';
import { useProfileStore } from '@/store/profileStore';
import { useSuspendedStore } from '@/store/suspendedStore';
import { DownloadDataSheet } from '@/components/suspended/DownloadDataSheet';
import {
  BodyText,
  CountdownCard,
  InfoCard,
  InlineNotice,
  RestrictedActionsList,
  SUSPENDED,
  StatusPill,
  SuspendedButton,
  SuspendedHeader,
  SuspendedPage,
  SuspendedTitle,
} from '@/components/suspended/ui';

export default function RestrictedScreen() {
  const me = useProfileStore((state) => state.me);
  const info = useSuspendedStore((state) => state.restrictedInfo);
  const status = useSuspendedStore((state) => state.status);
  const appeal = useSuspendedStore((state) => state.appeal);
  const preview = useSuspendedStore((state) => state.preview);
  const seedPreview = useSuspendedStore((state) => state.seedPreview);
  const logout = useSuspendedStore((state) => state.logout);
  const [downloadOpen, setDownloadOpen] = useState(false);

  useEffect(() => {
    if (!info || status !== 'restricted') seedPreview('restricted');
  }, [info, seedPreview, status]);

  const current = info ?? demoRestrictedInfo();
  const blocked = current.blockedActions;
  const rows = [
    { label: 'Reason', value: `${current.reason} - ${current.reasonDetail}` },
    { label: 'Restriction ends', value: formatStatusDate(current.restrictedUntil) },
    { label: 'Can browse', value: 'Yes' },
    { label: 'Can view profiles', value: 'Yes' },
  ];

  const actions = (['post', 'comment', 'like', 'follow', 'dm', 'live'] as const).map((key) => ({
    key,
    label: ACTION_META[key].label,
    icon: ACTION_META[key].icon,
    detail: ACTION_META[key].detail,
    allowed: !blocked.includes(key),
  }));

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

  return (
    <SuspendedPage>
      <SuspendedHeader
        title="Restricted account"
        onBack={() => router.back()}
        backFallback="/feed"
        right={
          <Pressable onPress={confirmLogout} accessibilityRole="button" accessibilityLabel="Log out">
            <Text style={styles.logout}>Log Out</Text>
          </Pressable>
        }
      />

      <View style={styles.icon}>
        <Ionicons name="warning" size={58} color={SUSPENDED.yellowText} />
      </View>
      <SuspendedTitle>Your account is restricted</SuspendedTitle>
      <BodyText>{restrictedDescription(current)}</BodyText>

      {preview ? (
        <InlineNotice tone="info">
          Preview mode. This page does not apply the restriction to this device.
        </InlineNotice>
      ) : null}

      {appeal ? (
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
      ) : null}

      <InfoCard rows={rows} />
      <CountdownCard target={current.restrictedUntil} label="Restriction ends in:" red={false} />

      <Text style={styles.sectionTitle}>Restricted actions</Text>
      <RestrictedActionsList actions={actions} />

      <InlineNotice tone="warning">
        When you tap a blocked action, the app shows a toast and does not send the action.
      </InlineNotice>

      <View style={styles.actions}>
        <SuspendedButton
          label={appeal?.status === 'pending' ? 'View Appeal Status' : 'Request Review'}
          onPress={() =>
            appeal?.status
              ? router.push('/account/suspended/status' as never)
              : router.push('/account/suspended/appeal?from=restricted' as never)
          }
          icon="document-text-outline"
        />
        <SuspendedButton
          label="Learn More"
          variant="secondary"
          onPress={() => router.push('/account/restricted/learn' as never)}
          icon="help-circle-outline"
        />
        <SuspendedButton
          label="Continue Browsing"
          variant="secondary"
          onPress={() => router.replace('/feed')}
          icon="compass-outline"
        />
        <SuspendedButton
          label="Download Your Data"
          variant="ghost"
          onPress={() => setDownloadOpen(true)}
          icon="download-outline"
        />
      </View>

      <Text style={styles.footer}>
        @{me} keeps its old posts and followers. New blocked actions wait until the restriction
        ends.
      </Text>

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
  icon: {
    alignSelf: 'center',
    width: 112,
    height: 112,
    borderRadius: 56,
    backgroundColor: SUSPENDED.yellowBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitle: { color: SUSPENDED.text, fontSize: 14, fontWeight: '700', marginTop: 4 },
  actions: { gap: 10, marginTop: 2 },
  footer: {
    color: SUSPENDED.secondary,
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
    paddingTop: 8,
  },
});
