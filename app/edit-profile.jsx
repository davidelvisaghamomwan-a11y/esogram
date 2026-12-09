import { useEffect, useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useLanguage } from '@/lib/i18n';
import { ApiError, fetchProfile, updateMyProfile } from '@/lib/api';
import { toImageSource } from '@/lib/feed';
import { pickMedia, uploadAvatar } from '@/lib/uploads';

/** Edit profile: name, bio, website and profile photo. Saves with PATCH /api/me. */
export default function EditProfileScreen() {
  const router = useRouter();
  const { t } = useLanguage();

  const [loading, setLoading] = useState(true);
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [website, setWebsite] = useState('');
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
      });
      router.back();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.editProfile.failed);
      setBusy(false);
    }
  };

  const avatarSource = toImageSource(avatar);

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10} accessibilityRole="button">
          <Text style={styles.cancel}>{t.editProfile.cancel}</Text>
        </Pressable>
        <Text style={styles.headerTitle}>{t.editProfile.title}</Text>
        <Pressable
          onPress={handleSave}
          disabled={busy || loading}
          hitSlop={8}
          accessibilityRole="button">
          <Text style={[styles.save, (busy || loading) && styles.saveDisabled]}>
            {busy ? t.editProfile.saving : t.editProfile.save}
          </Text>
        </Pressable>
      </View>

      {loading ? (
        <ActivityIndicator style={styles.loading} color="#1877F2" />
      ) : (
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <View style={styles.photoRow}>
            {avatarSource ? (
              <Image source={avatarSource} style={styles.avatar} />
            ) : (
              <View style={[styles.avatar, styles.avatarEmpty]}>
                <Text style={styles.avatarInitial}>
                  {(displayName || '?').slice(0, 1).toUpperCase()}
                </Text>
              </View>
            )}
            <Pressable onPress={handleChangePhoto} hitSlop={8} accessibilityRole="button">
              <Text style={styles.changePhoto}>
                {photoBusy ? t.editProfile.photoUploading : t.editProfile.changePhoto}
              </Text>
            </Pressable>
          </View>

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <Text style={styles.label}>{t.editProfile.name}</Text>
          <TextInput
            value={displayName}
            onChangeText={setDisplayName}
            placeholder={t.editProfile.namePlaceholder}
            placeholderTextColor="#8e8e8e"
            style={styles.input}
            maxLength={60}
          />

          <Text style={styles.label}>{t.editProfile.bio}</Text>
          <TextInput
            value={bio}
            onChangeText={setBio}
            placeholder={t.editProfile.bioPlaceholder}
            placeholderTextColor="#8e8e8e"
            style={[styles.input, styles.multiline]}
            multiline
            maxLength={200}
          />

          <Text style={styles.label}>{t.editProfile.website}</Text>
          <TextInput
            value={website}
            onChangeText={setWebsite}
            placeholder={t.editProfile.websitePlaceholder}
            placeholderTextColor="#8e8e8e"
            style={styles.input}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={120}
          />
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#ffffff',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#dbdbdb',
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#000000',
  },
  cancel: {
    fontSize: 14,
    color: '#262626',
  },
  save: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1877F2',
  },
  saveDisabled: {
    color: '#a8c9f5',
  },
  loading: {
    marginTop: 40,
  },
  body: {
    padding: 20,
  },
  photoRow: {
    alignItems: 'center',
    marginBottom: 20,
  },
  avatar: {
    width: 92,
    height: 92,
    borderRadius: 46,
    backgroundColor: '#f2f2f2',
  },
  avatarEmpty: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: {
    fontSize: 34,
    fontWeight: '700',
    color: '#8e8e8e',
  },
  changePhoto: {
    marginTop: 10,
    color: '#1877F2',
    fontWeight: '600',
    fontSize: 14,
  },
  error: {
    color: '#ED4956',
    fontSize: 13,
    marginBottom: 12,
    textAlign: 'center',
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    color: '#8e8e8e',
    marginBottom: 6,
    marginTop: 14,
  },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#b3b3b3',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#000000',
  },
  multiline: {
    minHeight: 90,
    textAlignVertical: 'top',
  },
});
