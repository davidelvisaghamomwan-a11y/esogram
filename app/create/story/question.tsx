/**
 * Create Question sticker — /create/story/question?uri=…&kind=…
 *
 * The Story editor opens this screen from the sticker sheet. Header: back
 * arrow, "Create Question", blue "Done". The photo preview holds the sticker
 * with its question field. Four colour dots set the sticker fill. Done writes
 * the question to the draft slot and returns to the editor.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { questionFill, questionSlice } from '@/components/QuestionSticker';
import { BRAND_FONT, useBrandFont } from '@/lib/brandFont';
import { QUESTION_COLORS, newStoryQuestion, setQuestionDraft } from '@/lib/questionDraft';
import { useTheme } from '@/lib/theme';

const SLICES = 16;

export default function CreateQuestionStickerScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colors = useTheme();
  const brandFontReady = useBrandFont();
  const bold = brandFontReady ? { fontFamily: BRAND_FONT } : null;

  const params = useLocalSearchParams<{
    uri?: string;
    kind?: string;
    questionId?: string;
    questionText?: string;
    stickerColor?: string;
  }>();
  const uri = typeof params.uri === 'string' ? params.uri : '';
  const window = useWindowDimensions();
  const previewHeight = Math.max(240, Math.min(440, window.height * 0.44));
  const previewWidth = previewHeight * (9 / 16);

  const [questionText, setQuestionText] = useState(
    typeof params.questionText === 'string' && params.questionText
      ? params.questionText
      : 'Ask me anything'
  );
  const [stickerColor, setStickerColor] = useState(
    typeof params.stickerColor === 'string' && params.stickerColor
      ? params.stickerColor
      : 'gradient'
  );

  const fill = questionFill(stickerColor);
  const canSave = questionText.trim().length > 0;

  const done = () => {
    if (!canSave) return;
    const question = newStoryQuestion(
      questionText,
      stickerColor,
      typeof params.questionId === 'string' ? params.questionId : undefined
    );
    setQuestionDraft(uri, question);
    if (router.canGoBack()) router.back();
    else router.replace('/story/editor');
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]} edges={['top', 'left', 'right']}>
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <TouchableOpacity
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/story/editor'))}
          style={styles.headerButton}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.text }, bold]}>Create Question</Text>
        <TouchableOpacity
          onPress={done}
          disabled={!canSave}
          style={styles.headerButton}
          accessibilityRole="button"
          accessibilityLabel="Done, add the question to the story"
        >
          <Text style={[styles.headerDone, { color: canSave ? colors.accent : colors.textMuted }, bold]}>
            Done
          </Text>
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={insets.top}
      >
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View
            style={[
              styles.preview,
              { width: previewWidth, height: previewHeight, backgroundColor: colors.mediaBackground },
            ]}
          >
            {uri ? (
              <Image source={{ uri }} style={styles.previewImage} resizeMode="cover" accessibilityLabel="Story photo" />
            ) : (
              <View style={styles.previewEmpty}>
                <Ionicons name="image-outline" size={36} color={colors.overlayMuted} />
              </View>
            )}

            {/* The sticker itself, with the question field in it. Drawn at
                1:1 inside the card so the typing is sharp. */}
            <View style={[styles.previewSticker, { width: previewWidth - 20 }]}>
              <View style={styles.stickerCard}>
                <View style={StyleSheet.absoluteFill} pointerEvents="none">
                  {Array.from({ length: SLICES }).map((_, slice) => (
                    <View
                      key={`fill-${slice}`}
                      style={[styles.fillRow, { backgroundColor: questionSlice(stickerColor, slice, SLICES) }]}
                    />
                  ))}
                </View>
                <View style={styles.titleRow}>
                  <View style={[styles.badge, { borderColor: fill.soft }]}>
                    <Ionicons name="help" size={14} color={fill.text} />
                  </View>
                  <Text style={[styles.smallLabel, { color: fill.soft }]}>Ask me a question</Text>
                </View>
                {/* The words as they will look on the photo. The field below
                    the photo edits them. */}
                <Text
                  style={[styles.stickerInput, { color: fill.text }, bold]}
                  numberOfLines={2}
                >
                  {questionText || 'Ask me anything…'}
                </Text>
                <Text style={[styles.stickerHint, { color: fill.soft }]}>
                  Viewers can type an answer, only you see who answered
                </Text>
              </View>
            </View>
          </View>

          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.fieldLabel, { color: colors.text }]}>Question</Text>
            <TextInput
              value={questionText}
              onChangeText={setQuestionText}
              placeholder="Ask me anything…"
              placeholderTextColor={colors.textMuted}
              style={[styles.questionField, { color: colors.text, borderColor: colors.border, backgroundColor: colors.input }]}
              maxLength={90}
              accessibilityLabel="Question text"
            />
            <Text style={[styles.fieldLabel, { color: colors.text }]}>Sticker colour</Text>
            <View style={styles.dotRow}>
              {QUESTION_COLORS.map((choice) => {
                const selected = stickerColor === choice.id;
                const choiceFill = questionFill(choice.id);
                return (
                  <TouchableOpacity
                    key={choice.id}
                    onPress={() => setStickerColor(choice.id)}
                    style={[
                      styles.dotRing,
                      { borderColor: selected ? colors.accent : colors.border },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={`${choice.label} sticker`}
                    accessibilityState={{ selected }}
                  >
                    <View style={styles.dotFill}>
                      {choice.id === 'gradient'
                        ? Array.from({ length: SLICES }).map((_, slice) => (
                            <View
                              key={`dot-${slice}`}
                              style={[
                                styles.dotSlice,
                                { backgroundColor: questionSlice('gradient', slice, SLICES) },
                              ]}
                            />
                          ))
                        : <View style={[styles.dotSolid, { backgroundColor: choiceFill.from }]} />}
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          <Text style={[styles.note, { color: colors.textMuted }]}>
            Viewers can type an answer, only you see who answered
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerButton: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: 24, fontWeight: '700' },
  headerDone: { fontSize: 16, fontWeight: '700' },
  content: { padding: 16, gap: 16 },
  preview: {
    borderRadius: 16,
    overflow: 'hidden',
    alignSelf: 'center',
    justifyContent: 'flex-end',
  },
  previewImage: { ...StyleSheet.absoluteFillObject, width: undefined, height: undefined },
  previewEmpty: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  previewSticker: { alignSelf: 'center', marginBottom: 16 },
  stickerCard: {
    borderRadius: 16,
    padding: 12,
    gap: 6,
    overflow: 'hidden',
  },
  fillRow: { flex: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  badge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallLabel: { fontSize: 11, fontWeight: '600' },
  stickerInput: {
    fontSize: 17,
    fontWeight: '700',
    minHeight: 28,
    // The browser gives an input a white box; the sticker must show through.
    backgroundColor: 'transparent',
    paddingVertical: 2,
    paddingHorizontal: 0,
  },
  stickerHint: { fontSize: 10, lineHeight: 13 },
  card: { borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, padding: 16, gap: 12 },
  fieldLabel: { fontSize: 15, fontWeight: '600' },
  questionField: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    fontSize: 17,
  },
  dotRow: { flexDirection: 'row', gap: 12 },
  dotRing: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotFill: {
    width: 36,
    height: 36,
    borderRadius: 18,
    overflow: 'hidden',
    flexDirection: 'column',
  },
  dotSlice: { flex: 1, width: '100%' },
  dotSolid: { flex: 1, width: '100%' },
  note: { fontSize: 14, lineHeight: 19 },
});
