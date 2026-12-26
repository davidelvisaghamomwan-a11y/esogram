/**
 * Deactivate account — /settings/account/deactivate
 *
 * Deep link: esogram://settings/account/deactivate
 *
 * Flow:
 *   choose a reason -> enter the password -> [Deactivate]
 *   -> confirm "Deactivate @alex_travels?"
 *   -> POST /account/deactivate
 *   -> clear the session token, keep profile data
 *   -> /account/deactivated
 *
 * This replaces the older logout-only screen. The data is not deleted: the
 * deactivated page and `POST /account/reactivate` rely on it.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  DeletedBody,
  DeletedButton,
  DeletedError,
  DeletedFootnote,
  DeletedHeader,
  DeletedInfoCard,
  DeletedLabel,
  DeletedLink,
  DeletedPasswordField,
  DeletedReasonPicker,
  DeletedScreen,
  DeletedTextArea,
  DeletedTitle,
} from '@/components/deleted/ui';
import { DEACTIVATE_REASONS } from '@/data/mockDeleted';
import { endDeletedAccountSession } from '@/lib/deletedActions';
import { useAccountReauthentication } from '@/lib/accountReauthentication';
import { signOut } from '@/lib/api';
import { SESSION_STORAGE_KEY } from '@/lib/session';
import { useAccountStore } from '@/store/accountStore';
import { useAccountDeleteStore } from '@/store/accountDeleteStore';
import { useNotificationStore } from '@/store/notificationStore';
import { useProfileStore } from '@/store/profileStore';
import { confirm } from '@/utils/confirm';
import { go, goBack, goReplace } from '@/utils/navigation';

export default function DeactivateAccountScreen() {
  const accounts = useAccountStore((state) => state.accounts);
  const activeId = useAccountStore((state) => state.activeId);
  const profileUsername = useProfileStore((state) => state.me);
  const { user, ready, method, verify } = useAccountReauthentication();
  const deactivate = useAccountDeleteStore((state) => state.deactivate);
  const busy = useAccountDeleteStore((state) => state.busy);
  const [reason, setReason] = useState(DEACTIVATE_REASONS[0].value);
  const [otherReason, setOtherReason] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [localBusy, setLocalBusy] = useState(false);

  const savedAccount = accounts.find((item) => item.id === activeId);
  const username = profileUsername || savedAccount?.username;
  const account = user && username ? { username, email: user.email ?? savedAccount?.email ?? '' } : null;
  const reasonLabel = DEACTIVATE_REASONS.find((item) => item.value === reason)?.label ?? reason;
  const needsOther = reason === 'other';
  const canSubmit =
    Boolean(account) &&
    ready && method !== 'unsupported' && (method !== 'password' || password.length > 0) &&
    (!needsOther || otherReason.trim().length >= 2);

  const ask = async () => {
    if (!account) {
      setError('No account is signed in.');
      return;
    }
    setError(null);
    if (method === 'unsupported') {
      setError('This sign-in method cannot be verified in this app.');
      return;
    }
    if (method === 'password' && !password) {
      setError('Enter your password to continue.');
      return;
    }
    if (needsOther && otherReason.trim().length < 2) {
      setError('Tell us why you are leaving.');
      return;
    }
    const ok = await confirm({
      title: `Deactivate @${account.username}?`,
      message:
        'Your profile, photos, comments and likes will be hidden. You can reactivate within 30 days by logging in again.',
      confirmLabel: 'Deactivate',
      cancelLabel: 'Cancel',
      destructive: true,
    });
    if (!ok) return;

    setLocalBusy(true);
    try {
      await verify(password);
    } catch (verificationError) {
      setLocalBusy(false);
      setError(verificationError instanceof Error ? verificationError.message : 'Could not verify your sign-in.');
      return;
    }
    setPassword('');
    const result = await deactivate({
      username: account.username,
      email: account.email,
      reason: reasonLabel,
      otherReason: needsOther ? otherReason.trim() : undefined,
    });
    if (!result.ok || !result.info) {
      setLocalBusy(false);
      setError(result.ok ? 'Could not deactivate this account.' : result.message);
      return;
    }
    await endDeletedAccountSession(result.info);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    useNotificationStore.getState().flash('Account deactivated');
    setLocalBusy(false);
    goReplace('/account/deactivated');
  };

  const logOutInstead = async () => {
    const store = useAccountStore.getState();
    await store.logout().catch(() => {});
    await AsyncStorage.removeItem(SESSION_STORAGE_KEY).catch(() => {});
    const nextAccount = useAccountStore.getState().active();
    if (nextAccount) {
      goReplace(`/profile/${nextAccount.username}`);
      return;
    }
    await signOut().catch(() => {});
    goReplace('/login');
  };

  return (
    <DeletedScreen>
      <DeletedHeader title="Deactivate Account" onBack={() => goBack('/settings')} />
      <DeletedTitle>Deactivate Account</DeletedTitle>
      <DeletedBody>
        This is temporary. Your profile, photos, comments and likes will be hidden until you log
        back in. You can reactivate anytime within 30 days.
      </DeletedBody>

      {account ? (
        <DeletedInfoCard
          rows={[
            { label: 'Account', value: `@${account.username}` },
            { label: 'Profile', value: 'Hidden from other people' },
            { label: 'Data', value: 'Saved for 30 days' },
            { label: 'Back in the app', value: 'Log in again' },
          ]}
        />
      ) : null}

      <View style={styles.form}>
        <DeletedReasonPicker
          label="Reason"
          value={reason}
          options={DEACTIVATE_REASONS}
          onChange={(next) => {
            setReason(next);
            setError(null);
          }}
        />
        {needsOther ? (
          <View style={styles.field}>
            <DeletedLabel>Tell us more</DeletedLabel>
            <DeletedTextArea
              value={otherReason}
              onChangeText={setOtherReason}
              placeholder="Why do you need a break?"
              maxLength={240}
              accessibilityLabel="Other reason"
            />
          </View>
        ) : null}
        {method === 'password' ? (
          <DeletedPasswordField label="Confirm with password" value={password} onChangeText={setPassword} />
        ) : method === 'google' || method === 'facebook' ? (
          <DeletedBody>Verify with {method === 'google' ? 'Google' : 'Facebook'} after confirming.</DeletedBody>
        ) : ready ? (
          <DeletedError message="This sign-in method cannot be verified in this app." />
        ) : null}
      </View>

      <DeletedButton
        label="Deactivate"
        variant="red"
        icon="pause-circle-outline"
        busy={busy || localBusy}
        disabled={!canSubmit || busy || localBusy}
        onPress={() => void ask()}
      />
      <DeletedError message={error} />

      <View style={styles.alternatives}>
        <Text style={styles.altTitle}>Not ready to go?</Text>
        <DeletedLink
          label="Take a Break Instead →"
          tone="primary"
          onPress={() => go('/settings/activity/time-spent')}
        />
        <DeletedLink label="Log Out Instead →" onPress={() => void logOutInstead()} />
      </View>

      <DeletedFootnote>
        Deactivation keeps your account and its data. If you want to leave for good, choose Delete
        Account instead.
      </DeletedFootnote>
      <DeletedButton
        label="Delete Account Instead"
        variant="outline"
        onPress={() => go('/settings/account/delete')}
      />
    </DeletedScreen>
  );
}

const styles = StyleSheet.create({
  form: { gap: 14 },
  field: { gap: 8 },
  alternatives: {
    gap: 4,
    paddingVertical: 10,
    alignItems: 'center',
  },
  altTitle: { fontSize: 13, fontWeight: '600', color: '#000000' },
});
