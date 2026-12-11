import { useState } from 'react';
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
import { ApiError, createPost } from '@/lib/api';
import { useAdStore } from '@/store/adStore';
import MusicPicker from '@/components/MusicPicker';
import { prependLocalPost } from '@/lib/feed';
import { useProfileStore } from '@/store/profileStore';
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
  const theme = useTheme();
  const { gutter, contentMax } = useLayout();

  const [media, setMedia] = useState(null);
  // Still frame taken from a picked video, reused as the poster when posting.
  const [poster, setPoster] = useState(null);
  const [issue, setIssue] = useState(null);
  const [caption, setCaption] = useState('');
  const [tags, setTags] = useState('');
  const [selectedTrack, setSelectedTrack] = useState(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState('');
  const [moderationNotice, setModerationNotice] = useState(null);

  const issueText = (code) => {
    if (code === 'tooLarge') return t.upload.tooLarge;
    if (code === 'tooLong') return t.upload.tooLong;
    return t.upload.unsupportedType;
  };

  const handlePick = async (source) => {
    setFailed(false);
    setModerationNotice(null);
    const picked = source === 'camera' ? await capturePhoto() : await pickMedia(source);
    if (!picked) return;
    const problem = validateMedia(picked);
    setIssue(problem);
    setMedia(problem ? null : picked);
    setSelectedTrack(null);
    setPoster(problem || picked.kind !== 'video' ? null : await createPosterFrame(picked));
  };

  const handleShare = async () => {
    if (!media || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const frame = media.kind === 'video' ? poster ?? (await createPosterFrame(media)) : null;
      if (media.kind === 'video' && !frame) throw new Error('Could not create a preview for this video. Try another video.');
      const uploaded = await uploadMedia(media);
      const posterUpload = frame ? await uploadMedia(frame) : null;
      const { post, row, moderation } = await createPost({
        imageKey: uploaded.key,
        mediaUrl: uploaded.url,
        mediaType: media.kind,
        posterKey: posterUpload?.key ?? null,
        posterUrl: posterUpload?.url ?? null,
        caption: caption.trim(),
        audio: selectedTrack,
        tags: tags
          .split(/[\s,]+/)
          .map((tag) => tag.trim())
          .filter(Boolean),
      });
      if (moderation) {
        setModerationNotice(moderation);
        setMedia(null);
        setPoster(null);
        return;
      }
      if (post) prependLocalPost(post);
      const profile = useProfileStore.getState();
      profile.addPost(row?.poster_url || uploaded.url, caption, { id: row?.id });
      // Interstitial between actions: after Publish, never during the editor.
      useAdStore.getState().showInterstitial('publish');
      if (router.canDismiss()) router.dismissAll();
      router.navigate('/home');
      router.push(`/profile/${encodeURIComponent(profile.me)}?tab=posts`);
    } catch (error) {
      setFailed(error instanceof ApiError || (error instanceof Error && error.message.startsWith('Could not create a preview')) ? error.message : t.upload.failed);
    } finally {
      setBusy(false);
    }
  };

  const canShare = Boolean(media) && !busy;

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={styles.screen}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={[styles.header, { borderBottomColor: theme.border, paddingHorizontal: gutter }]}>
          <Pressable
            onPress={() => router.back()}
            style={styles.iconButton}
            accessibilityRole="button"
            accessibilityLabel="Back">
            <Image
              source={require('@/assets/images/arrow-left.png')}
              style={[styles.headerIcon, { tintColor: theme.text }]}
            />
          </Pressable>
          <Text style={[styles.headerTitle, { color: theme.text }]} numberOfLines={1}>
            {t.upload.title}
          </Text>
          <Pressable
            onPress={handleShare}
            disabled={!canShare}
            style={styles.shareButton}
            accessibilityRole="button">
            <Text style={[styles.share, { color: canShare ? theme.accent : theme.textMuted }]}>
              {busy ? t.upload.uploading : t.upload.share}
            </Text>
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={[
            styles.body,
            { paddingHorizontal: gutter, width: '100%', maxWidth: contentMax, alignSelf: 'center' },
          ]}
          keyboardShouldPersistTaps="handled">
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
                <Pressable
                  onPress={() => {
                    setMedia(null);
                    setPoster(null);
                    setSelectedTrack(null);
                  }}
                  style={styles.textButton}
                  accessibilityRole="button">
                  <Text style={[styles.link, { color: theme.accent }]}>{t.upload.remove}</Text>
                </Pressable>
                <Text style={[styles.previewMeta, { color: theme.textMuted }]}>
                  {describeMedia(media)}
                </Text>
              </View>
            </View>
          ) : (
            <View
              style={[
                styles.empty,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}>
              <Text style={[styles.emptyGlyph, { color: theme.textMuted }]}>＋</Text>
              <Text style={[styles.emptyHint, { color: theme.textMuted }]}>
                {t.upload.emptyHint}
              </Text>
              <View style={styles.pickers}>
                {[
                  { key: 'image', label: t.upload.choosePhoto },
                  { key: 'video', label: t.upload.chooseVideo },
                  { key: 'camera', label: t.upload.takePhoto },
                ].map((option) => (
                  <Pressable
                    key={option.key}
                    style={[
                      styles.pickButton,
                      { backgroundColor: theme.elevated, borderColor: theme.border },
                    ]}
                    onPress={() => handlePick(option.key)}
                    accessibilityRole="button">
                    <Text style={[styles.pickLabel, { color: theme.text }]} numberOfLines={1}>
                      {option.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <Text style={[styles.limit, { color: theme.textMuted }]}>{t.upload.videoLimit}</Text>
            </View>
          )}

          {media?.kind === 'video' ? (
            <MusicPicker selectedTrack={selectedTrack} onSelect={setSelectedTrack} onClear={() => setSelectedTrack(null)} />
          ) : null}

          {media?.kind === 'video' ? (
            <Text style={[styles.limit, { color: theme.textMuted }]}>{t.upload.videoLimit}</Text>
          ) : null}
          {issue ? <Text style={[styles.error, { color: theme.danger }]}>{issueText(issue)}</Text> : null}
          {failed ? <Text style={[styles.error, { color: theme.danger }]}>{failed}</Text> : null}
          {moderationNotice ? (
            <View style={[styles.moderationNotice, { borderColor: theme.border, backgroundColor: theme.surface }]}>
              <Text style={[styles.moderationTitle, { color: theme.text }]}>{moderationNotice.status === 'blocked' ? 'Upload blocked by Esogram AI' : 'Upload held for moderator review'}</Text>
              <Text style={[styles.note, { color: theme.textMuted }]}>This content is not visible to other users. Reason: {String(moderationNotice.category || 'sensitive content').replaceAll('_', ' ')}.</Text>
              {moderationNotice.id ? <Pressable onPress={() => router.push({ pathname: '/moderation/appeal', params: { id: moderationNotice.id } })} style={styles.appealButton}><Text style={{ color: theme.accent, fontWeight: '800' }}>Appeal this decision</Text></Pressable> : null}
            </View>
          ) : null}

          <TextInput
            value={caption}
            onChangeText={setCaption}
            placeholder={t.upload.captionPlaceholder}
            placeholderTextColor={theme.textMuted}
            style={[styles.caption, { color: theme.text, borderBottomColor: theme.border }]}
            multiline
          />
          <TextInput
            value={tags}
            onChangeText={setTags}
            placeholder={t.upload.tagsPlaceholder}
            placeholderTextColor={theme.textMuted}
            style={[styles.tags, { color: theme.accent }]}
            autoCapitalize="none"
          />

          {!isUploadApiConfigured ? (
            <Text style={[styles.note, { color: theme.textMuted }]}>{t.upload.previewNote}</Text>
          ) : null}

          {busy ? <ActivityIndicator style={styles.spinner} color={theme.accent} /> : null}
        </ScrollView>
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
    paddingVertical: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerIcon: {
    width: 22,
    height: 22,
    resizeMode: 'contain',
  },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 16,
    fontWeight: '700',
  },
  shareButton: {
    minWidth: 64,
    minHeight: 48,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  share: {
    fontWeight: '700',
    fontSize: 13,
  },
  body: {
    paddingTop: 14,
    paddingBottom: 32,
  },
  preview: {
    width: '100%',
    aspectRatio: 4 / 5,
    borderRadius: 8,
    overflow: 'hidden',
  },
  previewActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  textButton: {
    minHeight: 44,
    justifyContent: 'center',
  },
  link: {
    fontWeight: '700',
    fontSize: 13,
  },
  previewMeta: {
    fontSize: 12,
  },
  videoPreview: {
    alignItems: 'center',
    justifyContent: 'center',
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
    color: '#FFFFFF',
    fontSize: 24,
  },
  limit: {
    marginTop: 10,
    fontSize: 12,
    textAlign: 'center',
    paddingHorizontal: 8,
  },
  empty: {
    alignItems: 'center',
    justifyContent: 'center',
    aspectRatio: 4 / 5,
    borderRadius: 8,
    borderWidth: 1,
    borderStyle: 'dashed',
    padding: 16,
  },
  emptyGlyph: {
    fontSize: 42,
  },
  emptyHint: {
    marginTop: 6,
    fontSize: 13,
    textAlign: 'center',
  },
  pickers: {
    marginTop: 14,
    gap: 8,
    width: '100%',
    maxWidth: 320,
  },
  pickButton: {
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  pickLabel: {
    fontWeight: '600',
    fontSize: 14,
  },
  caption: {
    marginTop: 16,
    minHeight: 80,
    fontSize: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    textAlignVertical: 'top',
    paddingVertical: 8,
  },
  tags: {
    marginTop: 8,
    minHeight: 44,
    fontSize: 14,
  },
  note: {
    marginTop: 12,
    fontSize: 12,
    lineHeight: 17,
  },
  error: {
    marginTop: 8,
    fontSize: 13,
    textAlign: 'center',
  },
  spinner: {
    marginTop: 16,
  },
  moderationNotice: { borderWidth: 1, borderRadius: 12, padding: 14, marginTop: 14, gap: 8 },
  moderationTitle: { fontSize: 14, fontWeight: '800' },
  appealButton: { alignSelf: 'flex-start', paddingVertical: 8 },
});
