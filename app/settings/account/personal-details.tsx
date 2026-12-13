/**
 * Personal details — /settings/account/personal-details
 *
 * Deep link: esogram://settings/account/personal-details
 *
 * These fields are private: only the account owner sees them. Email and phone
 * each have a Verify step. Email uses Firebase: a verification link goes to the
 * address, and the tick appears after the link is opened. Phone uses a six-digit
 * code by SMS from the Worker (Twilio); only the right code sets the tick.
 * The birth date must make the account 13 or older, the Instagram rule, and the
 * screen shows the age it works out.
 *
 * Save writes three places: `settingsStore.personal` (used by Account Center),
 * `accountStore` (email, phone, gender) and PATCH /api/settings/account.
 */
import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useSettingsPalette } from '@/lib/settingsTheme';
import {
  COUNTRY_CODES,
  GENDER_OPTIONS,
  MIN_AGE,
} from '@/lib/mockAccount';
import { checkPhoneCode, saveAccountField, sendPhoneCode } from '@/lib/settingsApi';
import { refreshEmailVerified, sendEmailVerificationLink } from '@/lib/api';
import { useAccountStore } from '@/store/accountStore';
import { useProfileStore } from '@/store/profileStore';
import { useSettingsStore } from '@/store/settingsStore';
import {
  SettingsButton,
  SettingsGroup,
  SettingsNote,
  SettingsPickerRow,
  SettingsRow,
  SettingsScreen,
} from '@/components/settings/ui';
import { Notice, Sheet, useNotice } from '@/components/profile/ui';
import { goBack } from '@/utils/navigation';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Age in whole years from an ISO date. */
function ageFrom(iso: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null;
  }
  const now = new Date();
  let age = now.getFullYear() - year;
  const beforeBirthday =
    now.getMonth() < month - 1 || (now.getMonth() === month - 1 && now.getDate() < day);
  if (beforeBirthday) age -= 1;
  return age;
}

type VerifyKind = 'email' | 'phone';

export default function PersonalDetailsScreen() {
  const palette = useSettingsPalette();
  const personal = useSettingsStore((state) => state.personal);
  const updatePersonal = useSettingsStore((state) => state.updatePersonal);
  const me = useProfileStore((state) => state.me);
  const storedAccount = useAccountStore((state) => state.accounts.find((item) => item.id === state.activeId));
  // Only the signed-in handle may fill these private fields. An old demo record
  // kept on the device must not answer for the real account.
  const account = storedAccount && storedAccount.username === me ? storedAccount : undefined;
  const updateActive = useAccountStore((state) => state.updateActive);
  const { notice, show } = useNotice();

  const [email, setEmail] = useState(personal.email || account?.email || '');
  const [phone, setPhone] = useState(personal.phone || account?.phone || '');
  const [birthday, setBirthday] = useState(account?.birthday || personal.birthday);
  const [gender, setGender] = useState(account?.gender ?? 'Prefer not to say');
  const [countryCode, setCountryCode] = useState<string>(
    COUNTRY_CODES.find((item) => phone.startsWith(item.code))?.code ?? '+351'
  );

  const [verifiedEmail, setVerifiedEmail] = useState(account?.verifiedEmail ?? false);
  const [verifiedPhone, setVerifiedPhone] = useState(account?.verifiedPhone ?? false);
  const [error, setError] = useState('');

  // Date-of-birth sheet.
  const [dobOpen, setDobOpen] = useState(false);
  const [dobDay, setDobDay] = useState(birthday.slice(8, 10) || '12');
  const [dobMonth, setDobMonth] = useState(birthday.slice(5, 7) || '05');
  const [dobYear, setDobYear] = useState(birthday.slice(0, 4) || '1994');

  // Verification sheet.
  const [verifyKind, setVerifyKind] = useState<VerifyKind | null>(null);
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');

  const age = useMemo(() => ageFrom(birthday), [birthday]);

  /** E.164 of the field: the country code plus the typed digits. */
  const phoneNumber = () => `+${phone.replace(/\D/g, '')}`;

  const sendCode = async () => {
    if (verifyKind === 'phone') {
      if (phone.replace(/\D/g, '').length < 8) {
        setSendError('Enter a full phone number first.');
        return;
      }
      setSending(true);
      setSendError('');
      const result = await sendPhoneCode(phoneNumber());
      setSending(false);
      if (!result.ok) {
        setSendError(result.message);
        return;
      }
      setCodeSent(true);
      setCode('');
      show('Code sent by SMS');
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(cleanEmail)) {
      setSendError('Enter a valid email address first.');
      return;
    }
    setSending(true);
    setSendError('');
    try {
      await sendEmailVerificationLink(cleanEmail);
      setCodeSent(true);
      setCode('');
      show('Verification link sent to your email');
    } catch (error) {
      setSendError(
        error instanceof Error ? error.message : 'Could not send the link. Try again.'
      );
    } finally {
      setSending(false);
    }
  };

  const confirmCode = async () => {
    if (verifyKind === 'email') {
      // Firebase decides: true only after the link in the email is opened.
      setSending(true);
      setSendError('');
      const verified = await refreshEmailVerified();
      setSending(false);
      if (!verified) {
        setSendError('The link is not confirmed yet. Open the email, then try again.');
        return;
      }
      setVerifiedEmail(true);
      updateActive({ email, verifiedEmail: true });
      setVerifyKind(null);
      setCodeSent(false);
      show('Email verified');
      return;
    }
    if (!/^\d{6}$/.test(code)) {
      show('Enter the 6-digit code.');
      return;
    }
    if (verifyKind === 'phone') {
      setSending(true);
      setSendError('');
      const result = await checkPhoneCode(phoneNumber(), code);
      setSending(false);
      if (!result.ok) {
        setSendError(result.message);
        return;
      }
      setVerifiedPhone(true);
      updateActive({ phone, verifiedPhone: true });
      setVerifyKind(null);
      setCodeSent(false);
      setCode('');
      show('Phone verified');
      return;
    }
  };

  const saveBirthday = () => {
    const iso = `${dobYear}-${dobMonth.padStart(2, '0')}-${dobDay.padStart(2, '0')}`;
    const nextAge = ageFrom(iso);
    if (nextAge === null) {
      show('Use a real date.');
      return;
    }
    if (nextAge < MIN_AGE) {
      show(`You must be at least ${MIN_AGE} to use Instagram.`);
      return;
    }
    setBirthday(iso);
    setDobOpen(false);
  };

  const save = () => {
    setError('');
    const cleanEmail = email.trim().toLowerCase();
    const cleanPhone = phone.trim();
    if (!EMAIL_PATTERN.test(cleanEmail)) {
      setError('Enter a valid email address.');
      return;
    }
    if (cleanPhone.replace(/\D/g, '').length < 7) {
      setError('Enter a valid phone number.');
      return;
    }
    if (age === null || age < MIN_AGE) {
      setError(`You must be at least ${MIN_AGE} to use Instagram.`);
      return;
    }
    updatePersonal({ email: cleanEmail, phone: cleanPhone, birthday });
    updateActive({ email: cleanEmail, phone: cleanPhone, gender, birthday, verifiedEmail, verifiedPhone });
    void saveAccountField('email', cleanEmail).catch(() => {});
    void saveAccountField('phone', cleanPhone).catch(() => {});
    show('Personal details saved');
    setTimeout(() => goBack('/settings/account'), 500);
  };

  return (
    <SettingsScreen
      title="Personal details"
      right={
        <Text
          onPress={save}
          accessibilityRole="button"
          accessibilityLabel="Save personal details"
          style={[styles.save, { color: palette.accent }]}>
          Save
        </Text>
      }>
      <SettingsGroup footer="This won't be shown on your public profile.">
        {/* Email. The tick only appears after the code check. */}
        <View style={styles.fieldBlock}>
          <Text style={[styles.label, { color: palette.secondary }]}>Email</Text>
          <View style={styles.inline}>
            <TextInput
              value={email}
              onChangeText={(value) => {
                setEmail(value);
                setVerifiedEmail(false);
                setError('');
              }}
              placeholder="you@example.com"
              placeholderTextColor={palette.secondary}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              accessibilityLabel="Email"
              style={[
                styles.input,
                { color: palette.text, backgroundColor: palette.input, borderColor: palette.border },
              ]}
            />
            {verifiedEmail ? (
              <Ionicons name="checkmark-circle" size={22} color={palette.accent} />
            ) : (
              <Text
                onPress={() => {
                  setVerifyKind('email');
                  setCodeSent(false);
                  setSendError('');
                  setCode('');
                }}
                accessibilityRole="button"
                style={[styles.verify, { color: palette.accent }]}>
                Verify
              </Text>
            )}
          </View>
        </View>

        {/* Phone: country code + number. */}
        <View style={styles.fieldBlock}>
          <Text style={[styles.label, { color: palette.secondary }]}>Phone number</Text>
          <View style={styles.inline}>
            <Text
              onPress={() => undefined}
              style={[styles.country, { color: palette.text, borderColor: palette.border }]}>
              {countryCode}
            </Text>
            <TextInput
              value={phone.startsWith(countryCode) ? phone.slice(countryCode.length).trim() : phone}
              onChangeText={(value) => {
                setPhone(`${countryCode} ${value}`);
                setVerifiedPhone(false);
                setError('');
              }}
              placeholder="912 345 678"
              placeholderTextColor={palette.secondary}
              keyboardType="phone-pad"
              accessibilityLabel="Phone number"
              style={[
                styles.input,
                { color: palette.text, backgroundColor: palette.input, borderColor: palette.border },
              ]}
            />
            {verifiedPhone ? (
              <Ionicons name="checkmark-circle" size={22} color={palette.accent} />
            ) : (
              <Text
                onPress={() => {
                  setVerifyKind('phone');
                  setCodeSent(false);
                  setSendError('');
                  setCode('');
                }}
                accessibilityRole="button"
                style={[styles.verify, { color: palette.accent }]}>
                Verify
              </Text>
            )}
          </View>
        </View>

        <SettingsPickerRow
          title="Country code"
          icon="globe-outline"
          value={countryCode}
          options={COUNTRY_CODES.map((item) => ({ value: item.code, label: `${item.code} · ${item.country}` }))}
          onChange={(value) => {
            setCountryCode(value);
            setPhone((current) => `${value} ${current.replace(/^\+\d+\s*/, '')}`);
            setVerifiedPhone(false);
          }}
          sheetTitle="Country code"
        />

        <SettingsRow
          title="Date of birth"
          subtitle={age !== null ? `Age ${age}` : 'Add your date of birth'}
          value={birthday}
          icon="calendar-outline"
          onPress={() => setDobOpen(true)}
        />

        <SettingsPickerRow
          title="Gender"
          subtitle="Only you can see this."
          icon="male-female-outline"
          value={gender}
          options={GENDER_OPTIONS.map((option) => ({ value: option, label: option }))}
          onChange={setGender}
          sheetTitle="Gender"
        />
      </SettingsGroup>

      {error ? <Text style={[styles.error, { color: palette.danger }]}>{error}</Text> : null}

      <SettingsNote
        text="Your email and phone are used for login, security alerts and account recovery. They stay private."
        icon="lock-closed-outline"
      />
      <SettingsNote
        text={`You must be ${MIN_AGE} or older. The age comes from the date of birth above.`}
        icon="information-circle-outline"
      />

      <Sheet visible={dobOpen} onClose={() => setDobOpen(false)} title="Date of birth">
        <View style={styles.dobRow}>
          {[
            { label: 'DD', value: dobDay, set: setDobDay, max: 2 },
            { label: 'MM', value: dobMonth, set: setDobMonth, max: 2 },
            { label: 'YYYY', value: dobYear, set: setDobYear, max: 4 },
          ].map((field) => (
            <View key={field.label} style={styles.dobField}>
              <Text style={[styles.label, { color: palette.secondary }]}>{field.label}</Text>
              <TextInput
                value={field.value}
                onChangeText={(value) => field.set(value.replace(/\D/g, '').slice(0, field.max))}
                keyboardType="number-pad"
                maxLength={field.max}
                accessibilityLabel={field.label}
                style={[
                  styles.input,
                  styles.dobInput,
                  { color: palette.text, backgroundColor: palette.input, borderColor: palette.border },
                ]}
              />
            </View>
          ))}
        </View>
        <Text style={[styles.helper, { color: palette.secondary }]}>
          {ageFrom(`${dobYear}-${dobMonth.padStart(2, '0')}-${dobDay.padStart(2, '0')}`) ?? '—'} years old
        </Text>
        <SettingsButton label="Save date" onPress={saveBirthday} />
      </Sheet>

      <Sheet
        visible={verifyKind !== null}
        onClose={() => setVerifyKind(null)}
        title={verifyKind === 'email' ? 'Verify email' : 'Verify phone'}>
        <Text style={[styles.sheetBody, { color: palette.secondary }]}>
          {verifyKind === 'phone'
            ? codeSent
              ? `A 6-digit code went by SMS to ${phone}.`
              : `We will send a 6-digit code by SMS to ${phone}.`
            : codeSent
              ? `A verification link went to ${email}. Open it, then tap I have verified.`
              : 'Firebase sends a verification link, so we know the address belongs to you.'}
        </Text>
        {sendError ? (
          <Text style={[styles.sheetBody, { color: palette.danger }]}>{sendError}</Text>
        ) : null}
        {codeSent ? (
          <>
            {verifyKind === 'phone' ? (
              <TextInput
                value={code}
                onChangeText={(value) => setCode(value.replace(/\D/g, '').slice(0, 6))}
                placeholder="123456"
                placeholderTextColor={palette.secondary}
                keyboardType="number-pad"
                maxLength={6}
                accessibilityLabel="6-digit code"
                style={[
                  styles.input,
                  styles.codeInput,
                  { color: palette.text, backgroundColor: palette.input, borderColor: palette.border },
                ]}
              />
            ) : null}
            <View style={styles.sheetActions}>
              <SettingsButton
                label={sending ? 'Checking…' : verifyKind === 'email' ? 'I have verified' : 'Confirm code'}
                onPress={confirmCode}
                disabled={sending || (verifyKind === 'phone' && code.length !== 6)}
              />
              <SettingsButton
                label={sending ? 'Sending…' : verifyKind === 'email' ? 'Send link again' : 'Send again'}
                variant="secondary"
                onPress={sendCode}
                disabled={sending}
              />
            </View>
          </>
        ) : (
          <View style={styles.sheetActions}>
            <SettingsButton
              label={
                sending ? 'Sending…' : verifyKind === 'email' ? 'Send verification link' : 'Send code'
              }
              onPress={sendCode}
              disabled={sending}
            />
          </View>
        )}
      </Sheet>

      <Notice message={notice} />
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  save: { fontSize: 15, fontWeight: '700', paddingHorizontal: 12, paddingVertical: 8 },
  fieldBlock: { paddingHorizontal: 16, paddingVertical: 12, gap: 6 },
  label: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: {
    flex: 1,
    minHeight: 46,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    paddingHorizontal: 12,
    fontSize: 16,
  },
  country: {
    minHeight: 46,
    minWidth: 64,
    textAlign: 'center',
    textAlignVertical: 'center',
    paddingTop: 13,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    fontSize: 15,
  },
  verify: { fontSize: 14, fontWeight: '700', paddingHorizontal: 6 },
  error: { fontSize: 12, paddingHorizontal: 16, paddingTop: 10 },
  helper: { fontSize: 12 },
  dobRow: { flexDirection: 'row', gap: 8, paddingVertical: 8 },
  dobField: { flex: 1, gap: 6 },
  dobInput: { textAlign: 'center' },
  codeInput: { marginTop: 10, letterSpacing: 6, textAlign: 'center' },
  sheetBody: { fontSize: 13, lineHeight: 19, paddingVertical: 8 },
  sheetActions: { gap: 8, paddingTop: 12 },
});
