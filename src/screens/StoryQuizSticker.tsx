/**
 * Esogram STORY — QUIZ STICKER Page (new design, MAIN).
 *
 *   ┌──────────────────────────────────┐
 *   │ X        Your story        ⌄ ⋮   │
 *   ├──────────────────────────────────┤
 *   │  ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐    │
 *   │  │        (camera)          │    │  EMPTY user photo placeholder
 *   │  │ USER PHOTO WILL GO HERE  │    │  + WHITE quiz card on top:
 *   │  │         - EMPTY -        │    │    YELLOW #FACC15 header, black
 *   │  │  ┌────────────────────┐  │    │    question + black ? circle,
 *   │  │  │ Ask a question… (?)│  │    │    A yellow, B pink, C sky blue,
 *   │  │  │ (A) Option A    ✓  │  │    │    D purple circles; correct = green
 *   │  │  │ (B) Option B    ✕  │  │    │    check, others = gray X
 *   │  │  │ (C) Option C    ✕  │  │    │
 *   │  │  │ (D) Option D    ✕  │  │    │
 *   │  │  └────────────────────┘  │    │
 *   │  └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘    │
 *   │ ┌──────────────────────────────┐ │
 *   │ │ Question [ Ask a question… ] │ │  white inputs, #E5E7EB border
 *   │ │ Option A [ Option A     ✓ ]  │ │  colored circles, tap right to
 *   │ │ Option B [ Option B     ✕ ]  │ │  mark the ONE correct answer
 *   │ │ Option C [ Option C     ✕ ]  │ │
 *   │ │ Option D [ Option D     ✕ ]  │ │
 *   │ │ [          Done            ] │ │  YELLOW #FACC15, black text
 *   │ └──────────────────────────────┘ │
 *   └──────────────────────────────────┘
 *
 * No photo is hardcoded: the top box is empty unless the user's own photo URI
 * is passed. The preview updates live as you type. Done saves
 * quizSticker = { question, options: [A, B, C, D], correctIndex,
 * x: 0.5, y: 0.4 } to the shared sticker draft and returns to the Story
 * Editor. X cancels.
 */
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import {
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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { addStoryStickerDraft } from '../navigation/storyStickerDraft';
import { fonts2026 } from '../theme/fonts2026';

const WHITE = '#FFFFFF';
const BLACK = '#111111';
const MUTED = '#6B7280';
const YELLOW = '#FACC15';
const GREEN = '#22C55E';
const PLACEHOLDER_BG = '#F3F4F6';
const PLACEHOLDER_BORDER = '#C4C9D0';
const INPUT_BORDER = '#E5E7EB';

const LETTERS = ['A', 'B', 'C', 'D'] as const;
const LETTER_COLORS = ['#FACC15', '#F9A8D4', '#7DD3FC', '#C4B5FD'] as const;

function uid() {
  return `quiz-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

export default function StoryQuizSticker() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ photoUri?: string }>();
  const userSelectedPhoto = typeof params.photoUri === 'string' && params.photoUri ? params.photoUri : null;

  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState<string[]>(['', '', '', '']);
  const [correctIndex, setCorrectIndex] = useState(0);

  const previewQuestion = question.trim() || 'Ask a question...';
  const previewOptions = options.map((value, index) => value.trim() || `Option ${LETTERS[index]}`);

  const setOption = (index: number, value: string) => {
    setOptions((prev) => prev.map((item, i) => (i === index ? value : item)));
  };

  const onClose = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/story/stickers' as never);
  };

  const onDone = () => {
    const q = question.trim() || 'Ask a question...';
    const finalOptions = options.map((value, index) => value.trim() || `Option ${LETTERS[index]}`);
    addStoryStickerDraft({
      id: uid(),
      type: 'quiz',
      emoji: '❓',
      label: q,
      x: 0.5,
      y: 0.4,
      scale: 1,
      question: q,
      options: finalOptions,
      correctIndex,
    });
    if (router.canGoBack()) router.back();
    else router.replace('/story/editor' as never);
  };

  return (
    <KeyboardAvoidingView
      style={[styles.root, { paddingTop: insets.top }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {/* Top bar: X, Your story, icons */}
      <View style={styles.topBar}>
        <Pressable
          style={styles.topBtn}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close without adding quiz">
          <Ionicons name="close" size={28} color={BLACK} />
        </Pressable>
        <Text style={styles.topTitle}>Your story</Text>
        <View style={styles.topRight}>
          <Ionicons name="chevron-down" size={24} color={BLACK} />
          <Ionicons name="ellipsis-horizontal" size={24} color={BLACK} />
        </View>
      </View>

      {/* Top: empty user photo placeholder + white quiz card */}
      <View style={styles.photoArea}>
        <View style={styles.photoBox}>
          {userSelectedPhoto ? (
            <Image source={{ uri: userSelectedPhoto }} style={styles.userPhoto} resizeMode="cover" />
          ) : (
            <View style={styles.emptyPhoto} pointerEvents="none">
              <Ionicons name="camera-outline" size={60} color="#AEB4BD" />
              <Text style={styles.emptyPhotoText}>{'USER PHOTO\nWILL GO HERE - EMPTY'}</Text>
            </View>
          )}

          {/* White quiz card on top, center */}
          <View style={styles.quizCard} pointerEvents="none">
            <View style={styles.quizHeader}>
              <Text style={styles.quizQuestion} numberOfLines={1}>
                {previewQuestion}
              </Text>
              <View style={styles.quizHelp}>
                <Text style={styles.quizHelpText}>?</Text>
              </View>
            </View>
            <View style={styles.quizBody}>
              {LETTERS.map((letter, index) => {
                const correct = correctIndex === index;
                return (
                  <View key={letter} style={styles.quizRow}>
                    <View style={[styles.quizLetter, { backgroundColor: LETTER_COLORS[index] }]}>
                      <Text style={styles.quizLetterText}>{letter}</Text>
                    </View>
                    <Text style={styles.quizOptionText} numberOfLines={1}>
                      {previewOptions[index]}
                    </Text>
                    {correct ? (
                      <View style={styles.quizCheck}>
                        <Ionicons name="checkmark" size={14} color={WHITE} />
                      </View>
                    ) : (
                      <View style={styles.quizX}>
                        <Ionicons name="close" size={12} color="#9CA3AF" />
                      </View>
                    )}
                  </View>
                );
              })}
            </View>
          </View>
        </View>
      </View>

      {/* Bottom sheet: inputs + Done */}
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 12 }]}>
        <View style={styles.handle} />
        <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <Text style={styles.fieldLabel}>Question</Text>
          <View style={styles.inputWrap}>
            <View style={styles.questionIcon}>
              <Text style={styles.questionIconText}>?</Text>
            </View>
            <TextInput
              value={question}
              onChangeText={setQuestion}
              placeholder="Ask a question..."
              placeholderTextColor={MUTED}
              style={styles.input}
              maxLength={75}
              accessibilityLabel="Quiz question"
            />
            <Text style={styles.counter}>{question.length}/75</Text>
          </View>

          {LETTERS.map((letter, index) => {
            const correct = correctIndex === index;
            return (
              <View key={letter}>
                <Text style={styles.fieldLabel}>Option {letter}</Text>
                <View style={styles.inputWrap}>
                  <View style={[styles.letterCircle, { backgroundColor: LETTER_COLORS[index] }]}>
                    <Text style={styles.letterCircleText}>{letter}</Text>
                  </View>
                  <TextInput
                    value={options[index]}
                    onChangeText={(value) => setOption(index, value)}
                    placeholder={`Option ${letter}`}
                    placeholderTextColor={MUTED}
                    style={styles.input}
                    maxLength={40}
                    accessibilityLabel={`Quiz option ${letter}`}
                  />
                  <Pressable
                    style={styles.markBtn}
                    onPress={() => setCorrectIndex(index)}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityState={{ selected: correct }}
                    accessibilityLabel={
                      correct ? `Option ${letter} is the correct answer` : `Mark option ${letter} as correct`
                    }>
                    {correct ? (
                      <Ionicons name="checkmark" size={22} color={GREEN} />
                    ) : (
                      <View style={styles.markX}>
                        <Ionicons name="close" size={14} color="#9CA3AF" />
                      </View>
                    )}
                  </Pressable>
                </View>
              </View>
            );
          })}
        </ScrollView>

        <Pressable
          style={styles.doneButton}
          onPress={onDone}
          accessibilityRole="button"
          accessibilityLabel="Done, add quiz sticker">
          <Text style={styles.doneButtonText}>Done</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: WHITE },
  topBar: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
  },
  topBtn: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  topTitle: { color: BLACK, fontSize: 19, fontFamily: fonts2026.sansBold },
  topRight: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingRight: 4 },
  photoArea: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 10 },
  photoBox: {
    height: 300,
    borderRadius: 20,
    backgroundColor: PLACEHOLDER_BG,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: PLACEHOLDER_BORDER,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  userPhoto: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  emptyPhoto: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 20,
    marginTop: -100,
  },
  emptyPhotoText: {
    color: '#9CA3AF',
    fontSize: 15,
    lineHeight: 20,
    textAlign: 'center',
    letterSpacing: 0.3,
    fontFamily: fonts2026.sansMedium,
  },
  quizCard: {
    position: 'absolute',
    bottom: 18,
    width: '68%',
    maxWidth: 290,
    borderRadius: 16,
    backgroundColor: WHITE,
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  quizHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: YELLOW,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  quizQuestion: {
    flex: 1,
    color: BLACK,
    fontSize: 14,
    fontFamily: fonts2026.sansBold,
  },
  quizHelp: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: BLACK,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quizHelpText: { color: BLACK, fontSize: 13, fontFamily: fonts2026.sansBold },
  quizBody: { padding: 10, gap: 6 },
  quizRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: INPUT_BORDER,
    paddingHorizontal: 6,
  },
  quizLetter: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quizLetterText: { color: BLACK, fontSize: 12, fontFamily: fonts2026.sansBold },
  quizOptionText: { flex: 1, color: '#4B5563', fontSize: 12, fontFamily: fonts2026.sans },
  quizCheck: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: GREEN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quizX: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#D1D5DB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheet: {
    flex: 1,
    backgroundColor: WHITE,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 16,
    paddingTop: 8,
    shadowColor: '#000000',
    shadowOpacity: 0.1,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: -4 },
    elevation: 10,
  },
  handle: {
    alignSelf: 'center',
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#D1D5DB',
    marginBottom: 6,
  },
  fieldLabel: { color: '#4B5563', fontSize: 13, marginTop: 6, marginBottom: 4, fontFamily: fonts2026.sans },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: INPUT_BORDER,
    backgroundColor: WHITE,
    paddingHorizontal: 10,
  },
  questionIcon: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: YELLOW,
    alignItems: 'center',
    justifyContent: 'center',
  },
  questionIconText: { color: BLACK, fontSize: 15, fontFamily: fonts2026.sansBold },
  letterCircle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  letterCircleText: { color: BLACK, fontSize: 14, fontFamily: fonts2026.sansBold },
  input: {
    flex: 1,
    color: BLACK,
    fontSize: 16,
    fontFamily: fonts2026.sans,
    paddingVertical: 0,
  },
  counter: { color: MUTED, fontSize: 12, fontFamily: fonts2026.sans },
  markBtn: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center' },
  markX: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: '#D1D5DB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneButton: {
    height: 52,
    borderRadius: 12,
    backgroundColor: YELLOW,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  doneButtonText: { color: BLACK, fontSize: 18, fontFamily: fonts2026.sansBold },
});
