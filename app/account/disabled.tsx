/**
 * Disabled account — /account/disabled
 *
 * Deep links:
 *   instaclone://account/disabled
 *   https://instaclone.app/account/disabled
 *   instaclone://account/disabled?type=permanent   (preview another state)
 *
 * This is the page the root guard opens after a 403. It is full-screen: no tab
 * bar and no back route into the feed. The only exits are an appeal, Learn More,
 * Download Your Data or Log Out.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  countdownCaption,
  countdownTarget,
  countdownText,
  demoDisabledInfo,
  disabledInfoRows,
  disabledTitle,
  disabledTypeFromParam,
  DISABLED_HELP_URL,
  formatDisabledDate,
  isAppealable,
  isPast,
  type DisabledInfo,
} from '@/data/mockDisabled';
import { useDisabledStore } from '@/store/disabledStore';
import { useAccountStore } from '@/store/accountStore';
import {
  finishApprovedAppeal,
  logOutDisabledAccount,
  reactivateDeactivatedAccount,
} from '@/lib/disabledActions';
import {
  ActionButton,
  CountdownCard,
  DISABLED,
  DisabledHeader,
  DisabledPage,
  InfoCard,
  InlineNotice,
  PageTitle,
  StatusPill,
  TextLink,
  WarningIllustration,
  useCountdownMs,
} from '@/components/disabled/ui';
import { go, goReplace } from '@/utils/navigation';

export default function DisabledAccountScreen() {
  const params = useLocalSearchParams<{ type?: string }>();
  const stored = useDisabledStore((state) => state.info);
  const setDisabled = useDisabledStore((state) => state.setDisabled);
  const completeRestore = useDisabledStore((state) => state.completeRestore);
  const requestDataDownload = useDisabledStore((state) => state.requestDataDownload);
  const email = useAccountStore(
    (state) => state.accounts.find((account) => account.id === state.activeId)?.email ?? ''
  );

  const preview = useMemo(
    () => demoDisabledInfo(disabledTypeFromParam(params.type)),
    [params.type]
  );
  const info: DisabledInfo = stored ?? preview;
  const isPreview = !stored;
  const left = useCountdownMs(countdownTarget(info));
  const [downloading, setDownloading] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  // Temporary and suspended accounts restore without an appeal. The page
  // refreshes only when the stored restriction is real; a preview link stays
  // visible so the design can be inspected.
  useEffect(() => {
    if (!stored) return;
    if (stored.type === 'self') return;
    if (stored.restoreAt && left <= 0) {
      void completeRestore().then(() => goReplace('/login'));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left, stored?.id]);

  const confirmLogout = () => {
    Alert.alert('Log out?', 'You will need to log in again on this device.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Log Out',
        style: 'destructive',
        onPress: async () => {
          setLoggingOut(true);
          await logOutDisabledAccount().catch(() => {});
          setLoggingOut(false);
          goReplace('/login');
        },
      },
    ]);
  };

  const download = async () => {
    if (!email) {
      Alert.alert('No email on file', 'Add an email in Account Center, then try again.');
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

  const openAppeal = () => {
    if (isPreview) setDisabled(info);
    go('/account/disabled/appeal');
  };

  const openStatus = () => go('/account/disabled/status');

  const reactivate = async () => {
    await reactivateDeactivatedAccount();
    goReplace('/login');
  };

  const loginAgain = async () => {
    await finishApprovedAppeal();
    goReplace('/login');
  };

  const primary = (() => {
    if (info.type === 'self') {
      return { label: 'Reactivate account', onPress: reactivate, icon: 'person-add-outline' as const };
    }
    if (info.appealStatus === 'pending') {
      return { label: 'Check appeal status', onPress: openStatus, icon: 'time-outline' as const };
    }
    if (info.appealStatus === 'approved') {
      return { label: 'Log In Again', onPress: loginAgain, icon: 'log-in-outline' as const };
    }
    if (info.appealStatus === 'rejected') {
      return { label: 'Appeal status', onPress: openStatus, icon: 'document-text-outline' as const };
    }
    if (info.type === 'suspended') return null;
    if (isAppealable(info)) {
      return { label: 'Request Review', onPress: openAppeal, icon: 'mail-outline' as const };
    }
    return null;
  })();

  const deadlineClosed =
    info.type === 'permanent' &&
    info.appealStatus === 'none' &&
    isPast(info.appealDeadline);

  return (
    <DisabledPage
      centered
      footer={
        <View style={styles.footer}>
          <Text style={styles.footerText}>
            {info.appealStatus === 'none'
              ? 'If you think this was a mistake, request a review.'
              : info.appealStatus === 'pending'
                ? 'Our team reviews appeals in 24–48 hours.'
                : info.appealStatus === 'approved'
                  ? 'Your account is restored. Log in to continue.'
                  : 'You can send a new review only when you have new evidence.'}
          </Text>
          <TextLink
            label="Help Center"
            onPress={() =>
              void Linking.openURL(DISABLED_HELP_URL).catch(() =>
                Alert.alert('Could not open Help Center', 'Check your connection and try again.')
              )
            }
          />
        </View>
      }>
      <DisabledHeader
        right={
          <Pressable
            onPress={confirmLogout}
            disabled={loggingOut}
            style={styles.logoutTop}
            accessibilityRole="button"
            accessibilityLabel="Log out">
            <Ionicons name="close" size={19} color={DISABLED.text} />
            <Text style={styles.logoutTopText}>{loggingOut ? 'Logging out…' : 'Log Out'}</Text>
          </Pressable>
        }
      />

      <WarningIllustration />

      <PageTitle>{disabledTitle(info)}</PageTitle>
      <Description info={info} />

      {info.appealStatus !== 'none' ? (
        <StatusPill
          label={
            info.appealStatus === 'pending'
              ? 'Under review'
              : info.appealStatus === 'approved'
                ? 'Appeal approved'
                : 'Appeal rejected'
          }
          tone={
            info.appealStatus === 'pending'
              ? 'pending'
              : info.appealStatus === 'approved'
                ? 'approved'
                : 'rejected'
          }
        />
      ) : null}

      {countdownTarget(info) && (info.type !== 'permanent') ? (
        <CountdownCard
          target={countdownTarget(info)!}
          caption={countdownCaption(info)}
          value={
            left > 0
              ? countdownText(left)
              : info.type === 'self'
                ? 'Deleting now…'
                : 'Restoring now…'
          }
        />
      ) : null}

      <InfoCard rows={disabledInfoRows(info)} />

      {deadlineClosed ? (
        <InlineNotice>
          The 30-day appeal window closed on {formatDisabledDate(info.appealDeadline)}. The
          account is scheduled for permanent deletion.
        </InlineNotice>
      ) : null}

      {info.type === 'suspended' ? (
        <InlineNotice tone="info">
          No appeal is needed. You can log in after the timer ends.
        </InlineNotice>
      ) : null}

      <View style={styles.actions}>
        {primary ? (
          <ActionButton
            label={primary.label}
            icon={primary.icon}
            onPress={primary.onPress}
          />
        ) : null}
        <ActionButton
          label="Learn More"
          variant="secondary"
          icon="information-circle-outline"
          onPress={() => go('/account/disabled/learn')}
        />
        <ActionButton
          label="Download Your Data"
          variant="secondary"
          icon="download-outline"
          loading={downloading}
          onPress={() => void download()}
        />
        <ActionButton
          label="Log Out"
          variant="ghost"
          loading={loggingOut}
          onPress={confirmLogout}
        />
      </View>

      {info.type === 'self' ? (
        <Text style={styles.smallNote}>
          If you do not reactivate by {formatDisabledDate(info.dataRemovalAt)}, your data will be
          deleted.
        </Text>
      ) : null}

    </DisabledPage>
  );
}

function Description({ info }: { info: DisabledInfo }) {
  const strong = { fontWeight: '700' as const, color: DISABLED.text };
  let content;
  if (info.type === 'self') {
    content = (
      <>
        Your profile, photos and messages stay safe for 30 days. Reactivate before{' '}
        <Text style={strong}>{formatDisabledDate(info.dataRemovalAt)}</Text> to keep them.
      </>
    );
  } else if (info.type === 'permanent') {
    content = (
      <>
        Your account was permanently disabled for repeated violations. You can request a review
        within 30 days, until <Text style={strong}>{formatDisabledDate(info.appealDeadline)}</Text>.
      </>
    );
  } else if (info.type === 'suspended') {
    content = (
      <>
        Your account is temporarily suspended for spam. You can log in again after 24 hours, on{' '}
        <Text style={strong}>{formatDisabledDate(info.restoreAt)}</Text>.
      </>
    );
  } else {
    content = (
      <>
        Your account was disabled for violating our Community Guidelines on{' '}
        <Text style={strong}>{formatDisabledDate(info.disabledAt)}</Text>. It will be restored on{' '}
        <Text style={strong}>{formatDisabledDate(info.restoreAt)}</Text>.
      </>
    );
  }
  return <Text style={styles.description}>{content}</Text>;
}

const styles = StyleSheet.create({
  logoutTop: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
  },
  logoutTopText: { color: DISABLED.text, fontSize: 13, fontWeight: '700' },
  description: {
    width: '100%',
    color: DISABLED.secondary,
    fontSize: 15,
    lineHeight: 21,
    textAlign: 'center',
  },
  actions: { width: '100%', gap: 12, marginTop: 2 },
  footer: { width: '100%', alignItems: 'center', gap: 4, marginTop: 10 },
  footerText: {
    color: DISABLED.secondary,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    paddingHorizontal: 4,
  },
  smallNote: {
    color: DISABLED.muted,
    fontSize: 12,
    lineHeight: 17,
    textAlign: 'center',
  },
});
