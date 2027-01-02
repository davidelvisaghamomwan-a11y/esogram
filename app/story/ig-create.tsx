/**
 * /story/ig-create — make a new story (branch: new-instagram-design).
 * Photo from the library with a caption, or a text story on a colour.
 * Audience: Everyone or Close friends. Shares through the story store.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { canShare, draftToStoryInput, TEXT_BACKGROUNDS, type ComposerDraft } from '@/components/igstory/storyComposer';
import { useTheme } from '@/lib/theme';
import { useStoryStore } from '@/store/storyStore';

const TOUCH_TARGET = 48;

export default function InstagramStoryCreateRoute() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const addStory = useStoryStore((state) => state.addStory);
  const [draft, setDraft] = useState<ComposerDraft | null>(null);
  const [sharing, setSharing] = useState(false);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/home' as never));

  const pickPhoto = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Photos', 'Allow photo access to make a story from your library.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85 });
    if (result.canceled || !result.assets[0]) return;
    setDraft({ mode: 'photo', imageUri: result.assets[0].uri, text: '', audience: draft?.audience ?? 'everyone' });
  };

  const startText = () => {
    setDraft({ mode: 'text', text: '', background: TEXT_BACKGROUNDS[0], audience: draft?.audience ?? 'everyone' });
  };

  const setAudience = (audience: 'everyone' | 'close_friends') => {
    setDraft((current) => (current ? { ...current, audience } : current));
  };

  const share = async () => {
    if (!draft || !canShare(draft) || sharing) return;
    setSharing(true);
    const result = await addStory(draftToStoryInput(draft));
    setSharing(false);
    if (result.status === 'failed') {
      Alert.alert('Story', result.message);
      return;
    }
    close();
  };

  return (
    <View style={[styles.root, { backgroundColor: theme.background, paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={close} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Close">
          <Ionicons name="close" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>New story</Text>
        <Pressable
          onPress={share}
          disabled={!canShare(draft) || sharing}
          style={[styles.shareButton, { opacity: canShare(draft) && !sharing ? 1 : 0.4, backgroundColor: theme.accent }]}
          accessibilityRole="button"
          accessibilityLabel="Share story"
        >
          <Text style={[styles.shareText, { color: theme.onAccent }]}>{sharing ? 'Sharing…' : 'Share'}</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}>
        {draft === null ? (
          <View style={styles.choices}>
            <Pressable onPress={pickPhoto} style={[styles.choice, { backgroundColor: theme.surface, borderColor: theme.border }]} accessibilityRole="button">
              <Ionicons name="image-outline" size={28} color={theme.text} />
              <Text style={[styles.choiceText, { color: theme.text }]}>Photo from library</Text>
            </Pressable>
            <Pressable onPress={startText} style={[styles.choice, { backgroundColor: theme.surface, borderColor: theme.border }]} accessibilityRole="button">
              <Ionicons name="text-outline" size={28} color={theme.text} />
              <Text style={[styles.choiceText, { color: theme.text }]}>Text story</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <View style={styles.previewWrap}>
              <View style={[styles.preview, draft.mode === 'text' ? { backgroundColor: draft.background } : { backgroundColor: '#000000' }]}>
                {draft.mode === 'photo' ? (
                  <Image source={{ uri: draft.imageUri }} style={StyleSheet.absoluteFill} contentFit="cover" />
                ) : null}
                <TextInput
                  value={draft.text}
                  onChangeText={(text) => setDraft((current) => (current ? { ...current, text } : current))}
                  placeholder={draft.mode === 'text' ? 'Type something…' : 'Add a caption'}
                  placeholderTextColor="rgba(255,255,255,0.7)"
                  multiline
                  maxLength={240}
                  style={[styles.previewText, draft.mode === 'text' ? styles.previewTextBig : null]}
                />
              </View>
            </View>

            {draft.mode === 'text' ? (
              <View style={styles.swatches}>
                {TEXT_BACKGROUNDS.map((colour) => (
                  <Pressable
                    key={colour}
                    onPress={() => setDraft((current) => (current && current.mode === 'text' ? { ...current, background: colour } : current))}
                    style={[styles.swatch, { backgroundColor: colour, borderColor: draft.background === colour ? theme.text : 'transparent' }]}
                    accessibilityRole="button"
                    accessibilityLabel={`Background ${colour}`}
                  />
                ))}
              </View>
            ) : (
              <Pressable onPress={pickPhoto} style={styles.changePhoto} accessibilityRole="button">
                <Text style={[styles.changePhotoText, { color: theme.accent }]}>Choose another photo</Text>
              </Pressable>
            )}

            <Text style={[styles.label, { color: theme.textMuted }]}>Share with</Text>
            <View style={styles.audience}>
              <AudienceChip label="Everyone" active={draft.audience === 'everyone'} onPress={() => setAudience('everyone')} theme={theme} />
              <AudienceChip label="Close friends" active={draft.audience === 'close_friends'} onPress={() => setAudience('close_friends')} theme={theme} />
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

function AudienceChip({ label, active, onPress, theme }: { label: string; active: boolean; onPress: () => void; theme: ReturnType<typeof useTheme> }) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.chip, { borderColor: active ? theme.accent : theme.border, backgroundColor: active ? theme.accentSoft : theme.surface }]}
      accessibilityRole="button"
    >
      <Text style={[styles.chipText, { color: theme.text }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, gap: 8, minHeight: TOUCH_TARGET },
  iconButton: { width: TOUCH_TARGET, height: TOUCH_TARGET, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 17, fontWeight: '700' },
  shareButton: { minHeight: TOUCH_TARGET, paddingHorizontal: 16, borderRadius: 24, justifyContent: 'center' },
  shareText: { fontWeight: '700', fontSize: 15 },
  choices: { padding: 16, gap: 12 },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: TOUCH_TARGET + 16, paddingHorizontal: 16, borderRadius: 16, borderWidth: 1 },
  choiceText: { fontSize: 16, fontWeight: '600' },
  previewWrap: { padding: 16, alignItems: 'center' },
  preview: { width: '70%', aspectRatio: 9 / 16, borderRadius: 16, overflow: 'hidden', justifyContent: 'center', padding: 16 },
  previewText: { color: '#FFFFFF', fontSize: 16, textAlign: 'center', fontWeight: '600' },
  previewTextBig: { fontSize: 26, fontWeight: '700' },
  swatches: { flexDirection: 'row', justifyContent: 'center', gap: 12, paddingVertical: 8 },
  swatch: { width: TOUCH_TARGET - 8, height: TOUCH_TARGET - 8, borderRadius: (TOUCH_TARGET - 8) / 2, borderWidth: 3 },
  changePhoto: { minHeight: TOUCH_TARGET, alignItems: 'center', justifyContent: 'center' },
  changePhotoText: { fontWeight: '600', fontSize: 15 },
  label: { paddingHorizontal: 16, marginTop: 16, fontSize: 13 },
  audience: { flexDirection: 'row', gap: 8, padding: 16 },
  chip: { minHeight: TOUCH_TARGET, paddingHorizontal: 16, borderRadius: 24, borderWidth: 1, justifyContent: 'center' },
  chipText: { fontWeight: '600', fontSize: 14 },
});
