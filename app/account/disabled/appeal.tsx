/**
 * Disabled account appeal — /account/disabled/appeal
 *
 * Deep links:
 *   instaclone://account/disabled/appeal
 *   https://instaclone.app/account/disabled/appeal
 *   instaclone://account/disabled/appeal?new=1   (after a rejection + new evidence)
 *
 * The form posts to POST /account/appeal. The ID photos stay in SecureStore;
 * only whether each file exists goes to the API in this demo.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState, type ComponentProps } from 'react';
import {
  Alert,
  Animated,
  Image,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  COMMUNITY_GUIDELINES_URL,
  demoDisabledInfo,
  formatDisabledDate,
  isPast,
  type AppealInput,
  type DisabledInfo,
} from '@/data/mockDisabled';
import {
  clearAppealAttachments,
  loadAppealAttachments,
  saveAppealAttachments,
  type AppealAttachments,
} from '@/lib/disabledVault';
import { useDisabledStore } from '@/store/disabledStore';
import { useProfileStore } from '@/store/profileStore';
import { useAccountStore } from '@/store/accountStore';
import { finishApprovedAppeal } from '@/lib/disabledActions';
import {
  ActionButton,
  BodyText,
  DISABLED,
  DisabledHeader,
  DisabledPage,
  InfoCard,
  InlineNotice,
  PageTitle,
  StatusPill,
  TextLink,
} from '@/components/disabled/ui';
import { go, goReplace } from '@/utils/navigation';

type AttachmentKind = 'idFront' | 'idBack' | 'proof';

export default function DisabledAppealScreen() {
  const params = useLocalSearchParams<{ new?: string }>();
  const reappeal = params.new === '1';
  const stored = useDisabledStore((state) => state.info);
  const submitAppeal = useDisabledStore((state) => state.submitAppeal);
  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const emailOnFile = useAccountStore(
    (state) => state.accounts.find((account) => account.id === state.activeId)?.email ?? ''
  );

  const info: DisabledInfo = stored ?? demoDisabledInfo('temporary', me);
  const account = users[info.username] ?? users[me];
  const [fullName, setFullName] = useState(info.fullName || account?.displayName || '');
  const [username, setUsername] = useState(info.username || me);
  const [email, setEmail] = useState(info.email || emailOnFile);
  const [explanation, setExplanation] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [attachments, setAttachments] = useState<AppealAttachments>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [successId, setSuccessId] = useState('');
  const entrance = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    void loadAppealAttachments().then((saved) => {
      if (saved.idFront || saved.idBack || saved.proof) setAttachments(saved);
    });
  }, []);

  useEffect(() => {
    Animated.spring(entrance, {
      toValue: 1,
      friction: 9,
      tension: 65,
      useNativeDriver: true,
    }).start();
  }, [entrance]);

  const pick = async (kind: AttachmentKind) => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setError('Allow photo access to attach the image.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.7,
        allowsEditing: false,
      });
      if (result.canceled || !result.assets[0]) return;
      const next = { ...attachments, [kind]: result.assets[0].uri };
      setAttachments(next);
      setError('');
      await saveAppealAttachments(next);
      void Haptics.selectionAsync().catch(() => {});
    } catch {
      setError('Could not open the photo picker.');
    }
  };

  const remove = async (kind: AttachmentKind) => {
    const next = { ...attachments };
    delete next[kind];
    setAttachments(next);
    await saveAppealAttachments(next);
  };

  const explanationCount = explanation.trim().length;
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const usernameOk = /^[A-Za-z0-9._]{1,30}$/.test(username.trim());
  const windowOpen = !isPast(info.appealDeadline) || info.appealStatus === 'rejected';
  const complete =
    fullName.trim().length >= 2 &&
    usernameOk &&
    emailOk &&
    explanationCount >= 50 &&
    Boolean(attachments.idFront) &&
    Boolean(attachments.idBack) &&
    agreed &&
    windowOpen;

  const submit = async () => {
    if (!complete || busy) return;
    setBusy(true);
    setError('');
    const input: AppealInput = {
      fullName: fullName.trim(),
      username: username.trim().toLowerCase(),
      email: email.trim(),
      explanation: explanation.trim(),
      idFront: attachments.idFront ?? '',
      idBack: attachments.idBack ?? '',
      proof: attachments.proof,
      agreed,
    };
    const result = await submitAppeal(input, { reappeal });
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      return;
    }
    await clearAppealAttachments();
    setAttachments({});
    setSuccessId(result.appealId);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  };

  const header = (
    <DisabledHeader title="Appeal" onBack={() => go('/account/disabled')} />
  );

  if (successId) {
    return (
      <DisabledPage centered>
        {header}
        <SuccessView appealId={successId} />
      </DisabledPage>
    );
  }

  if (info.appealStatus === 'approved') {
    return (
      <DisabledPage centered>
        {header}
        <ApprovedView />
      </DisabledPage>
    );
  }

  if (info.appealStatus === 'pending') {
    return (
      <DisabledPage centered>
        {header}
        <PendingView info={info} />
      </DisabledPage>
    );
  }

  if (info.type === 'self' || info.type === 'suspended') {
    return (
      <DisabledPage centered>
        {header}
        <BodyText>
          This account does not need an appeal. Read the status page or log out.
        </BodyText>
        <ActionButton label="Back to status" onPress={() => go('/account/disabled')} />
      </DisabledPage>
    );
  }

  if (info.appealStatus === 'rejected' && !reappeal) {
    return (
      <DisabledPage centered>
        {header}
        <RejectedView info={info} />
      </DisabledPage>
    );
  }

  return (
    <DisabledPage>
      {header}
      <Animated.View
        style={{
          opacity: entrance,
          transform: [
            {
              translateY: entrance.interpolate({
                inputRange: [0, 1],
                outputRange: [28, 0],
              }),
            },
          ],
          gap: 16,
        }}>
        <View style={styles.intro}>
          <View style={styles.introIcon}>
            <Ionicons name="mail-open-outline" size={30} color={DISABLED.text} />
          </View>
          <PageTitle>Request a Review</PageTitle>
          <BodyText>
            Tell us why this decision is wrong. A real person will review your appeal in 24–48
            hours.
          </BodyText>
        </View>

        {reappeal ? (
          <InlineNotice tone="info">
            Send new evidence with this appeal. A second review starts from the beginning.
          </InlineNotice>
        ) : null}

        {!windowOpen ? (
          <InlineNotice>
            The 30-day appeal window closed on {formatDisabledDate(info.appealDeadline)}.
          </InlineNotice>
        ) : null}

        <View style={styles.form}>
          <Field
            label="Full Name"
            value={fullName}
            onChangeText={setFullName}
            placeholder="Name on the account"
            autoCapitalize="words"
            autoComplete="name"
          />
          <Field
            label="Username"
            value={username}
            onChangeText={setUsername}
            placeholder="username"
            autoCapitalize="none"
            autoCorrect={false}
          />
          <Field
            label="Email"
            value={email}
            onChangeText={setEmail}
            placeholder="you@example.com"
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
          />

          <View style={styles.fieldGroup}>
            <View style={styles.labelRow}>
              <Text style={styles.fieldLabel}>Why do you think this was a mistake?</Text>
              <Text style={[styles.counter, explanationCount < 50 && styles.counterError]}>
                {explanationCount}/50
              </Text>
            </View>
            <TextInput
              value={explanation}
              onChangeText={setExplanation}
              placeholder="Explain what happened and include anything that supports your answer."
              placeholderTextColor={DISABLED.muted}
              multiline
              textAlignVertical="top"
              maxLength={2000}
              style={[styles.input, styles.multiline]}
            />
            <Text style={styles.helper}>At least 50 characters. Clear facts help the review.</Text>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>Attach Government ID</Text>
            <View style={styles.idRow}>
              <AttachmentTile
                label="ID front"
                uri={attachments.idFront}
                onPick={() => void pick('idFront')}
                onRemove={() => void remove('idFront')}
                required
              />
              <AttachmentTile
                label="ID back"
                uri={attachments.idBack}
                onPick={() => void pick('idBack')}
                onRemove={() => void remove('idBack')}
                required
              />
            </View>
            <Text style={styles.helper}>Your ID is used only to confirm who owns the account.</Text>
            <AttachmentTile
              label="Proof screenshot (optional)"
              uri={attachments.proof}
              onPick={() => void pick('proof')}
              onRemove={() => void remove('proof')}
              wide
            />
          </View>

          <Pressable
            onPress={() => setAgreed((value) => !value)}
            style={styles.checkRow}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: agreed }}
            accessibilityLabel="I agree to follow the Community Guidelines">
            <View style={[styles.checkbox, agreed && styles.checkboxChecked]}>
              {agreed ? <Ionicons name="checkmark" size={16} color="#FFFFFF" /> : null}
            </View>
            <Text style={styles.checkText}>I agree to follow Community Guidelines.</Text>
          </Pressable>
          <TextLink
            label="Read Community Guidelines"
            onPress={() =>
              void Linking.openURL(COMMUNITY_GUIDELINES_URL).catch(() =>
                Alert.alert('Could not open the guidelines', 'Check your connection and try again.')
              )
            }
          />

          {error ? <InlineNotice>{error}</InlineNotice> : null}
          {!complete ? (
            <Text style={styles.incomplete}>
              Fill every required field, attach both sides of your ID, and agree to the guidelines.
            </Text>
          ) : null}

          <ActionButton
            label="Submit Appeal"
            icon="send-outline"
            onPress={() => void submit()}
            disabled={!complete}
            loading={busy}
          />
          <Text style={styles.privacy}>
            Your ID stays on this device in SecureStore. Never send a password or a payment
            number.
          </Text>
        </View>
      </Animated.View>
    </DisabledPage>
  );
}

function SuccessView({ appealId }: { appealId: string }) {
  return (
    <View style={styles.stateWrap}>
      <View style={[styles.stateIcon, { backgroundColor: DISABLED.greenBg }]}>
        <Ionicons name="checkmark-circle" size={44} color={DISABLED.green} />
      </View>
      <PageTitle>Appeal submitted</PageTitle>
      <BodyText>We received your appeal. We review most appeals within 24–48 hours.</BodyText>
      <InfoCard
        rows={[
          { label: 'Appeal ID', value: appealId },
          { label: 'Status', value: 'Under review' },
        ]}
      />
      <ActionButton
        label="Check Status"
        icon="time-outline"
        onPress={() => go('/account/disabled/status')}
      />
      <Text style={styles.privacy}>You cannot submit another appeal while this one is open.</Text>
    </View>
  );
}

function PendingView({ info }: { info: DisabledInfo }) {
  return (
    <View style={styles.stateWrap}>
      <View style={[styles.stateIcon, { backgroundColor: DISABLED.yellowBg }]}>
        <Ionicons name="time" size={40} color={DISABLED.yellow} />
      </View>
      <PageTitle>Appeal already submitted</PageTitle>
      <StatusPill label="Under review" tone="pending" />
      <BodyText>
        You cannot submit again until we decide. Most reviews finish in 24–48 hours.
      </BodyText>
      <InfoCard
        rows={[
          { label: 'Appeal ID', value: info.appealId ?? 'Pending' },
          { label: 'Submitted', value: formatDisabledDate(info.appealSubmittedAt) },
        ]}
      />
      <ActionButton
        label="Check Status"
        icon="time-outline"
        onPress={() => go('/account/disabled/status')}
      />
      <Text style={styles.privacy}>We will not ask for your password by email or message.</Text>
    </View>
  );
}

function ApprovedView() {
  return (
    <View style={styles.stateWrap}>
      <View style={[styles.stateIcon, { backgroundColor: DISABLED.greenBg }]}>
        <Ionicons name="checkmark-circle" size={44} color={DISABLED.green} />
      </View>
      <PageTitle>Appeal approved</PageTitle>
      <StatusPill label="Approved" tone="approved" />
      <BodyText>Your account is restored. Log in again to use Esogram.</BodyText>
      <ActionButton
        label="Log In Again"
        icon="log-in-outline"
        onPress={async () => {
          await finishApprovedAppeal();
          goReplace('/login');
        }}
      />
    </View>
  );
}

function RejectedView({ info }: { info: DisabledInfo }) {
  return (
    <View style={styles.stateWrap}>
      <View style={[styles.stateIcon, { backgroundColor: DISABLED.redBg }]}>
        <Ionicons name="alert-circle" size={42} color={DISABLED.red} />
      </View>
      <PageTitle>Appeal rejected</PageTitle>
      <StatusPill label="Rejected" tone="rejected" />
      <BodyText>
        {info.decisionReason ?? 'This account still breaks the Community Guidelines.'}
      </BodyText>
      <InlineNotice>
        You can send a new appeal only when you have new evidence. Repeated appeals without new
        evidence may be ignored.
      </InlineNotice>
      <InfoCard
        rows={[
          { label: 'Appeal ID', value: info.appealId ?? '—' },
          { label: 'Decision', value: formatDisabledDate(info.decisionAt) },
        ]}
      />
      <ActionButton
        label="Submit New Appeal"
        icon="add-circle-outline"
        onPress={() => go('/account/disabled/appeal?new=1')}
      />
      <ActionButton
        label="Check Status"
        variant="secondary"
        onPress={() => go('/account/disabled/status')}
      />
    </View>
  );
}

function Field({
  label,
  ...props
}: {
  label: string;
} & ComponentProps<typeof TextInput>) {
  return (
    <View style={styles.fieldGroup}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        placeholderTextColor={DISABLED.muted}
        style={styles.input}
        autoCorrect={false}
        {...props}
      />
    </View>
  );
}

function AttachmentTile({
  label,
  uri,
  onPick,
  onRemove,
  required,
  wide,
}: {
  label: string;
  uri?: string;
  onPick: () => void;
  onRemove: () => void;
  required?: boolean;
  wide?: boolean;
}) {
  return (
    <Pressable
      onPress={onPick}
      style={[styles.upload, wide && styles.uploadWide, uri && styles.uploadFilled]}
      accessibilityRole="button"
      accessibilityLabel={`${label}${uri ? ', attached. Tap to replace' : ', tap to upload'}`}>
      {uri ? (
        <>
          <Image source={{ uri }} style={styles.uploadImage} />
          <View style={styles.uploadOverlay}>
            <Text style={styles.uploadChange}>Change</Text>
          </View>
          <Pressable
            onPress={(event) => {
              event.stopPropagation();
              onRemove();
            }}
            style={styles.removeButton}
            accessibilityRole="button"
            accessibilityLabel={`Remove ${label}`}>
            <Ionicons name="close" size={15} color="#FFFFFF" />
          </Pressable>
        </>
      ) : (
        <>
          <Ionicons name="cloud-upload-outline" size={26} color={DISABLED.secondary} />
          <Text style={styles.uploadLabel}>{label}</Text>
          <Text style={styles.uploadHint}>{required ? 'Required' : 'Optional'}</Text>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  intro: { alignItems: 'center', gap: 12, paddingTop: 6 },
  introIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: DISABLED.greyBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  form: { gap: 16, paddingTop: 4 },
  fieldGroup: { gap: 7 },
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  fieldLabel: { color: DISABLED.text, fontSize: 13, fontWeight: '700' },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: DISABLED.border,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: DISABLED.text,
    fontSize: 15,
    backgroundColor: DISABLED.background,
  },
  multiline: { minHeight: 132, paddingTop: 12 },
  counter: { color: DISABLED.secondary, fontSize: 11, fontVariant: ['tabular-nums'] },
  counterError: { color: DISABLED.red },
  helper: { color: DISABLED.secondary, fontSize: 11, lineHeight: 15 },
  idRow: { flexDirection: 'row', gap: 12 },
  upload: {
    flex: 1,
    minHeight: 108,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: DISABLED.border,
    borderRadius: 10,
    backgroundColor: '#FAFAFA',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    overflow: 'hidden',
  },
  uploadWide: { width: '100%', flex: 0, minHeight: 92, marginTop: 2 },
  uploadFilled: { borderStyle: 'solid', padding: 0 },
  uploadImage: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  uploadOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingVertical: 6,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
  },
  uploadChange: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  removeButton: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  uploadLabel: { color: DISABLED.text, fontSize: 12, fontWeight: '600' },
  uploadHint: { color: DISABLED.secondary, fontSize: 10 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 32, marginTop: 2 },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: DISABLED.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxChecked: { backgroundColor: DISABLED.blue, borderColor: DISABLED.blue },
  checkText: { flex: 1, color: DISABLED.text, fontSize: 13, lineHeight: 18 },
  incomplete: { color: DISABLED.secondary, fontSize: 11, lineHeight: 16, textAlign: 'center' },
  privacy: { color: DISABLED.muted, fontSize: 11, lineHeight: 16, textAlign: 'center' },
  stateWrap: { width: '100%', alignItems: 'center', gap: 14, paddingTop: 10 },
  stateIcon: {
    width: 82,
    height: 82,
    borderRadius: 41,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
