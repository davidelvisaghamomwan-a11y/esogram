/**
 * Esogram STORY — POLL STICKER Page (new design, MAIN).
 *
 *   ┌──────────────────────────────────┐
 *   │ X         New post        ☺ ⋮    │
 *   ├──────────────────────────────────┤
 *   │  ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐    │
 *   │  │        (camera)          │    │  EMPTY user photo placeholder
 *   │  │ USER PHOTO WILL GO HERE  │    │  + WHITE poll card on top:
 *   │  │         - EMPTY -        │    │    GREEN #22C55E header, bar chart
 *   │  │  ┌────────────────────┐  │    │    icon, black question text,
 *   │  │  │ ▮ Ask a question…  │  │    │    GREEN option 1, gray option 2
 *   │  │  │ [     Yes     ]    │  │    │
 *   │  │  │ [     No      ]    │  │    │
 *   │  │  └────────────────────┘  │    │
 *   │  └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘    │
 *   │ ┌──────────────────────────────┐ │
 *   │ │ Question  [ Ask a question… ]│ │  white inputs, #E5E7EB border
 *   │ │ Option 1  [ Yes            ] │ │
 *   │ │ Option 2  [ No             ] │ │
 *   │ │ [          Done            ] │ │  GREEN #22C55E, white text
 *   │ └──────────────────────────────┘ │
 *   └──────────────────────────────────┘
 *
 * No photo is hardcoded: the top box is empty unless the user's own photo URI
 * is passed. The preview card updates live as you type. Done saves
 * pollSticker = { question, option1, option2, votes1: 0, votes2: 0,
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
const GREEN = '#22C55E';
const LIGHT_GRAY = '#F3F4F6';
const PLACEHOLDER_BG = '#F3F4F6';
const PLACEHOLDER_BORDER = '#C4C9D0';
const INPUT_BORDER = '#E5E7EB';

function uid() {
  return `poll-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

export default function StoryPollSticker() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ photoUri?: string }>();
  const userSelectedPhoto = typeof params.photoUri === 'string' && params.photoUri ? params.photoUri : null;

  const [question, setQuestion] = useState('');
  const [option1, setOption1] = useState('Yes');
  const [option2, setOption2] = useState('No');

  const previewQuestion = question.trim() || 'Ask a question...';
  const previewOption1 = option1.trim() || 'Yes';
  const previewOption2 = option2.trim() || 'No';

  const onClose = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/story/stickers' as never);
  };

  const onDone = () => {
    const q = question.trim() || 'Ask a question...';
    const a = option1.trim() || 'Yes';
    const b = option2.trim() || 'No';
    addStoryStickerDraft({
      id: uid(),
      type: 'poll',
      emoji: '📊',
      label: q,
      x: 0.5,
      y: 0.4,
      scale: 1,
      question: q,
      option1: a,
      option2: b,
      votes1: 0,
      votes2: 0,
    });
    if (router.canGoBack()) router.back();
    else router.replace('/story/editor' as never);
  };

  return (
    <KeyboardAvoidingView
      style={[styles.root, { paddingTop: insets.top }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {/* Top bar: X, New post, icons */}
      <View style={styles.topBar}>
        <Pressable
          style={styles.topBtn}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close without adding poll">
          <Ionicons name="close" size={28} color={BLACK} />
        </Pressable>
        <Text style={styles.topTitle}>New post</Text>
        <View style={styles.topRight}>
          <Ionicons name="happy-outline" size={24} color={BLACK} />
          <Ionicons name="ellipsis-vertical" size={22} color={BLACK} />
        </View>
      </View>

      {/* Top: empty user photo placeholder + white poll card */}
      <View style={styles.photoArea}>
        <View style={styles.photoBox}>
          {userSelectedPhoto ? (
            <Image source={{ uri: userSelectedPhoto }} style={styles.userPhoto} resizeMode="cover" />
          ) : (
            <View style={styles.emptyPhoto} pointerEvents="none">
              <Ionicons name="camera-outline" size={60} color="#AEB4BD" />
              <Text style={styles.emptyPhotoText}>{'USER PHOTO\nWILL GO HERE -\nEMPTY'}</Text>
            </View>
          )}

          {/* White poll card on top, center */}
          <View style={styles.pollCard} pointerEvents="none">
            <View style={styles.pollHeader}>
              <Ionicons name="bar-chart" size={22} color={WHITE} />
              <Text style={styles.pollQuestion} numberOfLines={1}>
                {previewQuestion}
              </Text>
            </View>
            <View style={styles.pollBody}>
              <View style={styles.pollOption1}>
                <Text style={styles.pollOption1Text} numberOfLines={1}>
                  {previewOption1}
                </Text>
              </View>
              <View style={styles.pollOption2}>
                <Text style={styles.pollOption2Text} numberOfLines={1}>
                  {previewOption2}
                </Text>
              </View>
            </View>
          </View>
        </View>
      </View>

      {/* Bottom sheet: inputs + Done */}
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 12 }]}>
        <View style={styles.handle} />
        <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <Text style={styles.fieldLabel}>Question</Text>
          <View style={styles.fieldRow}>
            <View style={[styles.fieldIcon, { backgroundColor: '#E8F9EE' }]}>
              <Ionicons name="bar-chart" size={18} color={GREEN} />
            </View>
            <View style={styles.inputWrap}>
              <TextInput
                value={question}
                onChangeText={setQuestion}
                placeholder="Ask a question..."
                placeholderTextColor={MUTED}
                style={styles.input}
                maxLength={80}
                accessibilityLabel="Poll question"
              />
              {question ? (
                <Pressable onPress={() => setQuestion('')} accessibilityRole="button" accessibilityLabel="Clear question">
                  <Ionicons name="close-circle" size={20} color="#C4C9D0" />
                </Pressable>
              ) : null}
            </View>
          </View>

          <Text style={styles.fieldLabel}>Option 1</Text>
          <View style={styles.fieldRow}>
            <View style={[styles.fieldIcon, { backgroundColor: GREEN }]}>
              <Ionicons name="checkmark" size={18} color={WHITE} />
            </View>
            <View style={styles.inputWrap}>
              <TextInput
                value={option1}
                onChangeText={setOption1}
                placeholder="Yes"
                placeholderTextColor={MUTED}
                style={styles.input}
                maxLength={30}
                accessibilityLabel="Poll option 1"
              />
              {option1 ? (
                <Pressable onPress={() => setOption1('')} accessibilityRole="button" accessibilityLabel="Clear option 1">
                  <Ionicons name="close-circle" size={20} color="#C4C9D0" />
                </Pressable>
              ) : null}
            </View>
          </View>

          <Text style={styles.fieldLabel}>Option 2</Text>
          <View style={styles.fieldRow}>
            <View style={[styles.fieldIcon, { backgroundColor: '#D1D5DB' }]}>
              <Ionicons name="remove" size={18} color={WHITE} />
            </View>
            <View style={styles.inputWrap}>
              <TextInput
                value={option2}
                onChangeText={setOption2}
                placeholder="No"
                placeholderTextColor={MUTED}
                style={styles.input}
                maxLength={30}
                accessibilityLabel="Poll option 2"
              />
              {option2 ? (
                <Pressable onPress={() => setOption2('')} accessibilityRole="button" accessibilityLabel="Clear option 2">
                  <Ionicons name="close-circle" size={20} color="#C4C9D0" />
                </Pressable>
              ) : null}
            </View>
          </View>
        </ScrollView>

        <Pressable
          style={styles.doneButton}
          onPress={onDone}
          accessibilityRole="button"
          accessibilityLabel="Done, add poll sticker">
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
  topRight: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingRight: 6 },
  photoArea: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 12 },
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
    marginTop: -70,
  },
  emptyPhotoText: {
    color: '#9CA3AF',
    fontSize: 15,
    lineHeight: 20,
    textAlign: 'center',
    letterSpacing: 0.3,
    fontFamily: fonts2026.sansMedium,
  },
  pollCard: {
    position: 'absolute',
    bottom: 26,
    width: '72%',
    maxWidth: 300,
    borderRadius: 16,
    backgroundColor: WHITE,
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  pollHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: GREEN,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  pollQuestion: {
    flex: 1,
    color: BLACK,
    fontSize: 16,
    fontFamily: fonts2026.sansMedium,
  },
  pollBody: { padding: 12, gap: 8 },
  pollOption1: {
    height: 40,
    borderRadius: 10,
    backgroundColor: GREEN,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  pollOption1Text: { color: WHITE, fontSize: 16, fontFamily: fonts2026.sansBold },
  pollOption2: {
    height: 40,
    borderRadius: 10,
    backgroundColor: LIGHT_GRAY,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  pollOption2Text: { color: BLACK, fontSize: 16, fontFamily: fonts2026.sansBold },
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
    marginBottom: 8,
  },
  fieldLabel: { color: BLACK, fontSize: 14, marginTop: 8, marginBottom: 6, fontFamily: fonts2026.sansMedium },
  fieldRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 6 },
  fieldIcon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: INPUT_BORDER,
    backgroundColor: WHITE,
    paddingHorizontal: 12,
  },
  input: {
    flex: 1,
    color: BLACK,
    fontSize: 16,
    fontFamily: fonts2026.sans,
    paddingVertical: 0,
  },
  doneButton: {
    height: 52,
    borderRadius: 12,
    backgroundColor: GREEN,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
  },
  doneButtonText: { color: WHITE, fontSize: 18, fontFamily: fonts2026.sansBold },
});
