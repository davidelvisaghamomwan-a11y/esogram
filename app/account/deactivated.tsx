/**
 * Deactivated account — /account/deactivated
 *
 * Deep links:
 *   instaclone://account/deactivated
 *   https://instaclone.app/account/deactivated
 *   /account/deactivated?username=alex_travels
 *
 * Full screen, no tab bar and no feed. The only ways out are:
 *   [Log In Again] -> /login?username=...&reactivate=1
 *   [Create New Account] -> /signup
 *   [Download Your Data] -> POST /data/download
 *   [Help Center] -> the public help page
 */
import * as Haptics from 'expo-haptics';
import * as Linking from 'expo-linking';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import {
  CountdownCard,
  DeletedBody,
  DeletedButton,
  DeletedError,
  DeletedFootnote,
  DeletedInfoCard,
  DeletedLink,
  DeletedScreen,
  DeletedTitle,
  GoneIllustration,
  useDeletedCountdown,
  DELETED_COLORS,
} from '@/components/deleted/ui';
import {
  countdownHeadline,
  countdownText,
  DELETED_HELP_URL,
  deletionDataSaved,
  deletionInfoRows,
} from '@/data/mockDeleted';
import { useAccountDeleteStore } from '@/store/accountDeleteStore';
import { go, goReplace } from '@/utils/navigation';

export default function DeactivatedAccountScreen() {
  const params = useLocalSearchParams<{ username?: string; preview?: string }>();
  const info = useAccountDeleteStore((state) => state.info);
  const hydrated = useAccountDeleteStore((state) => state.hydrated);
  const busy = useAccountDeleteStore((state) => state.busy);
  const seedPreview = useAccountDeleteStore((state) => state.seedPreview);
  const requestDownload = useAccountDeleteStore((state) => state.requestDownload);
  const expireIfDue = useAccountDeleteStore((state) => state.expireIfDue);
  const [downloading, setDownloading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const leaving = useRef(false);

  const countdown = useDeletedCountdown(info?.deleteAt);

  // A cold deep link on a fresh install needs a row before the page can draw.
  useEffect(() => {
    if (!hydrated || info) return;
    seedPreview('deactivated', typeof params.username === 'string' ? params.username : undefined);
  }, [hydrated, info, params.username, seedPreview]);

  // The page belongs to one state. Move to the right page if the state changed.
  useEffect(() => {
    if (!info) return;
    if (info.status === 'pending_deletion' || info.status === 'deleted') {
      goReplace('/account/deleted');
    }
  }, [info]);

  // At the end of the 30 days the brief makes the deactivated account permanent.
  useEffect(() => {
    if (!info || info.status !== 'deactivated' || !countdown.expired || leaving.current) return;
    leaving.current = true;
    void expireIfDue().then((changed) => {
      if (changed) goReplace('/account/deleted');
      else leaving.current = false;
    });
  }, [countdown.expired, expireIfDue, info]);

  if (!info || info.status !== 'deactivated') {
    return (
      <DeletedScreen scroll={false} contentStyle={styles.loading}>
        <ActivityIndicator color={DELETED_COLORS.primary} />
      </DeletedScreen>
    );
  }

  const login = () => {
    go(
      `/login?username=${encodeURIComponent(info.username)}&reactivate=1`
    );
  };

  const download = async () => {
    setError(null);
    setMessage(null);
    setDownloading(true);
    const result = await requestDownload(info.email);
    setDownloading(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setMessage(
      `We sent the archive link to ${result.info?.downloadEmail ?? info.email}. The link expires in 4 days.`
    );
  };

  const help = () => {
    Linking.openURL(DELETED_HELP_URL).catch(() => setError('Could not open the Help Center.'));
  };

  return (
    <DeletedScreen contentStyle={styles.page}>
      <GoneIllustration kind="deactivated" />
      <DeletedTitle>Your account has been deactivated</DeletedTitle>
      <DeletedBody>
        Hi @{info.username}, you deactivated your account on{' '}
        {deletionInfoRows(info)[0].value}. Your profile and posts are hidden. Log in again to
        reactivate.
      </DeletedBody>

      <CountdownCard
        headline={`You have ${countdownHeadline(countdown)} left to reactivate`}
        detail={`${countdownText(countdown)} · Reactivate by ${deletionInfoRows(info)[1].value}`}
      />

      <DeletedInfoCard rows={deletionInfoRows(info)} />

      <View style={styles.actions}>
        <DeletedButton
          label="Log In Again"
          variant="primary"
          icon="log-in-outline"
          onPress={login}
          accessibilityLabel={`Log in again as ${info.username}`}
        />
        <DeletedButton label="Create New Account" variant="black" onPress={() => go('/signup')} />
        <DeletedButton
          label={downloading ? 'Sending request…' : 'Download Your Data'}
          variant="grey"
          icon="cloud-download-outline"
          busy={downloading}
          disabled={busy}
          onPress={() => void download()}
        />
        <DeletedLink label="Help Center" onPress={help} />
        {info.preview ? (
          <DeletedLink label="Back to the app" onPress={() => goReplace('/home')} />
        ) : null}
      </View>

      {message ? <Text style={styles.success}>{message}</Text> : null}
      <DeletedError message={error} />
      <DeletedFootnote>
        Deactivation is temporary. Your data is saved for 30 days
        {deletionDataSaved(info) ? ' and comes back when you log in' : ''}.
      </DeletedFootnote>
    </DeletedScreen>
  );
}

const styles = StyleSheet.create({
  page: { paddingTop: 12 },
  loading: { alignItems: 'center', justifyContent: 'center' },
  actions: { gap: 12, marginTop: 2 },
  success: {
    fontSize: 13,
    lineHeight: 18,
    color: DELETED_COLORS.green,
    textAlign: 'center',
  },
});
