import { useState } from 'react';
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
import { createPost } from '@/lib/api';
import { prependLocalPost } from '@/lib/feed';
import {
  capturePhoto,
  createPosterFrame,
  isUploadApiConfigured,
  pickMedia,
  uploadMedia,
  validateMedia,
} from '@/lib/uploads';

// "3.4 MB · 27 s" under the preview, so the size and length rules are visible.
const describeMedia = (media) => {
  const size = media.fileSize
    ? `${(media.fileSize / (1024 * 1024)).toFixed(1)} MB`
    : media.mimeType;
  const seconds = Math.round((media.durationMs ?? 0) / 1000);
  if (media.kind !== 'video' || seconds < 1) return size;
  return `${size} · ${seconds} s`;
};

export default function UploadScreen() {
  const router = useRouter();
  const { t } = useLanguage();

  const [media, setMedia] = useState(null);
  // Still frame taken from a picked video, reused as the poster when posting.
  const [poster, setPoster] = useState(null);
  const [issue, setIssue] = useState(null);
  const [caption, setCaption] = useState('');
  const [tags, setTags] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const issueText = (code) => {
    if (code === 'tooLarge') return t.upload.tooLarge;
    if (code === 'tooLong') return t.upload.tooLong;
    return t.upload.unsupportedType;
  };

  const handlePick = async (source) => {
    setFailed(false);
    const picked = source === 'camera' ? await capturePhoto() : await pickMedia(source);
    if (!picked) return;
    const problem = validateMedia(picked);
    setIssue(problem);
    setMedia(problem ? null : picked);
    setPoster(problem || picked.kind !== 'video' ? null : await createPosterFrame(picked));
  };

  const handleShare = async () => {
    if (!media || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const uploaded = await uploadMedia(media);
      let posterUpload = null;
      if (media.kind === 'video') {
        // The poster is a still frame, so the feed has something to show while
        // the video loads.
        const frame = poster ?? (await createPosterFrame(media));
        if (!frame) throw new Error('No poster frame');
        posterUpload = await uploadMedia(frame);
      }
      const { post } = await createPost({
        imageKey: uploaded.key,
        mediaUrl: uploaded.url,
        mediaType: media.kind,
        posterKey: posterUpload?.key ?? null,
        posterUrl: posterUpload?.url ?? null,
        caption: caption.trim(),
        tags: tags
          .split(/[\s,]+/)
          .map((tag) => tag.trim())
          .filter(Boolean),
      });
      if (post) prependLocalPost(post);
      router.replace('/home');
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const canShare = Boolean(media) && !busy;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#ffffff' }} edges={['top', 'bottom']}>
<View style={styles.screen}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Image
            source={require('@/assets/images/arrow-left.png')}
            style={styles.headerIcon}
          />
        </Pressable>
        <Text style={styles.headerTitle}>{t.upload.title}</Text>
        <Pressable onPress={handleShare} disabled={!canShare} hitSlop={8}>
          <Text style={[styles.share, !canShare && styles.shareDisabled]}>
            {busy ? t.upload.uploading : t.upload.share}
          </Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        {media ? (
          <View>
            {media.kind === 'image' ? (
              <Image source={{ uri: media.uri }} style={styles.preview} resizeMode="cover" />
            ) : (
              <View style={[styles.preview, styles.videoPreview]}>
                {poster ? (
                  <Image source={{ uri: poster.uri }} style={styles.poster} resizeMode="cover" />
                ) : null}
                <View style={styles.videoBadge}>
                  <Text style={styles.videoGlyph}>▶</Text>
                </View>
              </View>
            )}
            <View style={styles.previewActions}>
              <Pressable onPress={() => { setMedia(null); setPoster(null); }} hitSlop={8}>
                <Text style={styles.link}>{t.upload.remove}</Text>
              </Pressable>
              <Text style={styles.previewMeta}>{describeMedia(media)}</Text>
            </View>
          </View>
        ) : (
          <View style={styles.empty}>
            <Text style={styles.emptyGlyph}>＋</Text>
            <Text style={styles.emptyHint}>{t.upload.emptyHint}</Text>
            <View style={styles.pickers}>
              <Pressable
                style={styles.pickButton}
                onPress={() => handlePick('image')}
                accessibilityRole="button">
                <Text style={styles.pickLabel}>{t.upload.choosePhoto}</Text>
              </Pressable>
              <Pressable
                style={styles.pickButton}
                onPress={() => handlePick('video')}
                accessibilityRole="button">
                <Text style={styles.pickLabel}>{t.upload.chooseVideo}</Text>
              </Pressable>
              <Pressable
                style={styles.pickButton}
                onPress={() => handlePick('camera')}
                accessibilityRole="button">
                <Text style={styles.pickLabel}>{t.upload.takePhoto}</Text>
              </Pressable>
            </View>
            <Text style={styles.limit}>{t.upload.videoLimit}</Text>
          </View>
        )}

        {media?.kind === 'video' ? (
          <Text style={styles.limit}>{t.upload.videoLimit}</Text>
        ) : null}
        {issue ? <Text style={styles.error}>{issueText(issue)}</Text> : null}
        {failed ? <Text style={styles.error}>{t.upload.failed}</Text> : null}

        <TextInput
          value={caption}
          onChangeText={setCaption}
          placeholder={t.upload.captionPlaceholder}
          placeholderTextColor="#8e8e8e"
          style={styles.caption}
          multiline
        />
        <TextInput
          value={tags}
          onChangeText={setTags}
          placeholder={t.upload.tagsPlaceholder}
          placeholderTextColor="#8e8e8e"
          style={styles.tags}
          autoCapitalize="none"
        />

        {!isUploadApiConfigured ? (
          <Text style={styles.note}>{t.upload.previewNote}</Text>
        ) : null}

        {busy ? <ActivityIndicator style={styles.spinner} color="#1877F2" /> : null}
      </ScrollView>
    </View>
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
    paddingTop: 8,
    paddingBottom: 10,
    paddingHorizontal: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#dbdbdb',
  },
  headerIcon: {
    width: 22,
    height: 22,
    resizeMode: 'contain',
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  share: {
    color: '#1877F2',
    fontWeight: '700',
    fontSize: 13,
  },
  shareDisabled: {
    color: '#a8c9f5',
  },
  body: {
    padding: 14,
    paddingBottom: 32,
  },
  preview: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: 8,
    backgroundColor: '#f2f2f2',
  },
  previewActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  link: {
    color: '#1877F2',
    fontWeight: '700',
    fontSize: 13,
  },
  previewMeta: {
    color: '#8e8e8e',
    fontSize: 12,
  },
  videoPreview: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1c1c1c',
  },
  poster: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 8,
  },
  videoBadge: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoGlyph: {
    color: '#ffffff',
    fontSize: 24,
  },
  limit: {
    marginTop: 10,
    fontSize: 12,
    color: '#8e8e8e',
    textAlign: 'center',
  },
  videoLabel: {
    marginTop: 8,
    color: '#d9d9d9',
    fontSize: 12,
    paddingHorizontal: 20,
  },
  empty: {
    alignItems: 'center',
    justifyContent: 'center',
    aspectRatio: 1,
    borderRadius: 8,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#c7c7c7',
    backgroundColor: '#fafafa',
  },
  emptyGlyph: {
    fontSize: 42,
    color: '#b3b3b3',
  },
  emptyHint: {
    marginTop: 6,
    color: '#8e8e8e',
    fontSize: 13,
  },
  pickers: {
    marginTop: 14,
    gap: 8,
    width: '80%',
  },
  pickButton: {
    borderRadius: 6,
    backgroundColor: '#efefef',
    paddingVertical: 9,
    alignItems: 'center',
  },
  pickLabel: {
    color: '#262626',
    fontWeight: '700',
    fontSize: 13,
  },
  caption: {
    marginTop: 14,
    minHeight: 44,
    fontSize: 14,
    color: '#000000',
    textAlignVertical: 'top',
  },
  tags: {
    marginTop: 4,
    fontSize: 13,
    color: '#3648AC',
  },
  note: {
    marginTop: 14,
    fontSize: 12,
    color: '#8e8e8e',
  },
  error: {
    marginTop: 10,
    fontSize: 12,
    color: '#ED4956',
  },
  spinner: {
    marginTop: 18,
  },
});
