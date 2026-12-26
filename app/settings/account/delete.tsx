/**
 * Delete account — /settings/account/delete
 *
 * Deep links:
 *   esogram://settings/account/delete
 *   https://esogram.app/settings/account/delete
 *
 * The permanent path, in four steps:
 *   1. choose a reason
 *   2. enter the password
 *   3. type DELETE
 *   4. confirm twice -> POST /account/delete -> /account/deleted
 *
 * The account is `pending_deletion` for 30 days, so it can still come back.
 * After 30 days the deleted page becomes permanent. Local profile data is NOT
 * cleared during the window; `lib/deletedActions` only clears the session.
 */
import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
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
  DeletedReasonPicker,
  DeletedScreen,
  DeletedStep,
  DeletedTextArea,
  DeletedTitle,
  DeletedWarning,
  DELETED_COLORS,
} from '@/components/deleted/ui';
import { DELETE_REASONS } from '@/data/mockDeleted';
import { endDeletedAccountSession } from '@/lib/deletedActions';
import { useAccountReauthentication } from '@/lib/accountReauthentication';
import { useAccountStore } from '@/store/accountStore';
import { useAccountDeleteStore } from '@/store/accountDeleteStore';
import { useNotificationStore } from '@/store/notificationStore';
import { useProfileStore } from '@/store/profileStore';
import { confirm } from '@/utils/confirm';
import { go, goBack, goReplace } from '@/utils/navigation';

export default function DeleteAccountScreen() {
  const accounts = useAccountStore((state) => state.accounts);
  const activeId = useAccountStore((state) => state.activeId);
  const profileUsername = useProfileStore((state) => state.me);
  const { user, ready, method, verify } = useAccountReauthentication();
  const deleteAccount = useAccountDeleteStore((state) => state.deleteAccount);
  const busy = useAccountDeleteStore((state) => state.busy);
  const [reason, setReason] = useState(DELETE_REASONS[0].value);
  const [otherReason, setOtherReason] = useState('');
  const [password, setPassword] = useState('');
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [localBusy, setLocalBusy] = useState(false);

  const savedAccount = accounts.find((item) => item.id === activeId);
  const username = profileUsername || savedAccount?.username;
  const account = user && username ? { username, email: user.email ?? savedAccount?.email ?? '' } : null;
  const reasonLabel = DELETE_REASONS.find((item) => item.value === reason)?.label ?? reason;
  const needsOther = reason === 'other';
  const step1Done = Boolean(reason) && (!needsOther || otherReason.trim().length >= 2);
  const step2Done = ready && method !== 'unsupported' && (method !== 'password' || password.length > 0);
  const step3Done = typed === 'DELETE';
  const canSubmit = Boolean(account) && step1Done && step2Done && step3Done;

  const ask = async () => {
    if (!account) {
      setError('No account is signed in.');
      return;
    }
    setError(null);
    if (!step1Done) {
      setError('Choose a reason first.');
      return;
    }
    if (!step2Done) {
      setError(method === 'password' ? 'Enter your password.' : 'This sign-in method cannot be verified in this app.');
      return;
    }
    if (!step3Done) {
      setError('Type DELETE to confirm.');
      return;
    }

    const first = await confirm({
      title: `Delete @${account.username} permanently?`,
      message:
        'Your profile, photos, videos, comments, likes and followers are scheduled for permanent deletion. You can cancel within 30 days by logging in.',
      confirmLabel: 'Continue',
      cancelLabel: 'Cancel',
      destructive: true,
    });
    if (!first) return;

    const second = await confirm({
      title: 'Last warning',
      message:
        'After 30 days this action cannot be undone. Download your data first if you want a copy.',
      confirmLabel: 'Delete Permanently',
      cancelLabel: 'Keep My Account',
      destructive: true,
    });
    if (!second) return;

    setLocalBusy(true);
    try {
      await verify(password);
    } catch (verificationError) {
      setLocalBusy(false);
      setError(verificationError instanceof Error ? verificationError.message : 'Could not verify your sign-in.');
      return;
    }
    setPassword('');
    const result = await deleteAccount({
      username: account.username,
      email: account.email,
      reason: reasonLabel,
      otherReason: needsOther ? otherReason.trim() : undefined,
      typedConfirmation: typed,
    });
    if (!result.ok || !result.info) {
      setLocalBusy(false);
      setError(result.ok ? 'Could not delete this account.' : result.message);
      return;
    }
    await endDeletedAccountSession(result.info);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    useNotificationStore.getState().flash('Account scheduled for deletion');
    setLocalBusy(false);
    goReplace('/account/deleted');
  };

  return (
    <DeletedScreen>
      <DeletedHeader title="Delete Account" onBack={() => goBack('/settings')} />
      <DeletedTitle tone="red">Delete Account</DeletedTitle>
      <DeletedWarning
        title="This is permanent"
        body="After 30 days, your profile, photos, videos, comments, likes, and followers will be permanently deleted and cannot be recovered."
      />
      <DeletedBody>
        {account
          ? `You are deleting @${account.username}. You can cancel the deletion for 30 days by logging in again.`
          : 'No account is signed in.'}
      </DeletedBody>

      <View style={styles.steps}>
        <DeletedStep
          number={1}
          title="Choose a reason"
          detail="Only you and Esogram see this."
          done={step1Done}
        />
        <DeletedStep
          number={2}
          title={method === 'password' ? 'Confirm with your password' : `Verify with ${method === 'google' ? 'Google' : method === 'facebook' ? 'Facebook' : 'your sign-in'}`}
          detail={method === 'password' ? 'Enter your password below.' : 'You will be asked to verify your sign-in.'}
          done={method === 'password' && step2Done}
        />
        <DeletedStep
          number={3}
          title="Type DELETE"
          detail="Spell it exactly, in capital letters."
          done={step3Done}
        />
        <DeletedStep
          number={4}
          title="Delete permanently"
          detail="You will confirm twice."
          done={false}
        />
      </View>

      <View style={styles.form}>
        <View style={styles.field}>
          <DeletedLabel>Step 1 · Reason</DeletedLabel>
          <DeletedReasonPicker
            label="Why are you deleting?"
            value={reason}
            options={DELETE_REASONS}
            onChange={(next) => {
              setReason(next);
              setError(null);
            }}
            sheetTitle="Why are you deleting?"
          />
          {needsOther ? (
            <DeletedTextArea
              value={otherReason}
              onChangeText={setOtherReason}
              placeholder="Tell us why you are leaving"
              maxLength={240}
              accessibilityLabel="Other reason"
            />
          ) : null}
        </View>

        {method === 'password' ? (
          <DeletedPasswordField label="Step 2 · Password" value={password} onChangeText={setPassword} />
        ) : method === 'unsupported' && ready ? (
          <DeletedError message="This sign-in method cannot be verified in this app." />
        ) : null}

        <View style={styles.field}>
          <DeletedLabel>Step 3 · Type DELETE to confirm</DeletedLabel>
          <DeletedInput
            value={typed}
            onChangeText={(value) => setTyped(value.toUpperCase())}
            placeholder="DELETE"
            autoCapitalize="characters"
            autoCorrect={false}
            accessibilityLabel="Type DELETE to confirm"
            style={typed.length > 0 && typed !== 'DELETE' ? styles.invalidInput : undefined}
          />
          {typed.length > 0 && typed !== 'DELETE' ? (
            <Text style={styles.helper}>The word must be exactly DELETE.</Text>
          ) : null}
        </View>
      </View>

      <DeletedWarning
        body={
          'If you only need a break, deactivate instead. Deactivation hides the profile but keeps everything; deletion removes it permanently after 30 days.'
        }
      />

      <DeletedButton
        label="Delete Permanently"
        variant="red"
        icon="trash-outline"
        busy={busy || localBusy}
        disabled={!canSubmit || busy || localBusy}
        onPress={() => void ask()}
      />
      <DeletedError message={error} />

      <View style={styles.alternatives}>
        <Text style={styles.altTitle}>Not ready to delete?</Text>
        <DeletedLink
          label="Deactivate Instead →"
          tone="primary"
          onPress={() => go('/settings/account/deactivate')}
        />
        <DeletedLink label="Take a Break →" onPress={() => go('/settings/activity/time-spent')} />
      </View>

      <DeletedFootnote>
        Download your data before the 30 days end. The archive includes photos, videos, comments,
        messages and profile details.
      </DeletedFootnote>
      <DeletedButton
        label="Download Your Data First"
        variant="outline"
        onPress={() => go('/settings/data/download')}
      />
    </DeletedScreen>
  );
}

const styles = StyleSheet.create({
  steps: { gap: 11, marginVertical: 2 },
  form: { gap: 14 },
  field: { gap: 8 },
  invalidInput: { borderColor: DELETED_COLORS.delete },
  helper: { fontSize: 12, color: DELETED_COLORS.delete },
  alternatives: { gap: 3, paddingVertical: 8, alignItems: 'center' },
  altTitle: { fontSize: 13, fontWeight: '600', color: DELETED_COLORS.text },
});
