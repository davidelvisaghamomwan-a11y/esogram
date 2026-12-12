import { useEffect, useRef, useState } from 'react';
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
import { createPost } from '@/lib/api';
import { useAdStore } from '@/store/adStore';
import MusicPicker from '@/components/MusicPicker';
import { prependLocalPost } from '@/lib/feed';
import {
  capturePhoto,
  createPosterFrame,
  isUploadApiConfigured,
  pickMedia,
  uploadMedia,
  validateMedia,
} from '@/lib/uploads';
import {
  QUALITY_LABELS,
  QUALITY_ORDER,
  cancelOptimization,
  describeBytes,
  describeSavings,
  loadQualityChoice,
  optimizeMedia,
  saveQualityChoice,
} from '@/lib/media';

// "3.4 MB · 27 s" under the preview, so the size and length rules are visible.
const describeMedia = (media) => {
  const size = media.fileSize
    ? `${(media.fileSize / (1024 * 1024)).toFixed(1)} MB`
    : media.mimeType;
  const seconds = Math.round((media.durationMs ?? 0) / 1000);
  if (media.kind !== 'video' || seconds < 1) return size;
  return `${size} · ${seconds} s`;
};

const PHASE_LABEL = {
  reading: 'Reading the file…',
  compressing: 'Compressing',
  thumbnails: 'Making the preview…',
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
  const [failed, setFailed] = useState(false);
  const [moderationNotice, setModerationNotice] = useState(null);
  // Smart Media Engine state.
  const [quality, setQuality] = useState('recommended');
  const [optimized, setOptimized] = useState(null);
  const [phase, setPhase] = useState(null);
  const [progress, setProgress] = useState(0);
  const [errorText, setErrorText] = useState(null);
  const abortRef = useRef(null);

  useEffect(() => {
    let alive = true;
    void loadQualityChoice().then((choice) => {
      if (alive) setQuality(choice);
    });
    return () => {
      alive = false;
    };
  }, []);

  const issueText = (code) => {
    if (code === 'tooLarge') return t.upload.tooLarge;
    if (code === 'tooLong') return t.upload.tooLong;
    return t.upload.unsupportedType;
  };

  const resetEngine = () => {
    setOptimized(null);
    setProgress(0);
    setErrorText(null);
    setFailed(false);
  };

  /** Compresses the picked file for the chosen quality, off the UI thread. */
  const runOptimize = async (picked, choice) => {
    abortRef.current = new AbortController();
    setPhase('compressing');
    setProgress(0);
    setErrorText(null);
    try {
      const result = await optimizeMedia(picked, choice, {
        signal: abortRef.current.signal,
        onProgress: (stage, value) => {
          setPhase(stage === 'done' ? null : stage);
          setProgress(value);
        },
      });
      setOptimized(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message !== 'cancelled') setErrorText(message);
    } finally {
      setPhase(null);
      setProgress(0);
      abortRef.current = null;
    }
  };

  const handlePick = async (source) => {
    setFailed(false);
    setModerationNotice(null);
    resetEngine();
    const picked = source === 'camera' ? await capturePhoto() : await pickMedia(source);
    if (!picked) return;
    const problem = validateMedia(picked);
    setIssue(problem);
    setMedia(problem ? null : picked);
    setSelectedTrack(null);
    if (problem) {
      setPoster(null);
      return;
    }
    // A poster frame shows at once and is replaced by the engine's own still.
    setPoster(picked.kind === 'video' ? await createPosterFrame(picked) : null);
    void runOptimize(picked, quality);
  };

  /** The user can change this until the post is published. */
  const chooseQuality = (choice) => {
    if (choice === quality) return;
    setQuality(choice);
    void saveQualityChoice(choice);
    if (media && !busy) void runOptimize(media, choice);
  };

  const cancel = () => {
    abortRef.current?.abort();
    cancelOptimization();
    setPhase(null);
    setProgress(0);
    setBusy(false);
  };

  const handleShare = async () => {
    if (!media || busy) return;
    setBusy(true);
    setFailed(false);
    setErrorText(null);
    const abort = new AbortController();
    abortRef.current = abort;
    try {
      // A slow compression on a big video continues here when it was not done
      // on pick; the screen is never blocked while it runs.
      const prepared = optimized ?? (await optimizeMedia(media, quality));
      setOptimized(prepared);

      setPhase('uploading');
      setProgress(0);
      const onProgress = (fraction) => setProgress(fraction);
      const uploaded = await uploadMedia(prepared.media, { onProgress, signal: abort.signal });
      const thumbUpload = prepared.thumbnail
        ? await uploadMedia(prepared.thumbnail, { signal: abort.signal }).catch(() => null)
        : null;
      const previewUpload = prepared.preview
        ? await uploadMedia(prepared.preview, { signal: abort.signal }).catch(() => null)
        : null;
      let posterUpload = null;
      if (media.kind === 'video') {
        const frame = prepared.poster ?? poster ?? (await createPosterFrame(prepared.media));
        posterUpload = frame
          ? await uploadMedia(frame, { signal: abort.signal }).catch(() => null)
          : null;
      }
      setPhase(null);

      const { post, moderation } = await createPost({
        imageKey: uploaded.key,
        mediaUrl: uploaded.url,
        mediaType: media.kind,
        posterKey: posterUpload?.key ?? null,
        posterUrl: posterUpload?.url ?? null,
        thumbKey: thumbUpload?.key ?? null,
        thumbUrl: thumbUpload?.url ?? null,
        previewKey: previewUpload?.key ?? null,
        previewUrl: previewUpload?.url ?? null,
        mediaMetadata: prepared.metadata,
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
        setOptimized(null);
        return;
      }
      if (post) prependLocalPost(post);
      // Interstitial between actions: after Publish, never during the editor.
      useAdStore.getState().showInterstitial('publish');
      router.replace('/home');
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message !== 'cancelled') setErrorText(message);
      setFailed(true);
    } finally {
      setPhase(null);
      setProgress(0);
      abortRef.current = null;
      setBusy(false);
    }
  };

  const working = busy || Boolean(phase);
  const canShare = Boolean(media) && !working;
  const progressPercent = Math.round(progress * 100);
  const progressLabel =
    phase === 'uploading'
      ? `Uploading ${progressPercent}%`
      : phase
        ? `${PHASE_LABEL[phase] ?? 'Working'}${
            phase === 'compressing' && progressPercent > 0 ? ` ${progressPercent}%` : ''
          }`
        : null;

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
                <Image
                  source={{ uri: optimized?.preview?.uri ?? optimized?.media.uri ?? media.uri }}
                  style={styles.preview}
                  resizeMode="cover"
                />
              ) : (
                <View style={[styles.preview, styles.videoPreview]}>
                  {optimized?.poster || poster ? (
                    <Image
                      source={{ uri: (optimized?.poster ?? poster).uri }}
                      style={styles.poster}
                      resizeMode="cover"
                    />
                  ) : null}
                  <View style={styles.videoBadge}>
                    <Text style={styles.videoGlyph}>▶</Text>
                  </View>
                </View>
              )}
              <View style={styles.previewActions}>
                <Pressable
                  onPress={() => {
                    cancel();
                    setMedia(null);
                    setPoster(null);
                    setSelectedTrack(null);
                    resetEngine();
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

          {/* Quality choice: changeable until the post is published. */}
          {media ? (
            <View style={styles.qualityBlock}>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>Media quality</Text>
              {QUALITY_ORDER.map((choice) => {
                const active = choice === quality;
                return (
                  <Pressable
                    key={choice}
                    onPress={() => chooseQuality(choice)}
                    disabled={working}
                    style={[
                      styles.qualityRow,
                      {
                        borderColor: active ? theme.accent : theme.border,
                        backgroundColor: active ? theme.surface : 'transparent',
                        opacity: working && !active ? 0.5 : 1,
                      },
                    ]}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={QUALITY_LABELS[choice].title}>
                    <View style={styles.qualityText}>
                      <Text style={[styles.qualityTitle, { color: theme.text }]}>
                        {QUALITY_LABELS[choice].title}
                      </Text>
                      <Text style={[styles.qualityBody, { color: theme.textMuted }]}>
                        {QUALITY_LABELS[choice].body}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.radio,
                        { borderColor: active ? theme.accent : theme.border },
                      ]}>
                      {active ? <View style={[styles.radioDot, { backgroundColor: theme.accent }]} /> : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          {/* What the engine did, with real measured sizes. */}
          {optimized ? (
            <View style={[styles.result, { borderColor: theme.border, backgroundColor: theme.surface }]}>
              <View style={styles.resultRow}>
                <Text style={[styles.resultLabel, { color: theme.textMuted }]}>Original</Text>
                <Text style={[styles.resultValue, { color: theme.text }]}>
                  {describeBytes(optimized.metadata.original_bytes)}
                </Text>
              </View>
              <View style={styles.resultRow}>
                <Text style={[styles.resultLabel, { color: theme.textMuted }]}>Uploading</Text>
                <Text style={[styles.resultValue, { color: theme.text }]}>
                  {describeBytes(optimized.metadata.optimized_bytes)}
                </Text>
              </View>
              <Text style={[styles.savings, { color: optimized.report.compressed ? theme.accent : theme.textMuted }]}>
                {optimized.report.compressed
                  ? describeSavings(optimized.report.savedBytes, optimized.report.savedPercent)
                  : 'No compression: the file goes up as it is.'}
              </Text>
              <Text style={[styles.note, { color: theme.textMuted }]}>{optimized.report.reason}</Text>
            </View>
          ) : null}

          {progressLabel ? (
            <View style={styles.progressBlock}>
              <View style={[styles.progressTrack, { backgroundColor: theme.border }]}>
                <View
                  style={[
                    styles.progressFill,
                    { backgroundColor: theme.accent, width: `${Math.max(4, progressPercent)}%` },
                  ]}
                />
              </View>
              <View style={styles.progressRow}>
                <Text style={[styles.note, { color: theme.textMuted }]}>{progressLabel}</Text>
                <Pressable onPress={cancel} style={styles.textButton} accessibilityRole="button">
                  <Text style={[styles.link, { color: theme.accent }]}>Cancel</Text>
                </Pressable>
              </View>
            </View>
          ) : null}

          {media?.kind === 'video' ? (
            <MusicPicker selectedTrack={selectedTrack} onSelect={setSelectedTrack} onClear={() => setSelectedTrack(null)} />
          ) : null}

          {media?.kind === 'video' ? (
            <Text style={[styles.limit, { color: theme.textMuted }]}>{t.upload.videoLimit}</Text>
          ) : null}
          {issue ? <Text style={[styles.error, { color: theme.danger }]}>{issueText(issue)}</Text> : null}
          {errorText ? (
            <View style={styles.errorBlock}>
              <Text style={[styles.error, { color: theme.danger }]}>{errorText}</Text>
              {media ? (
                <Pressable onPress={handleShare} style={styles.textButton} accessibilityRole="button">
                  <Text style={[styles.link, { color: theme.accent }]}>Retry</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
          {failed && !errorText ? (
            <Text style={[styles.error, { color: theme.danger }]}>{t.upload.failed}</Text>
          ) : null}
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
    marginTop: 6,
    fontSize: 12,
    lineHeight: 17,
  },
  error: {
    marginTop: 8,
    fontSize: 13,
    textAlign: 'center',
  },
  errorBlock: {
    alignItems: 'center',
  },
  spinner: {
    marginTop: 16,
  },
  moderationNotice: { borderWidth: 1, borderRadius: 12, padding: 14, marginTop: 14, gap: 8 },
  moderationTitle: { fontSize: 14, fontWeight: '800' },
  appealButton: { alignSelf: 'flex-start', paddingVertical: 8 },
  qualityBlock: { marginTop: 16, gap: 8 },
  sectionTitle: { fontSize: 13, fontWeight: '800' },
  qualityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 56,
  },
  qualityText: { flex: 1, gap: 2 },
  qualityTitle: { fontSize: 14, fontWeight: '700' },
  qualityBody: { fontSize: 12, lineHeight: 16 },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
  result: { marginTop: 12, borderWidth: 1, borderRadius: 10, padding: 12, gap: 4 },
  resultRow: { flexDirection: 'row', justifyContent: 'space-between' },
  resultLabel: { fontSize: 12 },
  resultValue: { fontSize: 12, fontWeight: '700' },
  savings: { marginTop: 4, fontSize: 12, fontWeight: '800' },
  progressBlock: { marginTop: 14, gap: 6 },
  progressTrack: { height: 4, borderRadius: 2, overflow: 'hidden' },
  progressFill: { height: 4, borderRadius: 2 },
  progressRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
