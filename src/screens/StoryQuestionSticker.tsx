/**
 * Esogram STORY — QUESTION STICKER Page (new design, MAIN).
 *
 *   ┌──────────────────────────────────┐
 *   │ X       Your story ⌄      +👤 ⋮  │
 *   ├──────────────────────────────────┤
 *   │  ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐    │
 *   │  │        (camera)          │    │  EMPTY user photo placeholder
 *   │  │ USER PHOTO WILL GO HERE  │    │  + WHITE question card on top:
 *   │  │         - EMPTY -        │    │    ORANGE #F97316 header, white ?
 *   │  │  ┌────────────────────┐  │    │    circle, white prompt text,
 *   │  │  │ (?) Ask me anything│  │    │    light gray #F3F4F6 answer box
 *   │  │  │ [Type your answer ☺]│ │    │    "Type your answer..." + smiley
 *   │  │  └────────────────────┘  │    │
 *   │  └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘    │
 *   │ ┌──────────────────────────────┐ │
 *   │ │ (💬) [ Ask me a question... ]│ │  white input, #E5E7EB border,
 *   │ │ [          Done            ] │ │  orange icon; ORANGE #F97316 Done
 *   │ └──────────────────────────────┘ │
 *   └──────────────────────────────────┘
 *
 * No photo is hardcoded: the top box is empty unless the user's own photo URI
 * is passed. The preview updates live as you type. Done saves
 * questionSticker = { prompt, answers: [], x: 0.5, y: 0.4, style: 'orange' }
 * to the shared sticker draft and returns to the Story Editor. X cancels.
 */
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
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
const ORANGE = '#F97316';
const LIGHT_GRAY = '#F3F4F6';
const PLACEHOLDER_BG = '#F3F4F6';
const PLACEHOLDER_BORDER = '#C4C9D0';
const INPUT_BORDER = '#E5E7EB';

function uid() {
  return `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

export default function StoryQuestionSticker() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ photoUri?: string }>();
  const userSelectedPhoto = typeof params.photoUri === 'string' && params.photoUri ? params.photoUri : null;

  const [prompt, setPrompt] = useState('');
  const previewPrompt = prompt.trim() || 'Ask me anything...';

  const onClose = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/story/stickers' as never);
  };

  const onDone = () => {
    const value = prompt.trim() || 'Ask me anything...';
    addStoryStickerDraft({
      id: uid(),
      type: 'question',
      emoji: '💬',
      label: value,
      x: 0.5,
      y: 0.4,
      scale: 1,
      style: 'orange',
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
          accessibilityLabel="Close without adding question">
          <Ionicons name="close" size={28} color={BLACK} />
        </Pressable>
        <View style={styles.titleRow}>
          <Text style={styles.topTitle}>Your story</Text>
          <Ionicons name="chevron-down" size={20} color={BLACK} />
        </View>
        <View style={styles.topRight}>
          <Ionicons name="person-add-outline" size={24} color={BLACK} />
          <Ionicons name="ellipsis-horizontal" size={24} color={BLACK} />
        </View>
      </View>

      {/* Top: empty user photo placeholder + white question card */}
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

          {/* White question card on top, center */}
          <View style={styles.questionCard} pointerEvents="none">
            <View style={styles.questionHeader}>
              <View style={styles.questionHelp}>
                <Text style={styles.questionHelpText}>?</Text>
              </View>
              <Text style={styles.questionPrompt} numberOfLines={1}>
                {previewPrompt}
              </Text>
            </View>
            <View style={styles.questionBody}>
              <View style={styles.answerBox}>
                <Text style={styles.answerPlaceholder} numberOfLines={1}>
                  Type your answer...
                </Text>
                <Ionicons name="happy-outline" size={24} color="#9CA3AF" />
              </View>
            </View>
          </View>
        </View>
      </View>

      {/* Bottom sheet: input + Done */}
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 12 }]}>
        <View style={styles.inputRow}>
          <View style={styles.chatIcon}>
            <Ionicons name="chatbubble-ellipses" size={20} color={WHITE} />
          </View>
          <TextInput
            value={prompt}
            onChangeText={setPrompt}
            placeholder="Ask me a question..."
            placeholderTextColor={MUTED}
            style={styles.input}
            maxLength={80}
            autoFocus
            accessibilityLabel="Question prompt"
          />
        </View>

        <Pressable
          style={styles.doneButton}
          onPress={onDone}
          accessibilityRole="button"
          accessibilityLabel="Done, add question sticker">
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
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  topTitle: { color: BLACK, fontSize: 19, fontFamily: fonts2026.sansBold },
  topRight: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingRight: 4 },
  photoArea: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 12 },
  photoBox: {
    height: 320,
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
    marginTop: -110,
  },
  emptyPhotoText: {
    color: '#9CA3AF',
    fontSize: 15,
    lineHeight: 20,
    textAlign: 'center',
    letterSpacing: 0.3,
    fontFamily: fonts2026.sansMedium,
  },
  questionCard: {
    position: 'absolute',
    bottom: 30,
    width: '78%',
    maxWidth: 320,
    borderRadius: 16,
    backgroundColor: WHITE,
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  questionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: ORANGE,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  questionHelp: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: WHITE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  questionHelpText: { color: WHITE, fontSize: 14, fontFamily: fonts2026.sansBold },
  questionPrompt: {
    flex: 1,
    color: WHITE,
    fontSize: 17,
    fontFamily: fonts2026.sansBold,
  },
  questionBody: { padding: 12 },
  answerBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 46,
    borderRadius: 12,
    backgroundColor: LIGHT_GRAY,
    paddingHorizontal: 12,
  },
  answerPlaceholder: {
    flex: 1,
    color: '#6B7280',
    fontSize: 16,
    fontFamily: fonts2026.sans,
  },
  sheet: {
    flex: 1,
    backgroundColor: WHITE,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 16,
    paddingTop: 16,
    gap: 14,
    shadowColor: '#000000',
    shadowOpacity: 0.1,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: -4 },
    elevation: 10,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 52,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: INPUT_BORDER,
    backgroundColor: WHITE,
    paddingHorizontal: 12,
  },
  chatIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: ORANGE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    flex: 1,
    color: BLACK,
    fontSize: 17,
    fontFamily: fonts2026.sans,
    paddingVertical: 0,
  },
  doneButton: {
    height: 52,
    borderRadius: 26,
    backgroundColor: ORANGE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneButtonText: { color: WHITE, fontSize: 18, fontFamily: fonts2026.sansBold },
});
