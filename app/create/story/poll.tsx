/**
 * Create Poll sticker — /create/story/poll?uri=…&kind=…
 *
 * The story editor opens this screen when the Poll sticker is picked. Header:
 * back arrow, "Create Poll", blue "Done". The photo preview card shows the
 * sticker as the viewer will see it. Done writes the poll to the draft slot and
 * returns to the editor, which puts the sticker on the photo.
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
import { PollSticker } from '@/components/PollSticker';
import { BRAND_FONT, useBrandFont } from '@/lib/brandFont';
import { newStoryPoll, setPollDraft } from '@/lib/pollDraft';
import { useTheme } from '@/lib/theme';

export default function CreatePollStickerScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colors = useTheme();
  const brandFontReady = useBrandFont();
  const bold = brandFontReady ? { fontFamily: BRAND_FONT } : null;

  const params = useLocalSearchParams<{
    uri?: string;
    kind?: string;
    pollId?: string;
    question?: string;
    option1?: string;
    option2?: string;
  }>();
  const uri = typeof params.uri === 'string' ? params.uri : '';
  const window = useWindowDimensions();
  // A 9:16 card: the height follows the screen, the width follows the height.
  const previewHeight = Math.max(220, Math.min(420, window.height * 0.42));
  const previewWidth = previewHeight * (9 / 16);
  // The sticker keeps its shape inside the narrow card.
  const stickerScale = Math.max(0.5, Math.min(1, (previewWidth - 16) / 300));

  const [pollQuestion, setPollQuestion] = useState(
    typeof params.question === 'string' ? params.question : ''
  );
  const [option1, setOption1] = useState(
    typeof params.option1 === 'string' && params.option1 ? params.option1 : 'Yes'
  );
  const [option2, setOption2] = useState(
    typeof params.option2 === 'string' && params.option2 ? params.option2 : 'No'
  );

  const canSave = pollQuestion.trim().length > 0;

  const done = () => {
    if (!canSave) return;
    const poll = newStoryPoll(
      pollQuestion,
      option1,
      option2,
      typeof params.pollId === 'string' ? params.pollId : undefined
    );
    setPollDraft(uri, poll);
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
        <Text style={[styles.headerTitle, { color: colors.text }, bold]}>Create Poll</Text>
        <TouchableOpacity
          onPress={done}
          disabled={!canSave}
          style={styles.headerButton}
          accessibilityRole="button"
          accessibilityLabel="Done, add the poll to the story"
        >
          <Text
            style={[
              styles.headerDone,
              { color: canSave ? colors.accent : colors.textMuted },
              bold,
            ]}
          >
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
          {/* Story photo with the poll sticker on it. */}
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
            <View style={[styles.previewSticker, { transform: [{ scale: stickerScale }] }]} pointerEvents="none">
              <PollSticker
                question={pollQuestion || 'Ask a question…'}
                option1={option1}
                option2={option2}
                preview
              />
            </View>
          </View>

          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <TextInput
              value={pollQuestion}
              onChangeText={setPollQuestion}
              placeholder="Ask a question…"
              placeholderTextColor={colors.textMuted}
              style={[styles.questionInput, { color: colors.text, borderBottomColor: colors.border }]}
              maxLength={120}
              returnKeyType="next"
              accessibilityLabel="Poll question"
            />

            <View style={[styles.optionRow, { borderBottomColor: colors.border }]}>
              <View style={[styles.dot, { backgroundColor: colors.pollYes }]} />
              <TextInput
                value={option1}
                onChangeText={setOption1}
                placeholder="Yes"
                placeholderTextColor={colors.textMuted}
                style={[styles.optionInput, { color: colors.text }, bold]}
                maxLength={40}
                accessibilityLabel="First answer"
              />
            </View>

            <View style={[styles.optionRow, styles.optionRowLast]}>
              <View style={[styles.dot, { backgroundColor: colors.danger }]} />
              <TextInput
                value={option2}
                onChangeText={setOption2}
                placeholder="No"
                placeholderTextColor={colors.textMuted}
                style={[styles.optionInput, { color: colors.text }, bold]}
                maxLength={40}
                accessibilityLabel="Second answer"
              />
            </View>
          </View>

          <Text style={[styles.note, { color: colors.textMuted }]}>
            Votes are anonymous to viewers, only you see who voted
          </Text>
          <Text style={[styles.noteSmall, { color: colors.textMuted }]}>
            Poll ends when Story expires in 24h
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
  headerButton: {
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: '700',
  },
  headerDone: {
    fontSize: 16,
    fontWeight: '700',
  },
  content: {
    padding: 16,
    gap: 16,
  },
  preview: {
    borderRadius: 16,
    overflow: 'hidden',
    alignSelf: 'center',
    justifyContent: 'flex-end',
  },
  previewImage: {
    ...StyleSheet.absoluteFillObject,
    width: undefined,
    height: undefined,
  },
  previewEmpty: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewSticker: {
    alignSelf: 'center',
    marginBottom: 18,
  },
  card: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
  },
  questionInput: {
    minHeight: 56,
    fontSize: 17,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 56,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  optionRowLast: { borderBottomWidth: 0 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  optionInput: { flex: 1, fontSize: 18, minHeight: 48 },
  note: { fontSize: 14, lineHeight: 19 },
  noteSmall: { fontSize: 13 },
});
