/**
 * /story/ig-create — make a new story (branch: new-instagram-design), laid out
 * like Instagram's story camera/editor:
 *  1. "Add to story": a Recents grid of your photos, a Text tile, and a Library button.
 *  2. Editor: full-height preview, caption or text, background swatches for text,
 *     a top bar (back, Aa to edit text), and a bottom bar with "Your story",
 *     a green "Close friends" pill, and a round send arrow.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import * as MediaLibrary from 'expo-media-library';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { canShare, draftToStoryInput, TEXT_BACKGROUNDS, type ComposerDraft } from '@/components/igstory/storyComposer';
import { useTheme } from '@/lib/theme';
import { useStoryStore } from '@/store/storyStore';

const TOUCH_TARGET = 48;
const GRID_COLUMNS = 3;
const CLOSE_FRIENDS_GREEN = '#22C55E';

type Audience = 'everyone' | 'close_friends';
type Recent = { id: string; uri: string };

export default function InstagramStoryCreateRoute() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const addStory = useStoryStore((state) => state.addStory);
  const [draft, setDraft] = useState<ComposerDraft | null>(null);
  const [sharing, setSharing] = useState(false);
  const [recents, setRecents] = useState<Recent[]>([]);
  const [editingText, setEditingText] = useState(false);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/home' as never));

  // Recents: the newest photos on the device, once permission is granted.
  useEffect(() => {
    let alive = true;
    (async () => {
      const permission = await MediaLibrary.requestPermissionsAsync();
      if (!permission.granted) return;
      const page = await MediaLibrary.getAssetsAsync({
        first: 18,
        mediaType: MediaLibrary.MediaType.photo,
        sortBy: [MediaLibrary.SortBy.creationTime],
      });
      if (alive) setRecents(page.assets.map((asset) => ({ id: asset.id, uri: asset.uri })));
    })().catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const startPhoto = (uri: string, audience: Audience = 'everyone') => {
    setDraft({ mode: 'photo', imageUri: uri, text: '', audience });
  };

  const startText = () => {
    setDraft({ mode: 'text', text: '', background: TEXT_BACKGROUNDS[0], audience: 'everyone' });
    setEditingText(true);
  };

  const libraryPick = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85 });
    if (!result.canceled && result.assets[0]) startPhoto(result.assets[0].uri);
  };

  const share = async (audience: Audience) => {
    if (!draft || !canShare(draft) || sharing) return;
    setSharing(true);
    const result = await addStory(draftToStoryInput({ ...draft, audience }));
    setSharing(false);
    if (result.status === 'failed') {
      Alert.alert('Story', result.message);
      return;
    }
    close();
  };

  if (draft === null) {
    return (
      <View style={[styles.root, { backgroundColor: theme.background, paddingTop: insets.top }]}>
        <View style={styles.topBar}>
          <Pressable onPress={close} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Close">
            <Ionicons name="close" size={26} color={theme.text} />
          </Pressable>
          <Text style={[styles.title, { color: theme.text }]}>Add to story</Text>
          <Pressable onPress={libraryPick} style={styles.libraryButton} accessibilityRole="button" accessibilityLabel="Choose from library">
            <Text style={[styles.libraryText, { color: theme.accent }]}>Library</Text>
          </Pressable>
        </View>
        <FlatList
          data={[{ id: 'text' } as const, ...recents]}
          numColumns={GRID_COLUMNS}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}
          renderItem={({ item }) =>
            item.id === 'text' ? (
              <Pressable onPress={startText} style={[styles.tile, { backgroundColor: theme.surfaceAlt }]} accessibilityRole="button" accessibilityLabel="Text story">
                <Ionicons name="text" size={28} color={theme.text} />
                <Text style={[styles.tileLabel, { color: theme.text }]}>Text</Text>
              </Pressable>
            ) : (
              <Pressable onPress={() => startPhoto((item as Recent).uri)} style={styles.tile} accessibilityRole="button" accessibilityLabel="Photo">
                <Image source={{ uri: (item as Recent).uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
              </Pressable>
            )
          }
        />
      </View>
    );
  }

  const isText = draft.mode === 'text';
  const selected = draft.audience;
  const ready = canShare(draft) && !sharing;

  return (
    <View style={[styles.root, { backgroundColor: '#000000', paddingTop: insets.top }]}>
      {/* Editor top bar: back to the picker, then the text tool. */}
      <View style={styles.editorTop}>
        <Pressable onPress={() => setDraft(null)} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Back to picker">
          <Ionicons name="chevron-back" size={28} color="#FFFFFF" />
        </Pressable>
        <View style={{ flex: 1 }} />
        <Pressable onPress={() => setEditingText((value) => !value)} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Text">
          <Text style={styles.aa}>Aa</Text>
        </Pressable>
      </View>

      <View style={styles.previewWrap}>
        <View style={[styles.preview, isText ? { backgroundColor: draft.background } : null]}>
          {draft.mode === 'photo' ? <Image source={{ uri: draft.imageUri }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
          <TextInput
            value={draft.text}
            onChangeText={(text) => setDraft((current) => (current ? { ...current, text } : current))}
            onFocus={() => setEditingText(true)}
            onBlur={() => setEditingText(false)}
            placeholder={isText ? 'Type something…' : 'Add a caption'}
            placeholderTextColor="rgba(255,255,255,0.75)"
            multiline
            maxLength={240}
            style={[styles.previewText, isText ? styles.previewTextBig : null]}
          />
        </View>
      </View>

      {isText && editingText ? (
        <View style={styles.swatches}>
          {TEXT_BACKGROUNDS.map((colour) => (
            <Pressable
              key={colour}
              onPress={() => setDraft((current) => (current && current.mode === 'text' ? { ...current, background: colour } : current))}
              style={[styles.swatch, { backgroundColor: colour, borderColor: draft.mode === 'text' && draft.background === colour ? '#FFFFFF' : 'transparent' }]}
              accessibilityRole="button"
              accessibilityLabel={`Background ${colour}`}
            />
          ))}
        </View>
      ) : null}

      {/* Bottom bar: Your story | Close friends | round send. */}
      <View style={[styles.bottomBar, { paddingBottom: insets.bottom + 12 }]}>
        <Pressable
          onPress={() => share('everyone')}
          disabled={!ready}
          style={[styles.pill, { opacity: ready ? 1 : 0.4, backgroundColor: 'rgba(255,255,255,0.18)' }]}
          accessibilityRole="button"
          accessibilityLabel="Share to your story"
        >
          <Text style={styles.pillText}>{sharing && selected === 'everyone' ? 'Sharing…' : 'Your story'}</Text>
        </Pressable>
        <Pressable
          onPress={() => share('close_friends')}
          disabled={!ready}
          style={[styles.pill, { opacity: ready ? 1 : 0.4, backgroundColor: CLOSE_FRIENDS_GREEN }]}
          accessibilityRole="button"
          accessibilityLabel="Share to close friends"
        >
          <Text style={styles.pillText}>Close friends</Text>
        </Pressable>
        <Pressable
          onPress={() => share(selected)}
          disabled={!ready}
          style={[styles.send, { opacity: ready ? 1 : 0.4 }]}
          accessibilityRole="button"
          accessibilityLabel="Send story"
        >
          <Ionicons name="arrow-forward" size={22} color="#000000" />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  topBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, minHeight: TOUCH_TARGET },
  iconButton: { width: TOUCH_TARGET, height: TOUCH_TARGET, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 17, fontWeight: '700', textAlign: 'center' },
  libraryButton: { minHeight: TOUCH_TARGET, justifyContent: 'center', paddingHorizontal: 8 },
  libraryText: { fontWeight: '700', fontSize: 15 },
  tile: {
    flex: 1,
    aspectRatio: 1,
    margin: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  tileLabel: { marginTop: 4, fontWeight: '600' },
  editorTop: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, minHeight: TOUCH_TARGET },
  aa: { color: '#FFFFFF', fontSize: 20, fontWeight: '700' },
  previewWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  preview: {
    width: '100%',
    flex: 1,
    maxHeight: '100%',
    aspectRatio: 9 / 16,
    borderRadius: 12,
    overflow: 'hidden',
    justifyContent: 'center',
    padding: 16,
    backgroundColor: '#111111',
  },
  previewText: { color: '#FFFFFF', fontSize: 16, textAlign: 'center', fontWeight: '600' },
  previewTextBig: { fontSize: 26, fontWeight: '700' },
  swatches: { flexDirection: 'row', justifyContent: 'center', gap: 12, paddingVertical: 8 },
  swatch: { width: TOUCH_TARGET - 8, height: TOUCH_TARGET - 8, borderRadius: (TOUCH_TARGET - 8) / 2, borderWidth: 3 },
  bottomBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 12, paddingTop: 8 },
  pill: { minHeight: TOUCH_TARGET, paddingHorizontal: 16, borderRadius: 24, justifyContent: 'center' },
  pillText: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
  send: {
    width: TOUCH_TARGET,
    height: TOUCH_TARGET,
    borderRadius: TOUCH_TARGET / 2,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
