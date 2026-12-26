/**
 * Request verification — /settings/verified/request
 *
 * Deep link: esogram://settings/verified/request
 *
 * The free route for public figures. Four parts, in the order a reviewer reads
 * them:
 *
 *   1. a checklist of what the profile still needs, each miss with a Fix link;
 *   2. who you are: full name, known as, category, audience;
 *   3. proof: up to three news links;
 *   4. identity: government ID front and back, plus a selfie holding the ID.
 *
 * Submit sends POST /verified/request, switches the status to pending and opens
 * /settings/verified/status. The ID photos stay on this device: their URIs go to
 * expo-secure-store (`lib/verifiedVault.ts`), never to AsyncStorage.
 */
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/lib/theme';
import {
  ID_DOCUMENTS,
  MAX_NEWS_LINKS,
  VERIFICATION_CATEGORIES,
  isNewsLink,
  verificationChecklist,
  type IdDocumentKind,
  type IdDocuments,
  type VerificationCategory,
} from '@/data/mockVerified';
import { loadIdDocuments, saveIdDocuments } from '@/lib/verifiedVault';
import { useVerifiedStore } from '@/store/verifiedStore';
import { useStaffStore } from '@/store/staffStore';
import { useProfileStore, followersOf } from '@/store/profileStore';
import {
  CheckLine,
  SectionLabel,
  VerifiedButton,
  VerifiedCard,
  VerifiedField,
  VerifiedNote,
  VerifiedScreen,
} from '@/components/verified/ui';
import { Notice, Sheet, useNotice } from '@/components/profile/ui';
import { go } from '@/utils/navigation';

type Errors = Record<string, string>;

export default function RequestVerificationScreen() {
  const theme = useTheme();
  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const posts = useProfileStore((state) => state.posts);
  const following = useProfileStore((state) => state.following);
  const requestVerification = useVerifiedStore((state) => state.requestVerification);
  const status = useVerifiedStore((state) => state.status);
  const isStaffVerified = useVerifiedStore((state) => state.isStaff);
  const refreshStatus = useVerifiedStore((state) => state.refreshStatus);
  const staffAccess = useStaffStore((state) => state.hasAccess);
  const checkStaff = useStaffStore((state) => state.check);
  const { notice, show } = useNotice();
  const staffAccount = isStaffVerified || staffAccess === true;

  const account = users[me];
  const followers = followersOf({ users, following }, me).length;
  const myPosts = posts.filter((post) => post.username === me).length;

  const [fullName, setFullName] = useState(account?.displayName ?? '');
  const [knownAs, setKnownAs] = useState(me);
  const [category, setCategory] = useState<VerificationCategory | null>(null);
  const [audience, setAudience] = useState(String(followers));
  const [links, setLinks] = useState<{ title: string; url: string }[]>([
    { title: '', url: '' },
    { title: '', url: '' },
    { title: '', url: '' },
  ]);
  const [documents, setDocuments] = useState<IdDocuments>({});
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);

  // A retake of one photo should survive a reload of the form.
  useEffect(() => {
    void loadIdDocuments().then(setDocuments);
  }, []);

  // Ask the Worker for the latest role and verification state.
  useEffect(() => {
    void checkStaff();
    void refreshStatus().catch(() => {});
  }, [checkStaff, refreshStatus]);

  const checklist = useMemo(
    () =>
      verificationChecklist({
        username: me,
        avatar: account?.avatar ?? null,
        bio: account?.bio ?? '',
        postCount: myPosts,
        isPrivate: account?.isPrivate ?? false,
      }),
    [account?.avatar, account?.bio, account?.isPrivate, me, myPosts]
  );
  const missing = checklist.filter((item) => !item.ok).length;

  const fillLink = (index: number, field: 'title' | 'url', value: string) =>
    setLinks((current) =>
      current.map((link, at) => (at === index ? { ...link, [field]: value } : link))
    );

  const pickDocument = useCallback(
    async (kind: IdDocumentKind) => {
      // The selfie must be taken now, with the camera, not picked from the album.
      if (kind === 'selfie') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          show('Camera access is needed for the selfie with your ID.');
          return;
        }
        const result = await ImagePicker.launchCameraAsync({
          cameraType: ImagePicker.CameraType.front,
          allowsEditing: true,
          quality: 0.75,
        });
        if (result.canceled || !result.assets[0]) return;
        const next = { ...documents, [kind]: result.assets[0].uri };
        setDocuments(next);
        await saveIdDocuments(next);
        setErrors((current) => ({ ...current, documents: '' }));
        return;
      }

      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        show('Photo access is needed to upload your ID.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        quality: 0.75,
      });
      if (result.canceled || !result.assets[0]) return;
      const next = { ...documents, [kind]: result.assets[0].uri };
      setDocuments(next);
      await saveIdDocuments(next);
      setErrors((current) => ({ ...current, documents: '' }));
    },
    [documents, show]
  );

  // Staff accounts are verified automatically; they never fill this form.
  if (staffAccount) {
    return (
      <VerifiedScreen title="Request verification" subtitle={`@${me}`}>
        <VerifiedCard style={styles.alreadyCard}>
          <Ionicons name="checkmark-circle" size={34} color={theme.accent} />
          <Text style={[styles.alreadyTitle, { color: theme.text }]}>Staff account verified</Text>
          <Text style={[styles.alreadyText, { color: theme.textMuted }]}>
            Staff accounts are verified automatically. No request, profile requirements or payment are needed.
          </Text>
        </VerifiedCard>
        <View style={styles.submit}>
          <VerifiedButton
            label="View staff membership"
            onPress={() => go('/settings/subscription')}
          />
        </View>
      </VerifiedScreen>
    );
  }

  // One live request at a time. A rejected request can apply again.
  if (status === 'pending' || status === 'approved') {
    return (
      <VerifiedScreen title="Request verification" subtitle={`@${me}`}>
        <VerifiedCard style={styles.alreadyCard}>
          <Ionicons
            name={status === 'pending' ? 'time' : 'checkmark-circle'}
            size={34}
            color={status === 'pending' ? theme.textMuted : theme.accent}
          />
          <Text style={[styles.alreadyTitle, { color: theme.text }]}>
            {status === 'pending' ? 'Under Review' : 'You are verified'}
          </Text>
          <Text style={[styles.alreadyText, { color: theme.textMuted }]}>
            {status === 'pending'
              ? 'You already have a request in review. You cannot send a second one.'
              : 'This account already has a blue tick. There is no need to apply again.'}
          </Text>
        </VerifiedCard>
        <View style={styles.submit}>
          <VerifiedButton
            label="View verification status"
            onPress={() => go('/settings/verified/status')}
          />
        </View>
      </VerifiedScreen>
    );
  }

  const validate = (): Errors => {
    const next: Errors = {};
    if (fullName.trim().length < 2) next.fullName = 'Enter the name on your ID.';
    if (knownAs.trim().length < 2) next.knownAs = 'Enter the name people know you by.';
    if (!category) next.category = 'Choose the closest category.';
    const count = Number(audience.replace(/\D/g, ''));
    if (!count || count <= 0) next.audience = 'Enter your follower count.';
    const filled = links.filter((link) => link.url.trim() || link.title.trim());
    if (filled.length === 0) next.links = 'Add at least one news link about this account.';
    else if (filled.some((link) => !isNewsLink(link.url))) {
      next.links = 'Every link must start with https:// and include a domain.';
    } else if (filled.some((link) => link.title.trim().length < 2)) {
      next.links = 'Add the article title for every link.';
    }
    if (!documents.front || !documents.back || !documents.selfie) {
      next.documents = 'Upload all three photos: ID front, ID back and a selfie.';
    }
    return next;
  };

  const submit = async () => {
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length > 0) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      show('Check the red fields first.');
      return;
    }
    if (!category) return;
    setBusy(true);
    await requestVerification({
      fullName: fullName.trim(),
      knownAs: knownAs.trim(),
      category,
      audience: String(Number(audience.replace(/\D/g, ''))),
      links: links
        .filter((link) => link.url.trim())
        .map((link) => ({ title: link.title.trim(), url: link.url.trim() })),
      submittedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    setBusy(false);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    show('Request sent. We will review it.');
    setTimeout(() => go('/settings/verified/status'), 800);
  };

  return (
    <VerifiedScreen title="Request verification" subtitle={`@${me}`}>
      {/* Requirements first: a red line is cheaper to fix now. */}
      <SectionLabel>
        {missing === 0 ? 'Your profile is ready' : `${missing} requirement${missing === 1 ? '' : 's'} left`}
      </SectionLabel>
      <VerifiedCard style={styles.checkCard}>
        {checklist.map((item) => (
          <CheckLine
            key={item.id}
            title={item.title}
            body={item.body}
            ok={item.ok}
            fixLabel={item.fixLabel}
            onFix={item.fixPath ? () => go(item.fixPath as string) : undefined}
          />
        ))}
      </VerifiedCard>

      <SectionLabel>About you</SectionLabel>
      <VerifiedCard>
        <VerifiedField
          label="Full name"
          value={fullName}
          onChangeText={(value) => {
            setFullName(value);
            setErrors((current) => ({ ...current, fullName: '' }));
          }}
          placeholder="As shown on your ID"
          autoCapitalize="words"
          error={errors.fullName}
        />
        <VerifiedField
          label="Known as"
          value={knownAs}
          onChangeText={(value) => {
            setKnownAs(value);
            setErrors((current) => ({ ...current, knownAs: '' }));
          }}
          placeholder="The name on your profile"
          autoCapitalize="words"
          error={errors.knownAs}
        />

        <Text style={[styles.fieldLabel, { color: theme.textMuted }]}>Category</Text>
        <Pressable
          onPress={() => setCategoryOpen(true)}
          accessibilityRole="button"
          accessibilityLabel="Choose a category"
          style={[
            styles.pickerRow,
            { borderColor: errors.category ? theme.danger : theme.border, backgroundColor: theme.input },
          ]}>
          <Text
            style={[
              styles.pickerValue,
              { color: category ? theme.text : theme.textMuted },
            ]}>
            {category
              ? VERIFICATION_CATEGORIES.find((item) => item.value === category)?.label
              : 'Choose a category'}
          </Text>
          <Ionicons name="chevron-down" size={18} color={theme.textMuted} />
        </Pressable>
        {errors.category ? (
          <Text style={[styles.error, { color: theme.danger }]}>{errors.category}</Text>
        ) : null}

        <View style={styles.audienceGap} />
        <VerifiedField
          label="Audience (followers)"
          value={audience}
          onChangeText={(value) => {
            setAudience(value.replace(/[^\d]/g, ''));
            setErrors((current) => ({ ...current, audience: '' }));
          }}
          placeholder="0"
          keyboardType="number-pad"
          maxLength={9}
          hint={`Your profile shows ${followers} followers.`}
          error={errors.audience}
        />
      </VerifiedCard>

      <SectionLabel>Proof in the news</SectionLabel>
      <VerifiedCard>
        <Text style={[styles.help, { color: theme.textMuted }]}>
          Add up to {MAX_NEWS_LINKS} links to articles that name this account. Not your own
          website or shop.
        </Text>
        {links.map((link, index) => (
          <View key={`link-${index}`} style={styles.linkBlock}>
            <VerifiedField
              label={`News link ${index + 1} · title`}
              value={link.title}
              onChangeText={(value) => {
                fillLink(index, 'title', value);
                setErrors((current) => ({ ...current, links: '' }));
              }}
              placeholder="Article title"
              autoCapitalize="sentences"
            />
            <VerifiedField
              label="Article URL"
              value={link.url}
              onChangeText={(value) => {
                fillLink(index, 'url', value);
                setErrors((current) => ({ ...current, links: '' }));
              }}
              placeholder="https://"
              keyboardType="url"
              autoCapitalize="none"
            />
          </View>
        ))}
        {errors.links ? (
          <Text style={[styles.error, { color: theme.danger }]}>{errors.links}</Text>
        ) : null}
      </VerifiedCard>

      <SectionLabel>Your identity</SectionLabel>
      <VerifiedCard>
        <Text style={[styles.help, { color: theme.textMuted }]}>
          Reviewers compare the photo with your profile. Nothing is posted.
        </Text>
        {ID_DOCUMENTS.map((doc) => {
          const uri = documents[doc.kind];
          return (
            <Pressable
              key={doc.kind}
              onPress={() => void pickDocument(doc.kind)}
              accessibilityRole="button"
              accessibilityLabel={uri ? `Replace ${doc.title}` : `Upload ${doc.title}`}
              style={[styles.uploadRow, { borderColor: theme.border }]}>
              {uri ? (
                <Image source={{ uri }} style={styles.thumb} />
              ) : (
                <View style={[styles.thumb, styles.thumbEmpty, { backgroundColor: theme.input }]}>
                  <Ionicons name="id-card-outline" size={22} color={theme.textMuted} />
                </View>
              )}
              <View style={styles.uploadBody}>
                <Text style={[styles.uploadTitle, { color: theme.text }]}>{doc.title}</Text>
                <Text style={[styles.uploadText, { color: theme.textMuted }]}>{doc.body}</Text>
              </View>
              <Text style={[styles.uploadAction, { color: uri ? theme.textMuted : theme.accent }]}>
                {uri ? 'Replace' : doc.kind === 'selfie' ? 'Camera' : 'Upload'}
              </Text>
            </Pressable>
          );
        })}
        {errors.documents ? (
          <Text style={[styles.error, { color: theme.danger }]}>{errors.documents}</Text>
        ) : null}
      </VerifiedCard>

      <VerifiedNote
        text="ID photos are kept in this phone's keychain (expo-secure-store), not in the app's normal storage."
        icon="lock-closed-outline"
      />

      <View style={styles.submit}>
        <VerifiedButton
          label={busy ? 'Sending…' : 'Submit request'}
          onPress={() => void submit()}
          disabled={busy}
        />
        <Text style={[styles.help, styles.center, { color: theme.textMuted }]}>
          Free. We review within 30 days.
        </Text>
      </View>

      <Sheet visible={categoryOpen} onClose={() => setCategoryOpen(false)} title="Category">
        {VERIFICATION_CATEGORIES.map((option) => (
          <Pressable
            key={option.value}
            onPress={() => {
              setCategory(option.value);
              setCategoryOpen(false);
              setErrors((current) => ({ ...current, category: '' }));
            }}
            accessibilityRole="button"
            accessibilityLabel={option.label}
            style={[styles.sheetRow, { borderBottomColor: theme.border }]}>
            <Text style={[styles.sheetLabel, { color: theme.text }]}>{option.label}</Text>
            {category === option.value ? (
              <Ionicons name="checkmark" size={20} color={theme.accent} />
            ) : null}
          </Pressable>
        ))}
      </Sheet>

      <Notice message={notice} />
    </VerifiedScreen>
  );
}

const styles = StyleSheet.create({
  checkCard: { marginHorizontal: 16, paddingVertical: 6 },
  alreadyCard: { margin: 16, alignItems: 'center', gap: 8, paddingVertical: 22 },
  alreadyTitle: { fontSize: 18, fontWeight: '800' },
  alreadyText: { fontSize: 13, lineHeight: 19, textAlign: 'center' },
  fieldLabel: { fontSize: 12, fontWeight: '600', marginBottom: 6 },
  pickerRow: {
    minHeight: 48,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  pickerValue: { fontSize: 15 },
  error: { fontSize: 11, lineHeight: 16, marginTop: 5 },
  audienceGap: { height: 14 },
  linkBlock: { marginBottom: 4 },
  help: { fontSize: 12, lineHeight: 17, marginBottom: 12 },
  center: { textAlign: 'center', marginBottom: 0 },
  uploadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  thumb: { width: 54, height: 54, borderRadius: 8, backgroundColor: '#EFEFEF' },
  thumbEmpty: { alignItems: 'center', justifyContent: 'center' },
  uploadBody: { flex: 1, minWidth: 0 },
  uploadTitle: { fontSize: 13, fontWeight: '600' },
  uploadText: { fontSize: 11, lineHeight: 15, marginTop: 2 },
  uploadAction: { fontSize: 12, fontWeight: '700' },
  submit: { paddingHorizontal: 16, paddingTop: 20, gap: 10 },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  sheetLabel: { fontSize: 16 },
});
