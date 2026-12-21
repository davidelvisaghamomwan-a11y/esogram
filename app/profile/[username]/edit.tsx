/**
 * Edit profile — /profile/:username/edit
 *
 * Deep link: esogram://profile/alex_travels/edit
 *
 * Sub-links wired here:
 *   Change photo  -> expo-image-picker -> preview -> PUT /users/me/avatar
 *   Username      -> live availability check (GET /check-username)
 *   Bio           -> 150 character counter
 *   Links         -> edit / delete / visibility toggle, add link form
 *   Pronouns      -> picker sheet
 *   Gender        -> picker sheet
 *   Save          -> PUT /users/me -> Zustand -> goBack + "Profile Updated"
 *   Back          -> "Discard changes?" when the form is dirty
 */
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import type { ProfileLink } from '@/lib/profileData';
import {
  BIO_LIMIT,
  CATEGORY_LABELS,
  CATEGORY_OPTIONS,
  COUNTRY_CODES,
  MAX_PROFILE_LINKS,
  MIN_AGE,
  NAME_LIMIT,
} from '@/lib/mockAccount';
import { useProfileStore } from '@/store/profileStore';
import { useAccountStore } from '@/store/accountStore';
import { useSettingsStore } from '@/store/settingsStore';
import {
  ApiError,
  checkUsernameAvailability,
  fetchSessionUser,
  refreshEmailVerified,
  sendEmailVerificationLink,
  updateMyProfile,
} from '@/lib/api';
import { invalidateProfileQueries, optimisticallyUpdateProfileEdit } from '@/lib/profileQueries';
import { checkPhoneCode, saveAccountField, sendPhoneCode } from '@/lib/settingsApi';
import { ageFromISO, dobProblem } from '@/lib/dob';
import { uploadAvatar, type PickedMedia } from '@/lib/uploads';
import { USERNAME_TAKEN, normalizeUsername, usernameError } from '@/lib/username';
import {
  Empty,
  ListRow,
  Notice,
  PrimaryButton,
  ScreenHeader,
  SectionLabel,
  Sheet,
  useNotice,
} from '@/components/profile/ui';
import { goBack } from '@/utils/navigation';


const URL_PATTERN = /^https?:\/\/\S+\.\S+/i;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const PRONOUNS = ['he/him', 'she/her', 'they/them', 'he/they', 'she/they', 'Prefer not to say'];
const GENDERS = ['Male', 'Female', 'Prefer not to say'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

type VerifyKind = 'email' | 'phone';

function splitPhone(raw: string | null | undefined): { code: string; national: string } {
  const clean = (raw ?? '').trim();
  const match = [...COUNTRY_CODES]
    .sort((a, b) => b.code.length - a.code.length)
    .find((item) => clean.startsWith(item.code));
  if (match) return { code: match.code, national: clean.slice(match.code.length).trim() };
  return { code: '', national: clean };
}

/** Real saved date, for example 14 Mar 1990. */
function formatDob(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return '';
  const month = MONTHS[Number(match[2]) - 1];
  return month ? `${Number(match[3])} ${month} ${match[1]}` : '';
}

function digits(value: string): string {
  return value.replace(/\D/g, '');
}

export default function EditProfileScreen() {
  const { username: rawUsername } = useLocalSearchParams<{ username?: string }>();
  const theme = useTheme();
  const { gutter, width } = useLayout();
  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const updateUser = useProfileStore((state) => state.updateUser);
  const renameMe = useProfileStore((state) => state.renameMe);
  const addLink = useProfileStore((state) => state.addLink);
  const updateLink = useProfileStore((state) => state.updateLink);
  const removeLink = useProfileStore((state) => state.removeLink);
  // Category and the pronoun switch belong to the account record, not the
  // public profile row, because they are account settings.
  const accountRecord = useAccountStore((state) =>
    state.accounts.find((item) => item.id === state.activeId)
  );
  const updateActive = useAccountStore((state) => state.updateActive);
  const { notice, show } = useNotice();

  const username = typeof rawUsername === 'string' && rawUsername ? rawUsername : me;
  const account = users[username] ?? users[me];
  const isMe = account.username === me;

  const [displayName, setDisplayName] = useState(account.displayName);
  const [handle, setHandle] = useState(account.username);
  const [bio, setBio] = useState(account.bio);
  const [pronouns, setPronouns] = useState(account.pronouns);
  const [gender, setGender] = useState(account.gender ?? '');
  const [savedGender, setSavedGender] = useState(account.gender ?? '');
  // Personal details live on the account row and load from /api/me.
  const [email, setEmail] = useState(accountRecord?.email ?? '');
  const [savedEmail, setSavedEmail] = useState(accountRecord?.email ?? '');
  const [emailVerified, setEmailVerified] = useState(Boolean(accountRecord?.verifiedEmail));
  const initialPhone = splitPhone(accountRecord?.phone ?? '');
  const [countryCode, setCountryCode] = useState(initialPhone.code);
  const [phoneNational, setPhoneNational] = useState(initialPhone.national);
  const [savedPhone, setSavedPhone] = useState(accountRecord?.phone ?? '');
  const [phoneVerified, setPhoneVerified] = useState(Boolean(accountRecord?.verifiedPhone));
  const [dob, setDob] = useState(accountRecord?.birthday ?? '');
  const [savedDob, setSavedDob] = useState(accountRecord?.birthday ?? '');
  const [avatar, setAvatar] = useState(account.avatar);
  // The picked file, kept until Save uploads it (POST /api/me/avatar).
  const [avatarAsset, setAvatarAsset] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [linksDraft, setLinksDraft] = useState<ProfileLink[]>(account.links);
  const [linkSheet, setLinkSheet] = useState<{ mode: 'add' } | { mode: 'edit'; link: ProfileLink } | null>(null);
  const [linkTitle, setLinkTitle] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkError, setLinkError] = useState('');
  const [pronounSheet, setPronounSheet] = useState(false);
  const [genderSheet, setGenderSheet] = useState(false);
  const [categorySheet, setCategorySheet] = useState(false);
  const [countrySheet, setCountrySheet] = useState(false);
  const [dobSheet, setDobSheet] = useState(false);
  const [dobDay, setDobDay] = useState('1');
  const [dobMonth, setDobMonth] = useState('1');
  const [dobYear, setDobYear] = useState('2000');
  const [verifyKind, setVerifyKind] = useState<VerifyKind | null>(null);
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState('');
  const [sendingCode, setSendingCode] = useState(false);
  const [verifyError, setVerifyError] = useState('');
  const [category, setCategory] = useState(accountRecord?.category ?? 'personal');
  const [showPronouns, setShowPronouns] = useState(accountRecord?.showPronouns ?? true);
  const [saving, setSaving] = useState(false);
  const savedRef = useRef(false);

  const normalizedHandle = normalizeUsername(handle);
  const handleChanged = normalizedHandle !== account.username;
  const handleValid = !usernameError(normalizedHandle);
  const handleTaken = Boolean(users[normalizedHandle]) && normalizedHandle !== account.username;
  const handleOk = handleValid && !handleTaken;
  const bioLeft = BIO_LIMIT - bio.length;
  const fullPhone = [countryCode, phoneNational.trim()].filter(Boolean).join(' ').trim();

  /* Load the real account row: email, phone, birthday, gender and verify state. */
  useEffect(() => {
    let active = true;
    void fetchSessionUser()
      .then((profile) => {
        if (!active || !profile) return;
        const nextEmail = profile.email ?? '';
        setEmail(nextEmail);
        setSavedEmail(nextEmail);
        setEmailVerified(Boolean(profile.emailVerified));
        const nextPhone = profile.phone ?? '';
        const parts = splitPhone(nextPhone);
        setCountryCode(parts.code);
        setPhoneNational(parts.national);
        setSavedPhone(nextPhone);
        setPhoneVerified(Boolean(profile.phoneVerified));
        setDob(profile.birthday ?? '');
        setSavedDob(profile.birthday ?? '');
        const nextGender = profile.gender ?? '';
        setGender(nextGender);
        setSavedGender(nextGender);
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const dirty = useMemo(
    () =>
      displayName !== account.displayName ||
      normalizedHandle !== account.username ||
      bio !== account.bio ||
      pronouns !== account.pronouns ||
      gender !== savedGender ||
      dob !== savedDob ||
      email.trim().toLowerCase() !== savedEmail.trim().toLowerCase() ||
      digits(fullPhone) !== digits(savedPhone) ||
      avatar !== account.avatar ||
      JSON.stringify(linksDraft) !== JSON.stringify(account.links),
    [displayName, normalizedHandle, account, bio, pronouns, gender, savedGender, dob, savedDob, email, savedEmail, fullPhone, savedPhone, avatar, linksDraft]
  );

  const openDobPicker = () => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dob);
    if (match) {
      setDobYear(match[1]);
      setDobMonth(String(Number(match[2])));
      setDobDay(String(Number(match[3])));
    } else {
      // Neutral starting point for a picker when no date is saved yet.
      const fallback = new Date();
      fallback.setFullYear(fallback.getFullYear() - 18);
      setDobYear(String(fallback.getFullYear()));
      setDobMonth(String(fallback.getMonth() + 1));
      setDobDay(String(fallback.getDate()));
    }
    setDobSheet(true);
  };

  const pickerISO = () => {
    const year = Number(dobYear);
    const month = Number(dobMonth);
    const day = Number(dobDay);
    const daysInMonth = new Date(year, month, 0).getDate();
    return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(Math.min(day, daysInMonth)).padStart(2, '0')}`;
  };

  const confirmDob = () => {
    const iso = pickerISO();
    const age = ageFromISO(iso);
    if (age === null) {
      show('Choose a real date.');
      return;
    }
    if (age < MIN_AGE) {
      show(`You must be at least ${MIN_AGE} to use Esogram.`);
      return;
    }
    setDob(iso);
    setDobSheet(false);
  };

  const sendVerifyCode = async () => {
    setVerifyError('');
    if (verifyKind === 'email') {
      const cleanEmail = email.trim().toLowerCase();
      if (!EMAIL_PATTERN.test(cleanEmail)) {
        setVerifyError('Enter a valid email address first.');
        return;
      }
      setSendingCode(true);
      try {
        await sendEmailVerificationLink(cleanEmail);
        setCodeSent(true);
        show(cleanEmail === savedEmail.toLowerCase() ? 'Verification link sent to your email' : 'Verification link sent to your new email');
      } catch (error) {
        setVerifyError(error instanceof Error ? error.message : 'Could not send the link. Try again.');
      } finally {
        setSendingCode(false);
      }
      return;
    }
    if (digits(fullPhone).length < 8) {
      setVerifyError('Enter a full phone number first.');
      return;
    }
    setSendingCode(true);
    const result = await sendPhoneCode(`+${digits(fullPhone)}`);
    setSendingCode(false);
    if (!result.ok) {
      setVerifyError(result.message);
      return;
    }
    setCodeSent(true);
    setCode('');
    show('Code sent by SMS');
  };

  const confirmVerify = async () => {
    setVerifyError('');
    if (verifyKind === 'email') {
      setSendingCode(true);
      const verified = await refreshEmailVerified();
      setSendingCode(false);
      if (!verified) {
        setVerifyError('The link is not confirmed yet. Open the email, then try again.');
        return;
      }
      // The Worker copies a verified Firebase address into the account row.
      const fresh = await fetchSessionUser().catch(() => null);
      const nextEmail = fresh?.email ?? email.trim().toLowerCase();
      setEmail(nextEmail);
      setSavedEmail(nextEmail);
      setEmailVerified(true);
      updateActive({ email: nextEmail, verifiedEmail: true });
      useSettingsStore.getState().updatePersonal({ email: nextEmail });
      setVerifyKind(null);
      setCodeSent(false);
      show('Email verified');
      return;
    }
    if (!/^\d{6}$/.test(code)) {
      setVerifyError('Enter the 6-digit code.');
      return;
    }
    setSendingCode(true);
    const result = await checkPhoneCode(`+${digits(fullPhone)}`, code);
    setSendingCode(false);
    if (!result.ok) {
      setVerifyError(result.message);
      return;
    }
    setSavedPhone(fullPhone);
    setPhoneVerified(true);
    updateActive({ phone: fullPhone, verifiedPhone: true });
    useSettingsStore.getState().updatePersonal({ phone: fullPhone });
    setVerifyKind(null);
    setCodeSent(false);
    setCode('');
    show('Phone verified');
  };

  const avatarSize = Math.round(Math.min(104, Math.max(84, width * 0.24)));

  const leave = () => {
    if (!dirty || savedRef.current) {
      goBack(`/profile/${account.username}`);
      return;
    }
    Alert.alert('Discard changes?', 'Your edits will not be saved.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => goBack(`/profile/${account.username}`) },
    ]);
  };

  /** ImagePicker -> preview in the header -> saved by PUT /users/me/avatar. */
  const changePhoto = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      show('Photo access is needed to change your photo.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85,
    });
    if (result.canceled || !result.assets[0]) return;
    setAvatarAsset(result.assets[0]);
    setAvatar(result.assets[0].uri);
  };

  const openAddLink = () => {
    // Five is the Instagram limit. A sixth would be dropped on save.
    if (linksDraft.length >= MAX_PROFILE_LINKS) {
      show(`You can add ${MAX_PROFILE_LINKS} links.`);
      return;
    }
    setLinkTitle('');
    setLinkUrl('');
    setLinkError('');
    setLinkSheet({ mode: 'add' });
  };

  const openEditLink = (link: ProfileLink) => {
    setLinkTitle(link.title);
    setLinkUrl(link.url);
    setLinkError('');
    setLinkSheet({ mode: 'edit', link });
  };

  const submitLink = () => {
    const url = linkUrl.trim();
    if (!URL_PATTERN.test(url)) {
      setLinkError('Enter a full URL that starts with https://');
      return;
    }
    const title = linkTitle.trim() || url.replace(/^https?:\/\//, '');
    if (linkSheet?.mode === 'edit') {
      const next = { ...linkSheet.link, title, url };
      setLinksDraft((items) => items.map((item) => (item.id === next.id ? next : item)));
      setLinkSheet(null);
      show('Link updated');
      return;
    }
    const link: ProfileLink = { id: `draft-${Date.now()}`, title, url, visible: true };
    setLinksDraft((items) => [...items, link]);
    setLinkSheet(null);
    show('Link added');
  };

  const confirmDeleteLink = (link: ProfileLink) => {
    Alert.alert('Delete link?', `“${link.title}” will be removed from your profile.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => setLinksDraft((items) => items.filter((item) => item.id !== link.id)),
      },
    ]);
  };

  const save = async () => {
    if (!isMe || saving) return;
    if (!handleOk) {
      Alert.alert('Check your username', handleTaken ? USERNAME_TAKEN : usernameError(normalizedHandle) ?? USERNAME_TAKEN);
      return;
    }
    if (bio.length > 150) return;
    const cleanEmail = email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(cleanEmail)) {
      Alert.alert('Check your email', 'Enter a valid email address.');
      return;
    }
    const phoneDigits = digits(fullPhone);
    if (phoneNational.trim() && phoneDigits.length < 7) {
      Alert.alert('Check your phone number', 'Enter a valid phone number.');
      return;
    }
    // Date of birth is required once and must pass the 13+ rule.
    const birthDate = dob;
    if (!birthDate) {
      Alert.alert('Add your date of birth', 'Only you can see this. You must be 13 or older.');
      openDobPicker();
      return;
    }
    const dateProblem = dobProblem(birthDate);
    if (dateProblem) {
      Alert.alert('Check your date of birth', dateProblem);
      return;
    }
    const emailChanged = cleanEmail !== savedEmail.trim().toLowerCase();
    const phoneChanged = phoneDigits !== digits(savedPhone);
    setSaving(true);

    // Other devices and the next launch read the Worker row, so the photo and
    // the text are saved there first. The cached profile header updates
    // optimistically and rolls back if the Worker rejects the save.
    const profileTarget = { userId: account.id, username: account.username };
    const editSeed = {
      id: account.id,
      userId: account.id,
      username: account.username,
      displayName: account.displayName,
      avatarUrl: typeof account.avatar === 'string' ? account.avatar : '',
      bio: account.bio ?? '',
      isVerified: Boolean(account.isVerified),
      isPrivate: Boolean(account.isPrivate),
    };
    const nextDisplayName = displayName.trim() || normalizedHandle;
    const rollbackText = optimisticallyUpdateProfileEdit(profileTarget, {
      displayName: nextDisplayName,
      bio,
      username: handleChanged ? normalizedHandle : undefined,
    }, editSeed);
    let rollbackAvatar: (() => void) | null = null;
    let nextAvatar = avatar;
    let photoFailed = false;
    try {
      if (avatarAsset) {
        const picked: PickedMedia = {
          uri: avatarAsset.uri,
          kind: 'image',
          fileName: avatarAsset.fileName ?? 'avatar.jpg',
          mimeType: avatarAsset.mimeType ?? 'image/jpeg',
          width: avatarAsset.width,
          height: avatarAsset.height,
          fileSize: avatarAsset.fileSize ?? null,
          durationMs: null,
        };
        // A photo that will not upload must not throw away the text.
        try {
          nextAvatar = (await uploadAvatar(picked)).url;
        } catch {
          // Keep the currently saved photo visible if upload or old-file cleanup
          // fails. Never persist the temporary picker URI as the profile avatar.
          nextAvatar = account.avatar;
          photoFailed = true;
        }
      }
      if (nextAvatar !== account.avatar) {
        rollbackAvatar = optimisticallyUpdateProfileEdit(profileTarget, { avatarUrl: nextAvatar });
      }
      // Every field here is saved on the Worker, so another phone and the
      // next launch read the same profile.
      await updateMyProfile({
        displayName: nextDisplayName,
        bio,
        username: handleChanged ? normalizedHandle : undefined,
        gender: gender || undefined,
        pronouns,
      });
      // Birthday is private account data on the users row. A failed save must
      // show an error and keep the typed values in the form.
      if (birthDate !== savedDob) {
        const saved = await saveAccountField('birthday', birthDate);
        if (!saved.ok) throw new Error(saved.message || 'Could not save your date of birth.');
      }
      // Clearing the phone number is saved at once. A new number must pass
      // SMS verification first, so it is saved from the verify sheet only.
      if (!phoneDigits && savedPhone) {
        const saved = await saveAccountField('phone', '');
        if (!saved.ok) throw new Error(saved.message || 'Could not save your phone number.');
      }
      // A changed login email goes through Firebase first. The old email stays
      // until the link in the new inbox is opened.
      if (emailChanged) {
        await sendEmailVerificationLink(cleanEmail);
      }
    } catch (error) {
      rollbackAvatar?.();
      rollbackText();
      setSaving(false);
      if (error instanceof ApiError && error.code === 'username_taken') {
        const check = await checkUsernameAvailability(normalizedHandle).catch(() => null);
        const free = check?.suggestions ?? [];
        Alert.alert(
          'Username taken',
          free.length ? `${USERNAME_TAKEN}. Try ${free.map((name) => `@${name}`).join(', ')}.` : USERNAME_TAKEN
        );
        return;
      }
      show(error instanceof Error && error.message ? error.message : 'Could not save your profile. Check your connection and try again.');
      return;
    }
    setAvatar(nextAvatar);
    setAvatarAsset(null);

    // The Worker accepted the new handle, so the device rows follow it.
    if (handleChanged) renameMe(normalizedHandle);
    updateUser({
      displayName: displayName.trim() || normalizedHandle,
      bio,
      pronouns,
      gender,
      avatar: nextAvatar,
    });
    // Account-level fields: the profile shows the category label and the
    // pronoun row only when the switch is on.
    setSavedDob(birthDate);
    setSavedGender(gender);
    if (!phoneDigits && savedPhone) setSavedPhone('');
    const nextSavedEmail = emailChanged ? savedEmail : cleanEmail;
    updateActive({
      category,
      showPronouns,
      pronouns,
      email: nextSavedEmail,
      phone: !phoneChanged ? savedPhone : (phoneDigits ? savedPhone : ''),
      gender,
      birthday: birthDate,
      verifiedEmail: emailVerified,
      verifiedPhone: phoneVerified,
    });
    useSettingsStore.getState().updatePersonal({ phone: phoneChanged && phoneDigits ? savedPhone : fullPhone, birthday: birthDate });
    // The links were edited locally above; push them, then add/remove the difference.
    account.links.forEach((link) => {
      if (!linksDraft.some((item) => item.id === link.id)) removeLink(link.id);
    });
    linksDraft.forEach((link) => {
      if (link.id.startsWith('draft-')) {
        addLink(link.title, link.url);
      } else {
        updateLink(link.id, { title: link.title, url: link.url, visible: link.visible });
      }
    });
    invalidateProfileQueries();
    if (emailChanged || phoneChanged) {
      // Keep the screen open so the new email or phone can be verified.
      savedRef.current = true;
      show(emailChanged ? 'Check your new email to verify it. Old email stays until then.' : 'Verify your new phone number to save it.');
      setVerifyKind(emailChanged ? 'email' : 'phone');
      setCodeSent(false);
      setCode('');
      setVerifyError('');
      return;
    }
    savedRef.current = true;
    show(photoFailed ? 'Profile saved, but the photo did not upload. Try the photo again.' : 'Profile Updated');
    setTimeout(() => goBack(`/profile/${normalizedHandle}`), 600);
  };

  if (!isMe) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
        <ScreenHeader title="Edit profile" />
        <Empty text="You can only edit your own profile." />
        <View style={{ paddingHorizontal: gutter }}>
          <PrimaryButton label={`Open @${account.username}`} onPress={() => goBack(`/profile/${account.username}`)} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <KeyboardAvoidingView
        style={styles.screen}
        enabled
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}>
        <ScreenHeader
          title="Edit profile"
          onBack={leave}
          right={
            <Pressable onPress={save} disabled={saving} style={styles.saveButton} accessibilityRole="button">
              <Text style={[styles.saveLabel, { color: saving ? theme.textMuted : theme.accent }]}>
                {saving ? 'Saving' : 'Save'}
              </Text>
            </Pressable>
          }
        />

        <ScrollView
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
          contentContainerStyle={{ paddingHorizontal: gutter, paddingBottom: 280 }}>
          <View style={styles.photoWrap}>
            <Image
              source={{ uri: avatar }}
              style={{ width: avatarSize, height: avatarSize, borderRadius: avatarSize / 2, backgroundColor: theme.skeleton }}
            />
            <Pressable onPress={() => void changePhoto()} accessibilityRole="button" style={styles.changePhoto}>
              <Text style={[styles.changePhotoText, { color: theme.accent }]}>Change profile photo</Text>
            </Pressable>
          </View>

          <SectionLabel>Name</SectionLabel>
          <TextInput
            value={displayName}
            onChangeText={setDisplayName}
            maxLength={NAME_LIMIT}
            placeholder="Your name"
            placeholderTextColor={theme.textMuted}
            style={[styles.input, { color: theme.text, backgroundColor: theme.background, borderColor: theme.border }]}
          />

          <SectionLabel>Username</SectionLabel>
          <View
            style={[
              styles.inputRow,
              { backgroundColor: theme.background, borderColor: handleChanged && !handleOk ? theme.danger : theme.border },
            ]}>
            <TextInput
              value={handle}
              onChangeText={setHandle}
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={30}
              placeholder="username"
              placeholderTextColor={theme.textMuted}
              style={[styles.inputInline, { color: theme.text }]}
            />
            {handleChanged ? (
              handleOk ? (
                <Ionicons name="checkmark-circle" size={20} color="#2E7D32" />
              ) : (
                <Ionicons name="alert-circle" size={20} color={theme.danger} />
              )
            ) : (
              <Ionicons name="checkmark-circle" size={20} color={theme.textMuted} />
            )}
          </View>
          {handleChanged && !handleOk ? (
            <Text style={[styles.helper, { color: theme.danger }]}>
              {handleTaken ? USERNAME_TAKEN : usernameError(normalizedHandle) ?? USERNAME_TAKEN}
            </Text>
          ) : handleChanged ? (
            <Text style={[styles.helper, { color: '#2E7D32' }]}>✓ Available</Text>
          ) : null}

          <SectionLabel>Bio</SectionLabel>
          <TextInput
            value={bio}
            onChangeText={(value) => setBio(value.slice(0, BIO_LIMIT))}
            multiline
            maxLength={BIO_LIMIT}
            placeholder="Tell people about yourself"
            placeholderTextColor={theme.textMuted}
            style={[styles.input, styles.multiline, { color: theme.text, backgroundColor: theme.background, borderColor: theme.border }]}
          />
          <Text style={[styles.counter, { color: bioLeft < 0 ? theme.danger : theme.textMuted }]}>{bioLeft}</Text>

          <SectionLabel>Links</SectionLabel>
          {linksDraft.length === 0 ? (
            <Text style={[styles.helper, { color: theme.textMuted }]}>No links yet. Add one below.</Text>
          ) : null}
          {linksDraft.map((link) => (
            <View key={link.id} style={[styles.linkRow, { borderColor: theme.border }]}>
              <View style={styles.linkBody}>
                <Text style={[styles.linkTitle, { color: theme.text }]} numberOfLines={1}>
                  {link.title}
                </Text>
                <Text style={[styles.linkUrl, { color: theme.textMuted }]} numberOfLines={1}>
                  {link.url}
                </Text>
              </View>
              <Pressable onPress={() => openEditLink(link)} style={styles.linkIcon} accessibilityRole="button" accessibilityLabel={`Edit ${link.title}`}>
                <Ionicons name="create-outline" size={20} color={theme.text} />
              </Pressable>
              <Pressable onPress={() => confirmDeleteLink(link)} style={styles.linkIcon} accessibilityRole="button" accessibilityLabel={`Delete ${link.title}`}>
                <Ionicons name="trash-outline" size={20} color={theme.danger} />
              </Pressable>
              <Switch
                value={link.visible}
                onValueChange={(value) =>
                  setLinksDraft((items) => items.map((item) => (item.id === link.id ? { ...item, visible: value } : item)))
                }
                trackColor={{ true: theme.accent, false: theme.border }}
                thumbColor={theme.background}
              />
            </View>
          ))}
          <Pressable onPress={openAddLink} style={styles.addLink} accessibilityRole="button">
            <Ionicons name="add-circle-outline" size={20} color={theme.accent} />
            <Text style={[styles.addLinkText, { color: theme.accent }]}>Add link</Text>
          </Pressable>

          <SectionLabel>Pronouns</SectionLabel>
          <ListRow
            title={pronouns || 'Select pronouns'}
            onPress={() => setPronounSheet(true)}
            right={<Ionicons name="chevron-forward" size={18} color={theme.textMuted} />}
          />
          <View style={styles.switchRow}>
            <Text style={[styles.switchLabel, { color: theme.text }]}>Show pronouns on profile</Text>
            <Switch
              value={showPronouns}
              onValueChange={setShowPronouns}
              accessibilityLabel="Show pronouns on profile"
              trackColor={{ true: theme.accent, false: theme.border }}
              thumbColor={theme.background}
            />
          </View>

          <SectionLabel>Category</SectionLabel>
          <ListRow
            title={
              category === 'creator'
                ? `Creator · ${CATEGORY_LABELS[0]}`
                : category === 'business'
                  ? 'Business'
                  : 'Personal'
            }
            subtitle={
              category === 'creator'
                ? 'Your category label shows on your profile.'
                : category === 'business'
                  ? 'Contact buttons show on your profile.'
                  : 'No label on your profile.'
            }
            onPress={() => setCategorySheet(true)}
            right={<Ionicons name="chevron-forward" size={18} color={theme.textMuted} />}
          />

          <SectionLabel>Personal details</SectionLabel>
          <Text style={[styles.helper, { color: theme.textMuted }]}>
            {"This won't be shown on your public profile."}
          </Text>

          {/* Email: shows the real login email and its verified state. */}
          <SectionLabel>Email</SectionLabel>
          <View style={styles.verifyRow}>
            <TextInput
              value={email}
              onChangeText={(value) => {
                setEmail(value);
                setVerifyError('');
              }}
              placeholder="Add"
              placeholderTextColor={theme.textMuted}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              accessibilityLabel="Email"
              style={[styles.input, styles.verifyInput, { color: theme.text, backgroundColor: theme.background, borderColor: theme.border }]}
            />
            {emailVerified && email.trim().toLowerCase() === savedEmail.trim().toLowerCase() ? (
              <View style={styles.verifiedBadge}>
                <Ionicons name="checkmark-circle" size={18} color={theme.accent} />
                <Text style={[styles.verifiedText, { color: theme.text }]}>Verified</Text>
              </View>
            ) : (
              <Pressable
                onPress={() => { setVerifyKind('email'); setCodeSent(false); setCode(''); setVerifyError(''); }}
                accessibilityRole="button"
                style={styles.verifyButton}>
                <Text style={[styles.verifyAction, { color: theme.accent }]}>Verify</Text>
              </Pressable>
            )}
          </View>

          {/* Phone: country code and number. */}
          <SectionLabel>Phone number</SectionLabel>
          <View style={styles.verifyRow}>
            <TextInput
              value={phoneNational}
              onChangeText={(value) => {
                setPhoneNational(value);
                setVerifyError('');
              }}
              placeholder="Add"
              placeholderTextColor={theme.textMuted}
              keyboardType="phone-pad"
              accessibilityLabel="Phone number"
              style={[styles.input, styles.verifyInput, { color: theme.text, backgroundColor: theme.background, borderColor: theme.border }]}
            />
            {phoneVerified && digits(fullPhone) === digits(savedPhone) && digits(fullPhone).length > 0 ? (
              <View style={styles.verifiedBadge}>
                <Ionicons name="checkmark-circle" size={18} color={theme.accent} />
                <Text style={[styles.verifiedText, { color: theme.text }]}>Verified</Text>
              </View>
            ) : (
              <Pressable
                onPress={() => { setVerifyKind('phone'); setCodeSent(false); setCode(''); setVerifyError(''); }}
                accessibilityRole="button"
                style={styles.verifyButton}>
                <Text style={[styles.verifyAction, { color: theme.accent }]}>Verify</Text>
              </Pressable>
            )}
          </View>

          <ListRow
            title="Country code"
            subtitle={countryCode || 'Add'}
            onPress={() => setCountrySheet(true)}
            right={<Ionicons name="chevron-forward" size={18} color={theme.textMuted} />}
          />

          <ListRow
            title="Date of birth"
            subtitle="Only you can see this. You must be 13 or older."
            onPress={openDobPicker}
            right={
              <View style={styles.rowValue}>
                <Text style={[styles.rowValueText, { color: dob ? theme.text : theme.textMuted }]}>
                  {dob ? formatDob(dob) : 'Add'}
                </Text>
                <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
              </View>
            }
          />

          <ListRow
            title="Gender"
            subtitle="Only you can see this."
            onPress={() => setGenderSheet(true)}
            right={
              <View style={styles.rowValue}>
                <Text style={[styles.rowValueText, { color: gender ? theme.text : theme.textMuted }]}>
                  {gender || 'Add'}
                </Text>
                <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
              </View>
            }
          />
        </ScrollView>

        {/* Add / edit link sheet */}
        <Sheet
          visible={linkSheet !== null}
          onClose={() => setLinkSheet(null)}
          title={linkSheet?.mode === 'edit' ? 'Edit link' : 'Add link'}>
          <SectionLabel>Title</SectionLabel>
          <TextInput
            value={linkTitle}
            onChangeText={setLinkTitle}
            placeholder="Title"
            placeholderTextColor={theme.textMuted}
            style={[styles.input, { color: theme.text, backgroundColor: theme.background, borderColor: theme.border }]}
          />
          <SectionLabel>URL</SectionLabel>
          <TextInput
            value={linkUrl}
            onChangeText={(value) => {
              setLinkUrl(value);
              setLinkError('');
            }}
            placeholder="https://"
            placeholderTextColor={theme.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            style={[
              styles.input,
              { color: theme.text, backgroundColor: theme.background, borderColor: linkError ? theme.danger : theme.border },
            ]}
          />
          {linkError ? <Text style={[styles.helper, { color: theme.danger }]}>{linkError}</Text> : null}
          <View style={styles.sheetGap} />
          <PrimaryButton label={linkSheet?.mode === 'edit' ? 'Save link' : 'Add link'} onPress={submitLink} />
          <View style={styles.sheetGap} />
          <PrimaryButton label="Cancel" variant="secondary" onPress={() => setLinkSheet(null)} />
        </Sheet>

        <Sheet visible={pronounSheet} onClose={() => setPronounSheet(false)} title="Pronouns">
          {PRONOUNS.map((option) => (
            <ListRow
              key={option}
              title={option}
              onPress={() => {
                setPronouns(option);
                setPronounSheet(false);
              }}
              right={pronouns === option ? <Ionicons name="checkmark" size={20} color={theme.accent} /> : undefined}
            />
          ))}
          {/* Custom pronouns: the same list plus a free field would need a
              second modal, so "Prefer not to say" covers the case here. */}
        </Sheet>

        <Sheet visible={categorySheet} onClose={() => setCategorySheet(false)} title="Category">
          {CATEGORY_OPTIONS.map((option) => (
            <ListRow
              key={option.value}
              title={option.label}
              subtitle={option.body}
              onPress={() => {
                setCategory(option.value);
                setCategorySheet(false);
              }}
              right={category === option.value ? <Ionicons name="checkmark" size={20} color={theme.accent} /> : undefined}
            />
          ))}
        </Sheet>

        <Sheet visible={genderSheet} onClose={() => setGenderSheet(false)} title="Gender">
          {GENDERS.map((option) => (
            <ListRow
              key={option}
              title={option}
              onPress={() => {
                setGender(option);
                setGenderSheet(false);
              }}
              right={gender === option ? <Ionicons name="checkmark" size={20} color={theme.accent} /> : undefined}
            />
          ))}
        </Sheet>

        <Sheet visible={countrySheet} onClose={() => setCountrySheet(false)} title="Country code">
          {COUNTRY_CODES.map((item) => (
            <ListRow
              key={item.code}
              title={`${item.code} · ${item.country}`}
              onPress={() => {
                setCountryCode(item.code);
                setCountrySheet(false);
              }}
              right={countryCode === item.code ? <Ionicons name="checkmark" size={20} color={theme.accent} /> : undefined}
            />
          ))}
        </Sheet>

        <Sheet visible={dobSheet} onClose={() => setDobSheet(false)} title="Date of birth">
          <Text style={[styles.dobPreview, { color: theme.text }]}>
            {formatDob(pickerISO())}
          </Text>
          <View style={styles.dobPickerRow}>
            <View style={styles.dobPickerCol}>
              <Text style={[styles.dobPickerLabel, { color: theme.textMuted }]}>Day</Text>
              <View style={styles.dobStepper}>
                <Pressable onPress={() => setDobDay(String(Math.max(1, Number(dobDay) - 1)))} style={styles.dobStepButton} accessibilityRole="button" accessibilityLabel="Day down">
                  <Ionicons name="chevron-down" size={18} color={theme.text} />
                </Pressable>
                <Text style={[styles.dobStepValue, { color: theme.text }]}>{Number(dobDay)}</Text>
                <Pressable onPress={() => setDobDay(String(Math.min(new Date(Number(dobYear), Number(dobMonth), 0).getDate(), Number(dobDay) + 1)))} style={styles.dobStepButton} accessibilityRole="button" accessibilityLabel="Day up">
                  <Ionicons name="chevron-up" size={18} color={theme.text} />
                </Pressable>
              </View>
            </View>
            <View style={styles.dobPickerCol}>
              <Text style={[styles.dobPickerLabel, { color: theme.textMuted }]}>Month</Text>
              <View style={styles.dobStepper}>
                <Pressable onPress={() => setDobMonth(String(Math.max(1, Number(dobMonth) - 1)))} style={styles.dobStepButton} accessibilityRole="button" accessibilityLabel="Month down">
                  <Ionicons name="chevron-down" size={18} color={theme.text} />
                </Pressable>
                <Text style={[styles.dobStepValue, { color: theme.text }]}>{MONTHS[Number(dobMonth) - 1]}</Text>
                <Pressable onPress={() => setDobMonth(String(Math.min(12, Number(dobMonth) + 1)))} style={styles.dobStepButton} accessibilityRole="button" accessibilityLabel="Month up">
                  <Ionicons name="chevron-up" size={18} color={theme.text} />
                </Pressable>
              </View>
            </View>
            <View style={styles.dobPickerCol}>
              <Text style={[styles.dobPickerLabel, { color: theme.textMuted }]}>Year</Text>
              <View style={styles.dobStepper}>
                <Pressable onPress={() => setDobYear(String(Number(dobYear) - 1))} style={styles.dobStepButton} accessibilityRole="button" accessibilityLabel="Year down">
                  <Ionicons name="chevron-down" size={18} color={theme.text} />
                </Pressable>
                <Text style={[styles.dobStepValue, { color: theme.text }]}>{dobYear}</Text>
                <Pressable onPress={() => setDobYear(String(Number(dobYear) + 1))} style={styles.dobStepButton} accessibilityRole="button" accessibilityLabel="Year up">
                  <Ionicons name="chevron-up" size={18} color={theme.text} />
                </Pressable>
              </View>
            </View>
          </View>
          <Text style={[styles.helper, { color: theme.textMuted }]}>
            {ageFromISO(pickerISO()) ?? '—'} years old. You must be {MIN_AGE} or older.
          </Text>
          <View style={styles.sheetGap} />
          <PrimaryButton label="Save date" onPress={confirmDob} />
          <View style={styles.sheetGap} />
          <PrimaryButton label="Cancel" variant="secondary" onPress={() => setDobSheet(false)} />
        </Sheet>

        <Sheet
          visible={verifyKind !== null}
          onClose={() => setVerifyKind(null)}
          title={verifyKind === 'email' ? 'Verify email' : 'Verify phone'}>
          <Text style={[styles.helper, { color: theme.textMuted }]}>
            {verifyKind === 'phone'
              ? codeSent
                ? `A 6-digit code went by SMS to ${fullPhone}.`
                : `We will send a 6-digit code by SMS to ${fullPhone} to save this number.`
              : codeSent
                ? `A verification link went to ${email.trim().toLowerCase()}. Open it, then tap I have verified.`
                : email.trim().toLowerCase() !== savedEmail.trim().toLowerCase()
                  ? 'Firebase sends a link to the new address. Your old email stays until you open it.'
                  : 'Firebase sends a link so we know the address belongs to you.'}
          </Text>
          {verifyError ? <Text style={[styles.helper, { color: theme.danger }]}>{verifyError}</Text> : null}
          {codeSent && verifyKind === 'phone' ? (
            <TextInput
              value={code}
              onChangeText={(value) => setCode(value.replace(/\D/g, '').slice(0, 6))}
              placeholder="Code"
              placeholderTextColor={theme.textMuted}
              keyboardType="number-pad"
              maxLength={6}
              accessibilityLabel="6-digit code"
              style={[styles.input, styles.codeInput, { color: theme.text, backgroundColor: theme.background, borderColor: theme.border }]}
            />
          ) : null}
          <View style={styles.sheetGap} />
          {codeSent ? (
            <>
              <PrimaryButton
                label={sendingCode ? 'Checking…' : verifyKind === 'email' ? 'I have verified' : 'Confirm code'}
                onPress={() => void confirmVerify()}
                disabled={sendingCode || (verifyKind === 'phone' && code.length !== 6)}
              />
              <View style={styles.sheetGap} />
            </>
          ) : null}
          <PrimaryButton
            label={sendingCode ? 'Sending…' : verifyKind === 'email' ? (codeSent ? 'Send link again' : 'Send verification link') : (codeSent ? 'Send again' : 'Send code')}
            variant={codeSent ? 'secondary' : 'primary'}
            onPress={() => void sendVerifyCode()}
            disabled={sendingCode}
          />
          <View style={styles.sheetGap} />
          <PrimaryButton label="Cancel" variant="secondary" onPress={() => setVerifyKind(null)} />
        </Sheet>

        <Notice message={notice} />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  saveButton: { minWidth: 64, height: 48, alignItems: 'flex-end', justifyContent: 'center' },
  saveLabel: { fontSize: 15, fontWeight: '700' },
  photoWrap: { alignItems: 'center', paddingTop: 20 },
  changePhoto: { minHeight: 44, justifyContent: 'center' },
  changePhotoText: { fontSize: 14, fontWeight: '600' },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    paddingHorizontal: 12,
    minHeight: 48,
  },
  inputInline: { flex: 1, fontSize: 15, paddingVertical: 10 },
  multiline: { minHeight: 96, textAlignVertical: 'top' },
  helper: { fontSize: 12, marginTop: 6 },
  counter: { fontSize: 12, textAlign: 'right', marginTop: 4 },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    padding: 10,
    marginBottom: 8,
  },
  linkBody: { flex: 1 },
  linkTitle: { fontSize: 14, fontWeight: '600' },
  linkUrl: { fontSize: 12, marginTop: 2 },
  linkIcon: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  addLink: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 48 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
    gap: 12,
  },
  switchLabel: { fontSize: 15 },
  addLinkText: { fontSize: 14, fontWeight: '600' },
  sheetGap: { height: 8 },
  verifyRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  verifyInput: { flex: 1 },
  verifyButton: { minWidth: 64, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  verifyAction: { fontSize: 15, fontWeight: '700' },
  verifiedBadge: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  verifiedText: { fontSize: 13, fontWeight: '600' },
  rowValue: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  rowValueText: { fontSize: 15 },
  dobPreview: { fontSize: 17, fontWeight: '700', textAlign: 'center', paddingVertical: 8 },
  dobPickerRow: { flexDirection: 'row', gap: 8, paddingTop: 8 },
  dobPickerCol: { flex: 1, alignItems: 'center', gap: 6 },
  dobPickerLabel: { fontSize: 12, fontWeight: '600' },
  dobStepper: { alignItems: 'center', borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, paddingVertical: 4 },
  dobStepButton: { width: 48, height: 40, alignItems: 'center', justifyContent: 'center' },
  dobStepValue: { fontSize: 16, fontWeight: '700', minHeight: 24 },
  codeInput: { marginTop: 10, letterSpacing: 6, textAlign: 'center' },
});
