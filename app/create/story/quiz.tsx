/**
 * Create Quiz sticker — /create/story/quiz?uri=…&kind=…
 *
 * The editor pushes this screen from the sticker sheet. The question and the
 * four answers are typed here; the radio circle on the right marks the correct
 * answer (Paris by default). The preview card shows the answers with the green
 * tick, as the story will show them.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { QuizSticker } from '@/components/QuizSticker';
import { StickerCreateShell } from '@/components/story/StickerCreateShell';
import { QUIZ_DEFAULT_OPTIONS, newStoryQuiz, setQuizDraft } from '@/lib/stickerDrafts';
import { useTheme } from '@/lib/theme';
import { BRAND_FONT, useBrandFont } from '@/lib/brandFont';

export default function CreateQuizStickerScreen() {
  const router = useRouter();
  const colors = useTheme();
  const brandFontReady = useBrandFont();
  const bold = brandFontReady ? { fontFamily: BRAND_FONT } : null;
  const params = useLocalSearchParams<{ uri?: string; kind?: string }>();
  const uri = typeof params.uri === 'string' ? params.uri : '';

  const [quizQuestion, setQuizQuestion] = useState('');
  const [options, setOptions] = useState<string[]>([...QUIZ_DEFAULT_OPTIONS]);
  const [correctIndex, setCorrectIndex] = useState(0);

  const setOption = (index: number, value: string) =>
    setOptions((current) => current.map((label, at) => (at === index ? value : label)));

  const canSave = quizQuestion.trim().length > 0 && options.every((label) => label.trim().length > 0);

  const done = () => {
    if (!canSave) return;
    setQuizDraft(uri, newStoryQuiz(quizQuestion, options, correctIndex));
    if (router.canGoBack()) router.back();
    else router.replace('/story/editor');
  };

  return (
    <StickerCreateShell
      title="Create Quiz"
      uri={uri}
      canSave={canSave}
      onDone={done}
      preview={
        <QuizSticker
          question={quizQuestion || 'Ask a quiz question'}
          options={options}
          correctIndex={correctIndex}
          preview
          compact
          style={styles.previewSticker}
        />
      }
    >
      <Text style={[styles.label, { color: colors.text }]}>Question</Text>
      <TextInput
        value={quizQuestion}
        onChangeText={setQuizQuestion}
        placeholder="Ask a quiz question"
        placeholderTextColor={colors.textMuted}
        style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.input }]}
        maxLength={80}
        accessibilityLabel="Quiz question"
      />

      <Text style={[styles.label, { color: colors.text }]}>Answers</Text>
      {options.map((label, index) => (
        <View key={`option-${index}`} style={styles.optionRow}>
          <TextInput
            value={label}
            onChangeText={(value) => setOption(index, value)}
            placeholder={`Option ${index + 1}`}
            placeholderTextColor={colors.textMuted}
            style={[styles.optionInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.input }]}
            maxLength={30}
            accessibilityLabel={`Answer ${index + 1}`}
          />
          <TouchableOpacity
            onPress={() => setCorrectIndex(index)}
            style={[
              styles.radio,
              { borderColor: correctIndex === index ? colors.accent : colors.border },
            ]}
            accessibilityRole="radio"
            accessibilityState={{ checked: correctIndex === index }}
            accessibilityLabel={`Mark ${label || `answer ${index + 1}`} as correct`}
          >
            {correctIndex === index ? <View style={[styles.radioDot, { backgroundColor: colors.accent }]} /> : null}
          </TouchableOpacity>
        </View>
      ))}

      <View style={styles.noteRow}>
        <Ionicons name="information-circle-outline" size={16} color={colors.textMuted} />
        <Text style={[styles.note, { color: colors.textMuted }]}>
          Viewers see if they were right after voting
        </Text>
      </View>

      <Text style={[styles.correct, { color: colors.textMuted }]}>
        {`Correct answer: ${options[correctIndex] || '—'}`}
      </Text>
      <Text style={[styles.hint, bold, { color: colors.textMuted }]}>
        You can add only 1 Quiz per Story
      </Text>
    </StickerCreateShell>
  );
}

const styles = StyleSheet.create({
  previewSticker: { width: '100%', minWidth: 0, maxWidth: 260 },
  label: { fontSize: 15, fontWeight: '600' },
  input: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    fontSize: 17,
  },
  optionRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  optionInput: {
    flex: 1,
    minHeight: 46,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    fontSize: 17,
  },
  radio: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioDot: { width: 12, height: 12, borderRadius: 6 },
  noteRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  note: { flex: 1, fontSize: 14 },
  correct: { fontSize: 13 },
  hint: { fontSize: 13, fontWeight: '600' },
});
