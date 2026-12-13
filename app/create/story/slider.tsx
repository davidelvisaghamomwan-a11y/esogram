/**
 * Create Emoji Slider sticker — /create/story/slider?uri=…&kind=…
 *
 * The question and the emoji are chosen here. The preview shows the slider
 * with the emoji on the thumb, as the story will show it.
 */
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { EmojiSliderSticker } from '@/components/EmojiSliderSticker';
import { StickerCreateShell } from '@/components/story/StickerCreateShell';
import { BRAND_FONT, useBrandFont } from '@/lib/brandFont';
import { SLIDER_EMOJIS, newStorySlider, setSliderDraft } from '@/lib/stickerDrafts';
import { useTheme } from '@/lib/theme';

export default function CreateEmojiSliderScreen() {
  const router = useRouter();
  const colors = useTheme();
  const brandFontReady = useBrandFont();
  const bold = brandFontReady ? { fontFamily: BRAND_FONT } : null;
  const params = useLocalSearchParams<{ uri?: string; kind?: string }>();
  const uri = typeof params.uri === 'string' ? params.uri : '';

  const [sliderQuestion, setSliderQuestion] = useState('How do you like this');
  const [selectedEmoji, setSelectedEmoji] = useState('😍');

  const canSave = sliderQuestion.trim().length > 0;

  const done = () => {
    if (!canSave) return;
    setSliderDraft(uri, newStorySlider(sliderQuestion, selectedEmoji));
    if (router.canGoBack()) router.back();
    else router.replace('/story/editor');
  };

  return (
    <StickerCreateShell
      title="Create Emoji Slider"
      uri={uri}
      canSave={canSave}
      onDone={done}
      preview={
        <EmojiSliderSticker
          question={sliderQuestion || 'How do you like this'}
          emoji={selectedEmoji}
          preview
          compact
          style={styles.previewSticker}
        />
      }
    >
      <Text style={[styles.label, { color: colors.text }]}>Question</Text>
      <TextInput
        value={sliderQuestion}
        onChangeText={setSliderQuestion}
        placeholder="How do you like this"
        placeholderTextColor={colors.textMuted}
        style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.input }]}
        maxLength={80}
        accessibilityLabel="Emoji slider question"
      />

      <Text style={[styles.label, { color: colors.text }]}>Emoji</Text>
      <View style={styles.emojiRow}>
        {SLIDER_EMOJIS.map((emoji) => {
          const active = emoji === selectedEmoji;
          return (
            <TouchableOpacity
              key={`emoji-${emoji}`}
              onPress={() => setSelectedEmoji(emoji)}
              style={[
                styles.emojiButton,
                {
                  borderColor: active ? colors.accent : colors.border,
                  backgroundColor: active ? colors.surface : 'transparent',
                },
              ]}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`Use ${emoji} as the slider emoji`}
            >
              <Text style={styles.emoji}>{emoji}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <Text style={[styles.note, { color: colors.textMuted }]}>
        Viewers drag the emoji to answer, and only you see who answered
      </Text>
      <Text style={[styles.hint, bold, { color: colors.textMuted }]}>You can add only 1 Emoji Slider per Story</Text>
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
  emojiRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  emojiButton: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emoji: { fontSize: 24 },
  note: { fontSize: 14 },
  hint: { fontSize: 13, fontWeight: '600' },
});
