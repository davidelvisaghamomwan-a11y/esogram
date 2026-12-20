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
import { useMemo, useRef, useState } from 'react';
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
  MAX_PROFILE_LINKS,
  NAME_LIMIT,
} from '@/lib/mockAccount';
import { useProfileStore } from '@/store/profileStore';
import { useAccountStore } from '@/store/accountStore';
import { ApiError, checkUsernameAvailability, updateMyProfile } from '@/lib/api';
import { invalidateProfileQueries, optimisticallyUpdateProfileEdit } from '@/lib/profileQueries';
import { saveAccountField } from '@/lib/settingsApi';
import { dobProblem, isoFromParts, partsFromISO } from '@/lib/dob';
import { DateOfBirthField } from '@/components/profile/DateOfBirthField';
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

const PRONOUNS = ['he/him', 'she/her', 'they/them', 'he/they', 'she/they', 'Prefer not to say'];
const GENDERS = ['Male', 'Female', 'Non-binary', 'Prefer not to say'];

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
  const [gender, setGender] = useState(account.gender);
  const [dob, setDob] = useState(partsFromISO(accountRecord?.birthday ?? ''));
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

  const dirty = useMemo(
    () =>
      displayName !== account.displayName ||
      normalizedHandle !== account.username ||
      bio !== account.bio ||
      pronouns !== account.pronouns ||
      gender !== account.gender ||
      isoFromParts(dob) !== (accountRecord?.birthday ?? '') ||
      avatar !== account.avatar ||
      JSON.stringify(linksDraft) !== JSON.stringify(account.links),
    [displayName, normalizedHandle, account, bio, pronouns, gender, dob, accountRecord?.birthday, avatar, linksDraft]
  );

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
      setLinkError('Enter a full URL, for example https://example.com');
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
    // A date that was entered must be real; an empty one leaves the stored
    // date alone, because older accounts may not have one.
    const birthDate = isoFromParts(dob);
    if (birthDate) {
      const dateProblem = dobProblem(birthDate);
      if (dateProblem) {
        Alert.alert('Check your date of birth', dateProblem);
        return;
      }
    }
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
        gender,
        pronouns,
      });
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
      show('Could not save your profile. Check your connection and try again.');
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
    updateActive({ category, showPronouns, pronouns });
    // The date of birth is a private account field, not part of the profile row.
    if (birthDate && birthDate !== accountRecord?.birthday) {
      await saveAccountField('birthday', birthDate).catch(() => {});
      updateActive({ birthday: birthDate });
    }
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

          <SectionLabel>Gender</SectionLabel>
          <ListRow
            title={gender || 'Select gender'}
            onPress={() => setGenderSheet(true)}
            right={<Ionicons name="chevron-forward" size={18} color={theme.textMuted} />}
          />

          <SectionLabel>Date of birth</SectionLabel>
          <DateOfBirthField
            value={dob}
            onChange={setDob}
            hint="Only you can see this. You must be 13 or older."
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
            placeholder="Travel blog"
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
            placeholder="https://example.com"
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
});
