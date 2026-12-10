import { useEffect, useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useLanguage } from '@/lib/i18n';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { ApiError, fetchProfile, updateMyProfile } from '@/lib/api';
import { toImageSource } from '@/lib/feed';
import { pickMedia, uploadAvatar } from '@/lib/uploads';

/** Edit profile: name, bio, website and profile photo. Saves with PATCH /api/me. */
export default function EditProfileScreen() {
  const router = useRouter();
  const { t } = useLanguage();
  const theme = useTheme();
  const { gutter, width, contentMax } = useLayout();
  const avatarSize = Math.round(Math.min(112, Math.max(84, width * 0.24)));

  const [loading, setLoading] = useState(true);
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [website, setWebsite] = useState('');
  const [location, setLocation] = useState('');
  const [avatar, setAvatar] = useState(null);
  const [busy, setBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    fetchProfile()
      .then((profile) => {
        if (!alive) return;
        setDisplayName(profile.displayName ?? '');
        setBio(profile.bio ?? '');
        setWebsite(profile.website ?? '');
        setLocation(profile.location ?? '');
        setAvatar(profile.avatar ?? null);
        setLoading(false);
      })
      .catch(() => {
        if (alive) {
          setError(t.editProfile.failed);
          setLoading(false);
        }
      });
    return () => {
      alive = false;
    };
  }, [t.editProfile.failed]);

  const handleChangePhoto = async () => {
    if (photoBusy) return;
    setPhotoBusy(true);
    setError('');
    try {
      const picked = await pickMedia('image');
      if (!picked) return;
      const uploaded = await uploadAvatar(picked);
      setAvatar(uploaded.url);
    } catch {
      setError(t.editProfile.photoFailed);
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleSave = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await updateMyProfile({
        displayName: displayName.trim(),
        bio: bio.trim(),
        website: website.trim(),
        location: location.trim(),
      });
      router.back();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.editProfile.failed);
      setBusy(false);
    }
  };

  const avatarSource = toImageSource(avatar);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={styles.screen}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={[styles.header, { borderBottomColor: theme.border, paddingHorizontal: gutter }]}>
          <Pressable
            onPress={() => router.back()}
            style={styles.headerButton}
            accessibilityRole="button">
            <Text style={[styles.cancel, { color: theme.text }]} numberOfLines={1}>
              {t.editProfile.cancel}
            </Text>
          </Pressable>
          <Text style={[styles.headerTitle, { color: theme.text }]} numberOfLines={1}>
            {t.editProfile.title}
          </Text>
          <Pressable
            onPress={handleSave}
            disabled={busy || loading}
            style={styles.headerButton}
            accessibilityRole="button">
            <Text
              style={[
                styles.save,
                { color: busy || loading ? theme.textMuted : theme.accent },
              ]}
              numberOfLines={1}>
              {busy ? t.editProfile.saving : t.editProfile.save}
            </Text>
          </Pressable>
        </View>

        {loading ? (
          <ActivityIndicator style={styles.loading} color={theme.accent} />
        ) : (
          <ScrollView
            contentContainerStyle={[
              styles.body,
              {
                paddingHorizontal: gutter,
                width: '100%',
                maxWidth: contentMax,
                alignSelf: 'center',
              },
            ]}
            keyboardShouldPersistTaps="handled">
            <View style={styles.photoRow}>
              {avatarSource ? (
                <Image
                  source={avatarSource}
                  style={{ width: avatarSize, height: avatarSize, borderRadius: avatarSize / 2 }}
                />
              ) : (
                <View
                  style={{
                    width: avatarSize,
                    height: avatarSize,
                    borderRadius: avatarSize / 2,
                    backgroundColor: theme.skeleton,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}>
                  <Text style={{ fontSize: avatarSize * 0.36, fontWeight: '700', color: theme.textMuted }}>
                    {(displayName || '?').slice(0, 1).toUpperCase()}
                  </Text>
                </View>
              )}
              <Pressable onPress={handleChangePhoto} style={styles.photoButton} accessibilityRole="button">
                <Text style={[styles.changePhoto, { color: theme.accent }]}>
                  {photoBusy ? t.editProfile.photoUploading : t.editProfile.changePhoto}
                </Text>
              </Pressable>
            </View>

            {error ? <Text style={[styles.error, { color: theme.danger }]}>{error}</Text> : null}

            <Text style={[styles.label, { color: theme.textMuted }]}>{t.editProfile.name}</Text>
            <TextInput
              value={displayName}
              onChangeText={setDisplayName}
              placeholder={t.editProfile.namePlaceholder}
              placeholderTextColor={theme.textMuted}
              style={[
                styles.input,
                { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border },
              ]}
              maxLength={60}
            />

            <Text style={[styles.label, { color: theme.textMuted }]}>{t.editProfile.bio}</Text>
            <TextInput
              value={bio}
              onChangeText={setBio}
              placeholder={t.editProfile.bioPlaceholder}
              placeholderTextColor={theme.textMuted}
              style={[
                styles.input,
                styles.multiline,
                { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border },
              ]}
              multiline
              maxLength={200}
            />

            <Text style={[styles.label, { color: theme.textMuted }]}>Location (optional)</Text>
            <TextInput
              value={location}
              onChangeText={setLocation}
              placeholder="City, region or country"
              placeholderTextColor={theme.textMuted}
              style={[
                styles.input,
                { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border },
              ]}
              maxLength={120}
            />
            <Text style={{ color: theme.textMuted, fontSize: 11, marginTop: -4, marginBottom: 12 }}>
              This is a location you choose to share. It is not your live GPS location.
            </Text>

            <Text style={[styles.label, { color: theme.textMuted }]}>{t.editProfile.website}</Text>
            <TextInput
              value={website}
              onChangeText={setWebsite}
              placeholder={t.editProfile.websitePlaceholder}
              placeholderTextColor={theme.textMuted}
              style={[
                styles.input,
                { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border },
              ]}
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={120}
            />
          </ScrollView>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerButton: {
    minWidth: 72,
    minHeight: 48,
    justifyContent: 'center',
  },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 16,
    fontWeight: '700',
  },
  cancel: {
    fontSize: 14,
  },
  save: {
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'right',
  },
  loading: {
    marginTop: 40,
  },
  body: {
    paddingTop: 20,
    paddingBottom: 40,
  },
  photoRow: {
    alignItems: 'center',
    marginBottom: 20,
  },
  photoButton: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  changePhoto: {
    marginTop: 6,
    fontWeight: '600',
    fontSize: 14,
  },
  error: {
    fontSize: 13,
    marginBottom: 12,
    textAlign: 'center',
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 6,
    marginTop: 14,
  },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    minHeight: 44,
  },
  multiline: {
    minHeight: 90,
    textAlignVertical: 'top',
  },
});
