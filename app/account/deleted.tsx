/**
 * Deleted account — /account/deleted
 *
 * Deep links:
 *   instaclone://account/deleted
 *   https://instaclone.app/account/deleted
 *   /account/deleted?type=permanent       preview after the 30 days
 *
 * `pending_deletion` is the 30-day window: log in to cancel, download data or
 * create a new account. `deleted` is permanent: the only action is Create New
 * Account, and the username is free for other people.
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
  DELETED_DATA_HELP_URL,
  DELETED_HELP_URL,
  deletionInfoRows,
} from '@/data/mockDeleted';
import { useAccountDeleteStore } from '@/store/accountDeleteStore';
import { go, goReplace } from '@/utils/navigation';

export default function DeletedAccountScreen() {
  const params = useLocalSearchParams<{ username?: string; type?: string; preview?: string }>();
  const info = useAccountDeleteStore((state) => state.info);
  const hydrated = useAccountDeleteStore((state) => state.hydrated);
  const requestDownload = useAccountDeleteStore((state) => state.requestDownload);
  const expireIfDue = useAccountDeleteStore((state) => state.expireIfDue);
  const seedPreview = useAccountDeleteStore((state) => state.seedPreview);
  const [downloading, setDownloading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const leaving = useRef(false);

  const permanentPreview = params.type === 'permanent' || params.type === 'deleted';
  const countdown = useDeletedCountdown(info?.deleteAt);
  const permanent = info?.status === 'deleted';

  useEffect(() => {
    if (!hydrated || info) return;
    seedPreview(
      permanentPreview ? 'deleted' : 'pending_deletion',
      typeof params.username === 'string' ? params.username : undefined
    );
  }, [hydrated, info, params.username, permanentPreview, seedPreview]);

  useEffect(() => {
    if (!info) return;
    if (info.status === 'deactivated') goReplace('/account/deactivated');
  }, [info]);

  useEffect(() => {
    if (!info || info.status !== 'pending_deletion' || !countdown.expired || leaving.current) return;
    leaving.current = true;
    void expireIfDue().then((changed) => {
      if (!changed) leaving.current = false;
    });
  }, [countdown.expired, expireIfDue, info]);

  if (!info) {
    return (
      <DeletedScreen scroll={false} contentStyle={styles.loading}>
        <ActivityIndicator color={DELETED_COLORS.primary} />
      </DeletedScreen>
    );
  }

  const rows = deletionInfoRows(info);

  const login = () => {
    go(`/login?username=${encodeURIComponent(info.username)}&cancelDeletion=1`);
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
      `Archive link sent to ${result.info?.downloadEmail ?? info.email}. It expires in 4 days.`
    );
  };

  return (
    <DeletedScreen contentStyle={styles.page}>
      <GoneIllustration kind="deleted" />
      <DeletedTitle>
        {permanent ? 'This account has been permanently deleted' : 'Your account has been deleted'}
      </DeletedTitle>
      <DeletedBody>
        {permanent
          ? `@${info.username} no longer exists. Its profile, photos, comments, likes and followers were permanently deleted. The username is available to other people.`
          : `Your account is scheduled for permanent deletion on ${rows[1].value}. You have 30 days to log in and cancel deletion.`}
      </DeletedBody>

      {permanent ? null : (
        <>
          <CountdownCard
            headline={`Permanently deleted in ${countdownHeadline(countdown)}`}
            detail={`${countdownText(countdown)} · Log in before ${rows[1].value} to cancel`}
          />
          <DeletedInfoCard rows={rows} />
        </>
      )}

      {permanent ? (
        <View style={styles.actions}>
          <DeletedButton
            label="Create New Account"
            variant="black"
            icon="person-add-outline"
            onPress={() => go('/signup?from=deleted')}
          />
          <DeletedLink
            label="Help Center"
            onPress={() => {
              Linking.openURL(DELETED_HELP_URL).catch(() =>
                setError('Could not open the Help Center.')
              );
            }}
          />
        </View>
      ) : (
        <View style={styles.actions}>
          <DeletedButton
            label="Log In to Cancel Deletion"
            variant="primary"
            icon="log-in-outline"
            onPress={login}
          />
          <DeletedButton
            label="Create New Account"
            variant="black"
            onPress={() => go('/signup?from=deleted')}
          />
          <DeletedButton
            label={downloading ? 'Sending request…' : 'Download Your Data (Before Deletion)'}
            variant="grey"
            icon="cloud-download-outline"
            busy={downloading}
            onPress={() => void download()}
          />
          <DeletedLink label="Help Center" onPress={() => Linking.openURL(DELETED_HELP_URL).catch(() => {})} />
        </View>
      )}

      {message ? <Text style={styles.success}>{message}</Text> : null}
      <DeletedError message={error} />
      <DeletedFootnote>
        {permanent
          ? 'Permanent deletion cannot be undone. Create a new account to use Instagram again.'
          : 'Your archive holds your photos, videos, comments, messages and profile details.'}
      </DeletedFootnote>
      {permanent ? null : (
        <DeletedLink
          label="What happens to my data?"
          onPress={() => Linking.openURL(DELETED_DATA_HELP_URL).catch(() => {})}
        />
      )}
      {info.preview ? (
        <DeletedLink label="Back to the app" onPress={() => goReplace('/home')} />
      ) : null}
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
