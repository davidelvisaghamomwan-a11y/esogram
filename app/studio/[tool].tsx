import { useAndroidBackFallback } from '@/hooks/useAndroidBackFallback';
/**
 * One AI tool: input, "AI is thinking…" progress, then three results.
 *
 * Every tool shares this screen. The design rules are the same for all:
 * a purple Generate button, a shimmer while the request is open, a cancel
 * button, three results with Copy and Use, and Save draft.
 */
import { useMemo, useState } from 'react';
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
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { goBack } from '@/utils/navigation';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { pickMedia, uploadMedia } from '@/lib/uploads';
import { useAiStudioStore } from '@/store/aiStudioStore';
import { useNotificationStore } from '@/store/notificationStore';
import type { AiToolType } from '@/lib/aiStudioApi';

type Config = {
  type: AiToolType;
  title: string;
  placeholder: string;
  media: 'none' | 'image' | 'video';
};

const CONFIG: Record<string, Config> = {
  caption: {
    type: 'CAPTION',
    title: 'Caption',
    placeholder: 'What is the post about? A place, a mood, a joke…',
    media: 'none',
  },
  hashtags: {
    type: 'HASHTAGS',
    title: 'Hashtags',
    placeholder: 'Topic, niche or caption. For example: coffee, morning light, Milan',
    media: 'none',
  },
  'reel-edit': {
    type: 'REEL_EDIT',
    title: 'Reel edit',
    placeholder: 'What happens in the reel? The vibe, the music, the goal…',
    media: 'video',
  },
  subtitles: {
    type: 'SUBTITLES',
    title: 'Subtitles',
    placeholder: 'Say what the clip is about, or attach the clip',
    media: 'video',
  },
  thumbnail: {
    type: 'THUMBNAIL',
    title: 'Thumbnail',
    placeholder: 'Describe the cover image you want',
    media: 'image',
  },
  'best-time': {
    type: 'BEST_TIME',
    title: 'Best time',
    placeholder: 'Who follows you? For example: students in Italy who like fashion',
    media: 'none',
  },
};

function flash(text: string) {
  useNotificationStore.getState().flash(text);
}

export default function AiToolScreen() {
  useAndroidBackFallback('/studio');
  const { tool } = useLocalSearchParams<{ tool: string }>();
  const config = useMemo(() => CONFIG[String(tool)], [tool]);
  const theme = useTheme();
  const router = useRouter();
  const { gutter, contentMax, safeBottom } = useLayout();
  const [mediaBusy, setMediaBusy] = useState(false);

  const inputText = useAiStudioStore((store) => store.inputText);
  const inputMediaUrl = useAiStudioStore((store) => store.inputMediaUrl);
  const setInput = useAiStudioStore((store) => store.setInput);
  const setMedia = useAiStudioStore((store) => store.setMedia);
  const outputs = useAiStudioStore((store) => store.outputs);
  const selected = useAiStudioStore((store) => store.selected);
  const select = useAiStudioStore((store) => store.select);
  const progress = useAiStudioStore((store) => store.progress);
  const busy = useAiStudioStore((store) => store.busy);
  const error = useAiStudioStore((store) => store.error);
  const generate = useAiStudioStore((store) => store.generate);
  const cancel = useAiStudioStore((store) => store.cancel);
  const saveDraft = useAiStudioStore((store) => store.saveDraft);

  if (!config) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]}>
        <View style={{ padding: gutter }}>
          <Text style={{ color: theme.text, fontSize: 16 }}>Unknown tool.</Text>
        </View>
      </SafeAreaView>
    );
  }

  const attach = async () => {
    if (config.media === 'none') return;
    setMediaBusy(true);
    try {
      const picked = await pickMedia(config.media);
      if (!picked) return;
      const uploaded = await uploadMedia(picked);
      setMedia(uploaded.url);
      flash(uploaded.mocked ? 'Media stays on this device' : 'Media attached');
    } catch {
      flash('Could not attach that media');
    } finally {
      setMediaBusy(false);
    }
  };

  const run = async () => {
    const ok = await generate(config.type);
    if (ok) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  };

  const copy = async (text: string) => {
    await Clipboard.setStringAsync(text);
    Haptics.selectionAsync().catch(() => {});
    flash('Copied');
  };

  const save = async () => {
    const draft = await saveDraft();
    Haptics.selectionAsync().catch(() => {});
    flash(draft ? 'Draft saved' : 'Could not save the draft');
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={{ padding: gutter, paddingBottom: safeBottom + 48, maxWidth: contentMax, width: '100%', alignSelf: 'center' }}>
        <View style={styles.header}>
          <Pressable onPress={() => goBack('/studio')} accessibilityRole="button" accessibilityLabel="Go back" style={styles.back}>
            <Ionicons name="chevron-back" size={26} color={theme.text} />
          </Pressable>
          <Text style={[styles.title, { color: theme.text }]}>{config.title}</Text>
          <View style={[styles.aiBadge, { backgroundColor: theme.ai }]}>
            <Text style={styles.aiBadgeText}>AI</Text>
          </View>
        </View>

        <TextInput
          value={inputText}
          onChangeText={setInput}
          placeholder={config.placeholder}
          placeholderTextColor={theme.textMuted}
          multiline
          accessibilityLabel="What the AI should work with"
          style={[styles.input, { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border }]}
        />

        {config.media !== 'none' ? (
          <Pressable
            onPress={attach}
            accessibilityRole="button"
            style={[styles.mediaRow, { borderColor: theme.border, backgroundColor: theme.surface }]}>
            <Ionicons name={inputMediaUrl ? 'checkmark-circle' : 'attach-outline'} size={18} color={theme.ai} />
            <Text style={[styles.mediaText, { color: theme.text }]} numberOfLines={1}>
              {mediaBusy ? 'Uploading…' : inputMediaUrl ? 'Media attached' : `Attach ${config.media}`}
            </Text>
            {inputMediaUrl ? (
              <Pressable onPress={() => setMedia(null)} accessibilityRole="button" accessibilityLabel="Remove media">
                <Ionicons name="close-circle" size={18} color={theme.textMuted} />
              </Pressable>
            ) : null}
          </Pressable>
        ) : null}

        <Pressable
          onPress={run}
          disabled={busy}
          accessibilityRole="button"
          style={[styles.generate, { backgroundColor: busy ? theme.aiSurface : theme.ai }]}>
          <Ionicons name="sparkles" size={16} color={busy ? theme.ai : '#FFFFFF'} />
          <Text style={[styles.generateText, { color: busy ? theme.ai : '#FFFFFF' }]}>
            {busy ? 'AI is thinking…' : outputs.length ? 'Generate again' : 'Generate'}
          </Text>
        </Pressable>

        {busy ? (
          <View style={[styles.progressCard, { backgroundColor: theme.aiSurface, borderColor: theme.border }]}>
            <View style={styles.progressHead}>
              <ActivityIndicator size="small" color={theme.ai} />
              <Text style={[styles.progressLabel, { color: theme.text }]}>AI is thinking… {progress}%</Text>
              <Pressable onPress={cancel} accessibilityRole="button" accessibilityLabel="Cancel">
                <Text style={[styles.cancel, { color: theme.ai }]}>Cancel</Text>
              </Pressable>
            </View>
            <View style={[styles.track, { backgroundColor: theme.border }]}>
              <View style={[styles.fill, { width: `${Math.max(4, progress)}%`, backgroundColor: theme.ai }]} />
            </View>
          </View>
        ) : null}

        {error ? (
          <View style={[styles.errorCard, { borderColor: theme.border, backgroundColor: theme.surface }]}>
            <Ionicons name="information-circle-outline" size={18} color={theme.danger} />
            <Text style={[styles.errorText, { color: theme.text }]}>{error}</Text>
          </View>
        ) : null}

        {outputs.map((output, index) => {
          const active = selected === output;
          const isImage = /^https?:\/\//.test(output);
          return (
            <View
              key={`${index}-${output.slice(0, 12)}`}
              style={[
                styles.result,
                {
                  backgroundColor: theme.surface,
                  borderColor: active ? theme.ai : theme.border,
                },
              ]}>
              <Text style={[styles.resultLabel, { color: theme.textMuted }]}>Option {index + 1}</Text>
              {isImage ? (
                <Image source={{ uri: output }} style={styles.resultImage} resizeMode="cover" />
              ) : (
                <Text style={[styles.resultText, { color: theme.text }]}>{output}</Text>
              )}
              <View style={styles.resultActions}>
                <Pressable
                  onPress={() => select(output)}
                  accessibilityRole="button"
                  style={[styles.smallButton, { borderColor: active ? theme.ai : theme.border }]}>
                  <Ionicons name={active ? 'checkmark-circle' : 'ellipse-outline'} size={16} color={theme.ai} />
                  <Text style={[styles.smallText, { color: theme.text }]}>{active ? 'Selected' : 'Use'}</Text>
                </Pressable>
                <Pressable
                  onPress={() => copy(output)}
                  accessibilityRole="button"
                  style={[styles.smallButton, { borderColor: theme.border }]}>
                  <Ionicons name="copy-outline" size={16} color={theme.text} />
                  <Text style={[styles.smallText, { color: theme.text }]}>Copy</Text>
                </Pressable>
              </View>
            </View>
          );
        })}

        {outputs.length ? (
          <Pressable
            onPress={save}
            accessibilityRole="button"
            style={[styles.saveDraft, { backgroundColor: theme.aiSurface, borderColor: theme.ai }]}>
            <Ionicons name="bookmark-outline" size={16} color={theme.ai} />
            <Text style={[styles.saveText, { color: theme.ai }]}>Save draft</Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, marginBottom: 12 },
  back: { width: 40, height: 48, alignItems: 'flex-start', justifyContent: 'center' },
  title: { fontSize: 20, fontWeight: '700' },
  aiBadge: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  aiBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '700', letterSpacing: 0.5 },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 14,
    padding: 16,
    minHeight: 120,
    fontSize: 15,
    lineHeight: 21,
    textAlignVertical: 'top',
  },
  mediaRow: {
    marginTop: 12,
    minHeight: 48,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  mediaText: { flex: 1, fontSize: 14 },
  generate: {
    marginTop: 16,
    height: 44,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  generateText: { fontSize: 15, fontWeight: '700' },
  progressCard: { marginTop: 16, borderWidth: StyleSheet.hairlineWidth, borderRadius: 14, padding: 16, gap: 10 },
  progressHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  progressLabel: { flex: 1, fontSize: 14, fontWeight: '600' },
  cancel: { fontSize: 14, fontWeight: '700' },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
  errorCard: {
    marginTop: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 14,
    padding: 16,
    flexDirection: 'row',
    gap: 10,
  },
  errorText: { flex: 1, fontSize: 14, lineHeight: 20 },
  result: { marginTop: 12, borderWidth: StyleSheet.hairlineWidth, borderRadius: 14, padding: 16, gap: 8 },
  resultLabel: { fontSize: 11, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase' },
  resultText: { fontSize: 15, lineHeight: 22 },
  resultImage: { width: '100%', aspectRatio: 1, borderRadius: 10 },
  resultActions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  smallButton: {
    height: 40,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  smallText: { fontSize: 13, fontWeight: '600' },
  saveDraft: {
    marginTop: 16,
    height: 44,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  saveText: { fontSize: 15, fontWeight: '700' },
});
