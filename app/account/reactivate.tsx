/**
 * Reactivate account — /account/reactivate
 *
 * Deep links:
 *   instaclone://account/reactivate
 *   https://instaclone.app/account/reactivate
 *   /account/reactivate?username=alex_travels
 *
 * Deactivated: log in -> POST /account/reactivate -> /feed.
 * Pending deletion: the same route cancels the deletion after an alert.
 * Permanently deleted: no form, only Create New Account.
 */
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import {
  DeletedBody,
  DeletedButton,
  DeletedError,
  DeletedFootnote,
  DeletedHeader,
  DeletedInput,
  DeletedLabel,
  DeletedLink,
  DeletedPasswordField,
  DeletedScreen,
  DeletedTitle,
  GoneIllustration,
  DELETED_COLORS,
} from '@/components/deleted/ui';
import { deletionInfoRows, formatDeletedDate } from '@/data/mockDeleted';
import { restoreDeletedAccountSession } from '@/lib/deletedActions';
import { useNotificationStore } from '@/store/notificationStore';
import { useAccountDeleteStore } from '@/store/accountDeleteStore';
import { go, goBack, goReplace } from '@/utils/navigation';
import { confirm } from '@/utils/confirm';

export default function ReactivateAccountScreen() {
  const params = useLocalSearchParams<{ username?: string }>();
  const info = useAccountDeleteStore((state) => state.info);
  const hydrated = useAccountDeleteStore((state) => state.hydrated);
  const busy = useAccountDeleteStore((state) => state.busy);
  const seedPreview = useAccountDeleteStore((state) => state.seedPreview);
  const reactivate = useAccountDeleteStore((state) => state.reactivate);
  const [identifier, setIdentifier] = useState(
    typeof params.username === 'string' ? params.username : 'alex_travels'
  );
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!hydrated || info) return;
    seedPreview('deactivated', typeof params.username === 'string' ? params.username : undefined);
  }, [hydrated, info, params.username, seedPreview]);

  useEffect(() => {
    if (info?.username) setIdentifier(info.username);
  }, [info?.username]);

  if (!info) {
    return (
      <DeletedScreen scroll={false} contentStyle={styles.loading}>
        <ActivityIndicator color={DELETED_COLORS.primary} />
      </DeletedScreen>
    );
  }

  if (info.status === 'deleted') {
    return (
      <DeletedScreen contentStyle={styles.page}>
        <GoneIllustration kind="deleted" />
        <DeletedTitle>This account no longer exists</DeletedTitle>
        <DeletedBody>
          @{info.username} was permanently deleted on {formatDeletedDate(info.deleteAt)}. It cannot
          be reactivated. Create a new account to use Instagram again.
        </DeletedBody>
        <DeletedButton
          label="Create New Account"
          variant="black"
          onPress={() => go('/signup?from=permanent-deletion')}
        />
        <DeletedLink label="Help Center" onPress={() => go('/settings/help')} />
      </DeletedScreen>
    );
  }

  const pending = info.status === 'pending_deletion';
  const rows = deletionInfoRows(info);

  const submit = async () => {
    setError(null);
    const handle = identifier.trim().replace(/^@/, '').toLowerCase();
    if (!handle) {
      setError('Enter your username.');
      return;
    }
    if (!password) {
      setError('Enter your password.');
      return;
    }
    if (handle !== info.username.toLowerCase()) {
      setError(`The account on this device is @${info.username}.`);
      return;
    }

    if (pending) {
      const ok = await confirm({
        title: 'Cancel deletion?',
        message: `@${info.username} will come back with its posts, followers, saved posts and archive. Permanent deletion is cancelled.`,
        confirmLabel: 'Cancel Deletion',
        cancelLabel: 'Keep Deletion',
      });
      if (!ok) return;
    }

    const result = await reactivate(handle, password);
    if (!result.ok) {
      setError(result.message);
      return;
    }

    const restored = await restoreDeletedAccountSession(info);
    if (!restored) {
      setError('The account is restored, but this device has reached its account limit.');
      goReplace('/login');
      return;
    }

    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    useNotificationStore.getState().flash(
      pending ? 'Deletion cancelled. Welcome back!' : 'Account reactivated! Welcome back!'
    );
    goReplace('/feed');
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <StatusBar style="dark" />
      <DeletedHeader title={pending ? 'Cancel deletion' : 'Welcome back'} onBack={() => goBack('/login')} />
      <KeyboardAvoidingView
        style={styles.safe}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={styles.page}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          <View style={styles.avatarWrap}>
            <Image source={{ uri: info.avatar }} style={styles.avatar} />
            <View style={styles.avatarRing} />
          </View>
          <DeletedTitle>{pending ? 'Cancel Deletion?' : 'Welcome Back!'}</DeletedTitle>
          <DeletedBody>
            {pending
              ? `@${info.username} is scheduled for permanent deletion on ${formatDeletedDate(
                  info.deleteAt
                )}. Log in to cancel.`
              : `@${info.username} was deactivated. Log in to reactivate and bring your posts, followers and saved posts back.`}
          </DeletedBody>

          {pending ? (
            <View style={styles.cancelCard}>
              <Text style={styles.cancelLabel}>Deletion requested</Text>
              <Text style={styles.cancelDate}>{rows[1].value}</Text>
              <Text style={styles.cancelHint}>Log in before this date to keep the account.</Text>
            </View>
          ) : null}

          <View style={styles.form}>
            <View style={styles.field}>
              <DeletedLabel>Username</DeletedLabel>
              <DeletedInput
                value={identifier}
                onChangeText={setIdentifier}
                placeholder="Username"
                autoCapitalize="none"
                autoCorrect={false}
                accessibilityLabel="Username"
              />
            </View>
            <DeletedPasswordField
              value={password}
              onChangeText={setPassword}
              error={password.length > 0 && password.length < 4 ? 'Use at least 4 characters.' : undefined}
            />
          </View>

          <DeletedButton
            label={pending ? 'Cancel Deletion' : 'Log In'}
            variant="primary"
            busy={busy}
            disabled={!password || password.length < 4 || busy}
            onPress={() => void submit()}
          />
          {pending ? <DeletedLink label="Keep Deletion" onPress={() => goReplace('/account/deleted')} tone="red" /> : null}
          <DeletedButton
            label="Create New Account"
            variant="grey"
            onPress={() => go('/signup')}
          />
          <DeletedError message={error} />
          <DeletedFootnote>
            {pending
              ? 'Cancel deletion restores your profile, posts, followers, saved posts and archive.'
              : 'Your data is still saved. Logging in restores your profile, posts, followers and archive.'}
          </DeletedFootnote>
          {info.preview ? (
            <DeletedLink label="Back to the app" onPress={() => goReplace('/home')} />
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: DELETED_COLORS.background },
  page: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: 8,
    paddingBottom: 36,
    gap: 14,
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
    alignItems: 'stretch',
  },
  loading: { alignItems: 'center', justifyContent: 'center' },
  avatarWrap: { width: 92, height: 92, alignSelf: 'center', marginTop: 12 },
  avatar: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: DELETED_COLORS.grey,
    alignSelf: 'center',
    marginTop: 2,
  },
  avatarRing: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 46,
    borderWidth: 1,
    borderColor: DELETED_COLORS.border,
  },
  cancelCard: {
    borderRadius: 10,
    borderWidth: 1,
    borderColor: DELETED_COLORS.deleteBorder,
    backgroundColor: DELETED_COLORS.deleteSoft,
    padding: 14,
    gap: 3,
  },
  cancelLabel: { fontSize: 12, fontWeight: '700', color: DELETED_COLORS.delete, textTransform: 'uppercase', letterSpacing: 0.4 },
  cancelDate: { fontSize: 18, fontWeight: '700', color: DELETED_COLORS.text },
  cancelHint: { fontSize: 13, lineHeight: 18, color: DELETED_COLORS.secondary },
  form: { gap: 12, marginTop: 2 },
  field: { gap: 8 },
});
