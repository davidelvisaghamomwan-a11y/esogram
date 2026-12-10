/**
 * Request a review — /account/suspended/appeal
 * Deep link: instaclone://account/suspended/appeal
 *
 * The form is saved as a secure draft. ID images stay in the app's local file
 * storage; the secure draft stores only the text fields and file names.
 */
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as SecureStore from 'expo-secure-store';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { APPEAL_SECURE_KEY } from '@/data/mockSuspended';
import { fetchSessionUser } from '@/lib/api';
import { useProfileStore } from '@/store/profileStore';
import { useSuspendedStore } from '@/store/suspendedStore';
import {
  BodyText,
  InlineNotice,
  InfoCard,
  SUSPENDED,
  StatusPill,
  SuspendedButton,
  SuspendedHeader,
  SuspendedPage,
  SuspendedTitle,
} from '@/components/suspended/ui';

type Picked = { uri: string; name: string; type: string; size?: number };

type Draft = {
  fullName: string;
  username: string;
  email: string;
  explanation: string;
};

const EMPTY_DRAFT: Draft = { fullName: '', username: '', email: '', explanation: '' };

function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

export default function SuspendedAppealScreen() {
  const params = useLocalSearchParams<{ reappeal?: string; from?: string }>();
  const reappeal = params.reappeal === '1';
  const fromRestricted = params.from === 'restricted';
  const me = useProfileStore((state) => state.me);
  const account = useProfileStore((state) => state.users[state.me]);
  const appeal = useSuspendedStore((state) => state.appeal);
  const busy = useSuspendedStore((state) => state.busy);
  const error = useSuspendedStore((state) => state.error);
  const submitAppeal = useSuspendedStore((state) => state.submitAppeal);
  const clearError = useSuspendedStore((state) => state.clearError);

  const [draft, setDraft] = useState<Draft>({
    ...EMPTY_DRAFT,
    fullName: account?.displayName ?? '',
    username: me,
  });
  const [front, setFront] = useState<Picked | null>(null);
  const [back, setBack] = useState<Picked | null>(null);
  const [proof, setProof] = useState<Picked | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [formError, setFormError] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [draftLoaded, setDraftLoaded] = useState(false);

  const blockedByDecision = !reappeal && Boolean(appeal);

  useEffect(() => {
    let active = true;
    SecureStore.getItemAsync(APPEAL_SECURE_KEY)
      .then((raw) => {
        if (!active || !raw) return;
        const saved = JSON.parse(raw) as Partial<Draft>;
        setDraft((current) => ({
          fullName: saved.fullName ?? current.fullName,
          username: saved.username ?? current.username,
          email: saved.email ?? current.email,
          explanation: saved.explanation ?? current.explanation,
        }));
      })
      .catch(() => {})
      .finally(() => {
        if (active) setDraftLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!draftLoaded) return;
    const timer = setTimeout(() => {
      SecureStore.setItemAsync(APPEAL_SECURE_KEY, JSON.stringify(draft)).catch(() => {});
    }, 350);
    return () => clearTimeout(timer);
  }, [draft, draftLoaded]);

  useEffect(() => {
    let active = true;
    fetchSessionUser()
      .then((user) => {
        if (!active || !user?.email) return;
        setDraft((current) => (current.email ? current : { ...current, email: user.email ?? '' }));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const pick = async (setter: (value: Picked | null) => void) => {
    setFormError('');
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: false,
      quality: 0.82,
    });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    if (asset.fileSize && asset.fileSize > 8 * 1024 * 1024) {
      setFormError('Choose an image smaller than 8 MB.');
      return;
    }
    setter({
      uri: asset.uri,
      name: asset.fileName || `attachment-${Date.now()}.jpg`,
      type: asset.mimeType || 'image/jpeg',
      size: asset.fileSize,
    });
  };

  const complete = useMemo(
    () =>
      Boolean(
        draft.fullName.trim() &&
          draft.username.trim() &&
          isEmail(draft.email) &&
          draft.explanation.trim().length >= 50 &&
          draft.explanation.length <= 500 &&
          front &&
          back &&
          agreed
      ),
    [agreed, back, draft, front]
  );

  const send = async () => {
    setFormError('');
    clearError();
    if (!complete || !front || !back) {
      setFormError('Complete every required field before you submit.');
      return;
    }
    const result = await submitAppeal(
      {
        fullName: draft.fullName.trim(),
        username: draft.username.trim().replace(/^@/, ''),
        email: draft.email.trim(),
        explanation: draft.explanation.trim(),
        idFront: front.uri,
        idBack: back.uri,
        proof: proof?.uri,
        agreed,
      },
      { reappeal }
    );
    if (!result.ok) {
      setFormError(result.message);
      return;
    }
    await SecureStore.deleteItemAsync(APPEAL_SECURE_KEY).catch(() => {});
    setSubmitted(true);
  };

  if (blockedByDecision && !submitted) {
    return (
      <SuspendedPage>
        <SuspendedHeader
          title="Request a Review"
          onBack={() => router.back()}
          backFallback="/account/suspended"
        />
        <View style={styles.successIcon}>
          <Ionicons name="mail-open-outline" size={48} color={SUSPENDED.blue} />
        </View>
        <SuspendedTitle>
          {appeal?.status === 'rejected' ? 'Appeal rejected' : 'Appeal already submitted'}
        </SuspendedTitle>
        <BodyText>
          {appeal?.status === 'rejected'
            ? 'Open the status page to send a new appeal only when you have new evidence.'
            : 'You cannot submit another appeal until the current review has a decision.'}
        </BodyText>
        <StatusPill
          label={
            appeal?.status === 'approved'
              ? 'Appeal approved'
              : appeal?.status === 'rejected'
                ? 'Appeal rejected'
                : 'Appeal under review'
          }
          tone={appeal?.status ?? 'pending'}
        />
        <InfoCard
          rows={[
            { label: 'Appeal ID', value: appeal ? `#${appeal.id}` : 'Not set' },
            {
              label: 'Submitted',
              value: appeal ? new Date(appeal.submittedAt).toLocaleString() : 'Not set',
            },
            {
              label: 'Status',
              value:
                appeal?.status === 'approved'
                  ? 'Approved'
                  : appeal?.status === 'rejected'
                    ? 'Rejected'
                    : 'Under review',
            },
          ]}
        />
        <SuspendedButton
          label="Check Status"
          onPress={() => router.push('/account/suspended/status' as never)}
        />
        <SuspendedButton
          label="Back to Account"
          variant="secondary"
          onPress={() =>
            router.replace((fromRestricted ? '/account/restricted' : '/account/suspended') as never)
          }
        />
      </SuspendedPage>
    );
  }

  if (submitted || appeal?.status === 'pending') {
    return (
      <SuspendedPage>
        <SuspendedHeader
          title="Request a Review"
          onBack={() => router.replace('/account/suspended' as never)}
          backFallback="/account/suspended"
        />
        <View style={styles.successIcon}>
          <Ionicons name="checkmark-circle" size={54} color={SUSPENDED.green} />
        </View>
        <SuspendedTitle>Appeal submitted</SuspendedTitle>
        <BodyText>We&apos;ll review your request within 24 to 48 hours.</BodyText>
        <InfoCard
          rows={[
            { label: 'Appeal ID', value: appeal ? `#${appeal.id}` : 'Pending' },
            {
              label: 'Submitted',
              value: appeal ? new Date(appeal.submittedAt).toLocaleString() : 'Just now',
            },
            { label: 'Status', value: 'Under review' },
          ]}
        />
        <SuspendedButton
          label="Check Status"
          onPress={() => router.push('/account/suspended/status' as never)}
        />
        <SuspendedButton
          label="Back to Account"
          variant="secondary"
          onPress={() =>
            router.replace((fromRestricted ? '/account/restricted' : '/account/suspended') as never)
          }
        />
      </SuspendedPage>
    );
  }

  const rejection = appeal?.status === 'rejected';

  return (
    <SuspendedPage>
      <SuspendedHeader
        title="Request a Review"
        onBack={() => router.back()}
        backFallback="/account/suspended"
      />
      <SuspendedTitle>Request a Review</SuspendedTitle>
      <BodyText>
        Tell us why you think this was a mistake. A reviewer reads every request and usually
        answers in 24 to 48 hours.
      </BodyText>

      {rejection ? (
        <InlineNotice tone="warning">
          Your last appeal was rejected. You can send a new appeal only with new evidence.
        </InlineNotice>
      ) : null}

      <View style={styles.field}>
        <Text style={styles.label}>Full Name</Text>
        <TextInput
          value={draft.fullName}
          onChangeText={(fullName) => setDraft((current) => ({ ...current, fullName }))}
          placeholder="Your full legal name"
          placeholderTextColor={SUSPENDED.muted}
          style={styles.input}
          autoCapitalize="words"
          accessibilityLabel="Full name"
        />
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>Username</Text>
        <TextInput
          value={draft.username}
          onChangeText={(username) => setDraft((current) => ({ ...current, username }))}
          placeholder="username"
          placeholderTextColor={SUSPENDED.muted}
          style={styles.input}
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel="Username"
        />
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>Email</Text>
        <TextInput
          value={draft.email}
          onChangeText={(email) => setDraft((current) => ({ ...current, email }))}
          placeholder="you@example.com"
          placeholderTextColor={SUSPENDED.muted}
          style={styles.input}
          autoCapitalize="none"
          keyboardType="email-address"
          autoCorrect={false}
          accessibilityLabel="Email"
        />
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>Why do you think this was a mistake?</Text>
        <TextInput
          value={draft.explanation}
          onChangeText={(explanation) => setDraft((current) => ({ ...current, explanation }))}
          placeholder="Explain what happened. Include anything a reviewer should check."
          placeholderTextColor={SUSPENDED.muted}
          style={[styles.input, styles.multiline]}
          multiline
          maxLength={500}
          textAlignVertical="top"
          accessibilityLabel="Why this was a mistake"
        />
        <Text style={[styles.counter, draft.explanation.length < 50 && styles.counterShort]}>
          {draft.explanation.length}/500 · at least 50 characters
        </Text>
      </View>

      <Text style={styles.sectionTitle}>Attach Government ID</Text>
      <UploadRow
        label="Government ID Front"
        value={front}
        onPick={() => void pick(setFront)}
        onRemove={() => setFront(null)}
        required
      />
      <UploadRow
        label="Government ID Back"
        value={back}
        onPick={() => void pick(setBack)}
        onRemove={() => setBack(null)}
        required
      />
      <UploadRow
        label="Proof Screenshot"
        value={proof}
        onPick={() => void pick(setProof)}
        onRemove={() => setProof(null)}
      />

      <Pressable
        onPress={() => setAgreed((value) => !value)}
        style={styles.agree}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: agreed }}
        accessibilityLabel="I agree to follow the Community Guidelines">
        <View style={[styles.checkbox, agreed && styles.checkboxOn]}>
          {agreed ? <Ionicons name="checkmark" size={15} color="#FFFFFF" /> : null}
        </View>
        <Text style={styles.agreeText}>I agree to follow the Community Guidelines</Text>
      </Pressable>

      {!!formError || !!error ? (
        <InlineNotice tone="error">{formError || error}</InlineNotice>
      ) : null}

      <SuspendedButton
        label="Submit Appeal"
        onPress={() => void send()}
        disabled={!complete}
        loading={busy}
        icon="paper-plane-outline"
      />
      <Text style={styles.foot}>
        Your ID images are used only to check this appeal. They are sent to private storage and
        are not shown on your profile.
      </Text>
    </SuspendedPage>
  );
}

function UploadRow({
  label,
  value,
  onPick,
  onRemove,
  required,
}: {
  label: string;
  value: Picked | null;
  onPick: () => void;
  onRemove: () => void;
  required?: boolean;
}) {
  return (
    <View style={[styles.upload, value && styles.uploadPicked]}>
      <View style={[styles.uploadIcon, value && styles.uploadIconPicked]}>
        <Ionicons
          name={value ? 'checkmark' : 'cloud-upload-outline'}
          size={21}
          color={value ? SUSPENDED.green : SUSPENDED.secondary}
        />
      </View>
      <View style={styles.flex}>
        <Text style={styles.uploadLabel}>
          {label}
          {required ? ' *' : ''}
        </Text>
        <Text style={styles.uploadMeta} numberOfLines={1}>
          {value?.name ?? 'JPG, PNG or WEBP · maximum 8 MB'}
        </Text>
      </View>
      {value ? (
        <Pressable onPress={onRemove} accessibilityRole="button" accessibilityLabel={`Remove ${label}`}>
          <Text style={styles.remove}>Remove</Text>
        </Pressable>
      ) : (
        <Pressable onPress={onPick} accessibilityRole="button" accessibilityLabel={`Choose ${label}`}>
          <Text style={styles.choose}>Choose</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  successIcon: {
    alignSelf: 'center',
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: SUSPENDED.greenBg,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
  },
  field: { gap: 7 },
  label: { color: SUSPENDED.text, fontSize: 14, fontWeight: '600' },
  input: {
    minHeight: 48,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: SUSPENDED.border,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 11,
    color: SUSPENDED.text,
    fontSize: 15,
    backgroundColor: '#FFFFFF',
  },
  multiline: { minHeight: 132 },
  counter: {
    color: SUSPENDED.secondary,
    fontSize: 11,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  counterShort: { color: SUSPENDED.red },
  sectionTitle: { color: SUSPENDED.text, fontSize: 14, fontWeight: '700', marginTop: 4 },
  upload: {
    minHeight: 66,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: SUSPENDED.border,
    borderRadius: 9,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  uploadPicked: { borderColor: '#B7E4C7', backgroundColor: '#FCFFFD' },
  uploadIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: SUSPENDED.secondaryBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  uploadIconPicked: { backgroundColor: SUSPENDED.greenBg },
  uploadLabel: { color: SUSPENDED.text, fontSize: 13, fontWeight: '600' },
  uploadMeta: { color: SUSPENDED.secondary, fontSize: 11, marginTop: 3 },
  choose: { color: SUSPENDED.blue, fontSize: 13, fontWeight: '700' },
  remove: { color: SUSPENDED.red, fontSize: 12, fontWeight: '600' },
  agree: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: SUSPENDED.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  checkboxOn: { backgroundColor: SUSPENDED.blue, borderColor: SUSPENDED.blue },
  agreeText: { flex: 1, color: SUSPENDED.text, fontSize: 13, lineHeight: 18 },
  foot: {
    color: SUSPENDED.secondary,
    fontSize: 11,
    lineHeight: 16,
    textAlign: 'center',
    paddingHorizontal: 10,
  },
});
