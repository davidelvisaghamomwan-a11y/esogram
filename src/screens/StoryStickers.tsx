/**
 * Esogram STORY — STICKERS Page (new design, MAIN).
 *
 *   ┌──────────────────────────────────┐
 *   │  ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐    │
 *   │  │        (camera)          │    │  EMPTY user photo placeholder:
 *   │  │  USER PHOTO WILL GO HERE │    │  #F3F4F6, dashed border, no photo
 *   │  │         - EMPTY          │    │  (user's own photo only if passed)
 *   │  └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘    │
 *   │ ┌──────────────────────────────┐ │
 *   │ │  [ Search stickers        ]  │ │  white bottom sheet, #F3F4F6 search
 *   │ │  Location  Mention  Hashtag  │ │  4-column grid, exact icon colours
 *   │ │  Poll  Quiz  Question  Music │ │
 *   │ │  GIF  Countdown  Link  Time  │ │
 *   │ │  Weather                     │ │
 *   │ └──────────────────────────────┘ │
 *   └──────────────────────────────────┘
 *
 * Tap a sticker = open its editor. Done places the sticker ON TOP of the user
 * photo box and saves it to the shared draft, so the Story Editor shows it on
 * the story preview too. Search filters the grid live.
 */
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  addStoryStickerDraft,
  peekStoryStickerDraft,
  type StoryStickerDraftItem,
  type StoryStickerType,
} from '../navigation/storyStickerDraft';
import { fonts2026 } from '../theme/fonts2026';

const WHITE = '#FFFFFF';
const BLACK = '#000000';
const MUTED = '#6B7280';
const PLACEHOLDER_BG = '#F3F4F6';
const PLACEHOLDER_BORDER = '#C4C9D0';
const SEARCH_BG = '#F3F4F6';

type StickerDef = {
  type: StoryStickerType;
  label: string;
  color: string;
  icon?: keyof typeof Ionicons.glyphMap;
  text?: string;
  emoji: string;
  fieldLabel: string;
  placeholder: string;
  defaultValue: string;
};

/* Exact icon colours from the brief. */
const STICKERS: StickerDef[] = [
  {
    type: 'location',
    label: 'Location',
    color: '#2196F3',
    icon: 'location',
    emoji: '📍',
    fieldLabel: 'Location name',
    placeholder: 'Add location',
    defaultValue: 'New York',
  },
  {
    type: 'mention',
    label: 'Mention',
    color: '#9333EA',
    icon: 'at',
    emoji: '@',
    fieldLabel: 'Username',
    placeholder: '@username',
    defaultValue: '@friend',
  },
  {
    type: 'hashtag',
    label: 'Hashtag',
    color: '#EC4899',
    text: '#',
    emoji: '#',
    fieldLabel: 'Hashtag',
    placeholder: '#story',
    defaultValue: '#story',
  },
  {
    type: 'poll',
    label: 'Poll',
    color: '#22C55E',
    icon: 'bar-chart',
    emoji: '📊',
    fieldLabel: 'Poll question',
    placeholder: 'Ask a question',
    defaultValue: 'Which one?',
  },
  {
    type: 'quiz',
    label: 'Quiz',
    color: '#FACC15',
    icon: 'help',
    emoji: '❓',
    fieldLabel: 'Quiz question',
    placeholder: 'Ask a quiz question',
    defaultValue: 'Guess the answer',
  },
  {
    type: 'question',
    label: 'Question',
    color: '#F97316',
    icon: 'chatbubble-ellipses',
    emoji: '💬',
    fieldLabel: 'Question prompt',
    placeholder: 'Ask me anything',
    defaultValue: 'Ask me anything',
  },
  {
    type: 'music',
    label: 'Music',
    color: '#EF4444',
    icon: 'musical-notes',
    emoji: '🎵',
    fieldLabel: 'Song title',
    placeholder: 'Song title',
    defaultValue: 'My favorite song',
  },
  {
    type: 'gif',
    label: 'GIF',
    color: '#000000',
    text: 'GIF',
    emoji: 'GIF',
    fieldLabel: 'GIF label',
    placeholder: 'GIF text',
    defaultValue: 'GIF',
  },
  {
    type: 'countdown',
    label: 'Countdown',
    color: '#14B8A6',
    icon: 'time',
    emoji: '⏳',
    fieldLabel: 'Countdown title',
    placeholder: 'Countdown to…',
    defaultValue: 'Big day',
  },
  {
    type: 'link',
    label: 'Link',
    color: '#1E3A8A',
    icon: 'link',
    emoji: '🔗',
    fieldLabel: 'Link URL',
    placeholder: 'https://…',
    defaultValue: 'https://esogram.app',
  },
  {
    type: 'time',
    label: 'Time',
    color: '#0F172A',
    icon: 'time',
    emoji: '🕒',
    fieldLabel: 'Time text',
    placeholder: '6:00 PM',
    defaultValue: '6:00 PM',
  },
  {
    type: 'weather',
    label: 'Weather',
    color: '#38BDF8',
    icon: 'sunny',
    emoji: '☀️',
    fieldLabel: 'Weather text',
    placeholder: 'Sunny · 24°',
    defaultValue: 'Sunny · 24°',
  },
];

function uid() {
  return `stk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

export default function StoryStickers() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ photoUri?: string }>();
  const userSelectedPhoto = typeof params.photoUri === 'string' && params.photoUri ? params.photoUri : null;

  const [query, setQuery] = useState('');
  const [placed, setPlaced] = useState<StoryStickerDraftItem[]>(() => [...peekStoryStickerDraft()]);
  const [editing, setEditing] = useState<StickerDef | null>(null);
  const [value, setValue] = useState('');

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return STICKERS;
    return STICKERS.filter(
      (item) => item.label.toLowerCase().includes(term) || item.type.toLowerCase().includes(term),
    );
  }, [query]);

  // Refresh placed stickers when returning from the location sticker page.
  useFocusEffect(
    useCallback(() => {
      setPlaced([...peekStoryStickerDraft()]);
    }, []),
  );

  const openEditor = (def: StickerDef) => {
    if (def.type === 'location') {
      router.push('/story/location-sticker' as never);
      return;
    }
    if (def.type === 'mention') {
      router.push('/story/mention-sticker' as never);
      return;
    }
    if (def.type === 'hashtag') {
      router.push('/story/hashtag-sticker' as never);
      return;
    }
    if (def.type === 'poll') {
      router.push('/story/poll-sticker' as never);
      return;
    }
    if (def.type === 'quiz') {
      router.push('/story/quiz-sticker' as never);
      return;
    }
    if (def.type === 'question') {
      router.push('/story/question-sticker' as never);
      return;
    }
    if (def.type === 'music') {
      router.push('/story/music-sticker' as never);
      return;
    }
    if (def.type === 'gif') {
      router.push('/story/giphy' as never);
      return;
    }
    if (def.type === 'countdown') {
      router.push('/story/countdown-sticker' as never);
      return;
    }
    if (def.type === 'link') {
      router.push('/story/link-sticker' as never);
      return;
    }
    if (def.type === 'time') {
      router.push('/story/time-sticker' as never);
      return;
    }
    if (def.type === 'weather') {
      router.push('/story/weather-sticker' as never);
      return;
    }
    setEditing(def);
    setValue(def.defaultValue);
  };

  const closeEditor = () => {
    setEditing(null);
    setValue('');
  };

  const doneEditor = () => {
    if (!editing) return;
    const label = value.trim() || editing.defaultValue;
    const item: StoryStickerDraftItem = {
      id: uid(),
      type: editing.type,
      emoji: editing.emoji,
      label,
      x: 0.3 + ((placed.length * 19) % 40) / 100,
      y: 0.32 + ((placed.length * 13) % 36) / 100,
      scale: 1,
    };
    setPlaced((prev) => [...prev, item]);
    addStoryStickerDraft(item);
    closeEditor();
  };

  const removePlaced = (id: string) => {
    setPlaced((prev) => prev.filter((item) => item.id !== id));
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {/* Top: EMPTY user photo placeholder box (or the user's own photo) */}
      <View style={styles.photoArea}>
        <Pressable
          style={styles.backBtn}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/story/editor' as never))}
          accessibilityRole="button"
          accessibilityLabel="Back to story editor">
          <Ionicons name="chevron-back" size={26} color={BLACK} />
        </Pressable>

        <View style={styles.photoBox}>
          {userSelectedPhoto ? (
            <Image source={{ uri: userSelectedPhoto }} style={styles.userPhoto} resizeMode="cover" />
          ) : (
            <View style={styles.emptyPhoto} pointerEvents="none">
              <Ionicons name="camera-outline" size={64} color="#AEB4BD" />
              <Text style={styles.emptyPhotoText}>{'USER PHOTO\nWILL GO HERE - EMPTY'}</Text>
            </View>
          )}

          {/* Placed stickers sit ON TOP of the photo box */}
          {placed.map((item) => (
            <Pressable
              key={item.id}
              style={[styles.placedSticker, { left: `${item.x * 100}%`, top: `${item.y * 100}%` }]}
              onPress={() => removePlaced(item.id)}
              accessibilityRole="button"
              accessibilityLabel={`${item.label} sticker, tap to remove`}>
              <Text style={styles.placedEmoji}>{item.emoji}</Text>
              <Text style={styles.placedLabel} numberOfLines={1}>
                {item.label}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      {/* Bottom sheet: search + 4-column sticker grid */}
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 10 }]}>
        <View style={styles.handle} />

        <View style={styles.searchBar}>
          <Ionicons name="search" size={20} color={MUTED} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search stickers"
            placeholderTextColor={MUTED}
            style={styles.searchInput}
            autoCorrect={false}
            accessibilityLabel="Search stickers"
          />
          {query ? (
            <Pressable onPress={() => setQuery('')} accessibilityRole="button" accessibilityLabel="Clear search">
              <Ionicons name="close-circle" size={18} color={MUTED} />
            </Pressable>
          ) : null}
        </View>

        <ScrollView
          contentContainerStyle={styles.grid}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          {filtered.map((item) => (
            <Pressable
              key={item.type}
              style={styles.gridCell}
              onPress={() => openEditor(item)}
              accessibilityRole="button"
              accessibilityLabel={`${item.label} sticker`}>
              <View style={[styles.iconTile, { backgroundColor: item.color }]}>
                {item.text ? (
                  <Text style={styles.iconText}>{item.text}</Text>
                ) : (
                  <Ionicons name={item.icon ?? 'star'} size={30} color={WHITE} />
                )}
              </View>
              <Text style={styles.iconLabel}>{item.label}</Text>
            </Pressable>
          ))}
          {filtered.length === 0 ? <Text style={styles.emptySearch}>No stickers match your search.</Text> : null}
        </ScrollView>
      </View>

      {/* Sticker editor */}
      <Modal visible={editing !== null} transparent animationType="slide" onRequestClose={closeEditor}>
        <KeyboardAvoidingView
          style={styles.modalRoot}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Pressable style={StyleSheet.absoluteFill} onPress={closeEditor} />
          {editing ? (
            <View style={[styles.editorSheet, { paddingBottom: insets.bottom + 16 }]}>
              <View style={styles.editorHead}>
                <Pressable onPress={closeEditor} accessibilityRole="button" accessibilityLabel="Cancel sticker edit">
                  <Text style={styles.cancelText}>Cancel</Text>
                </Pressable>
                <Text style={styles.editorTitle}>{editing.label}</Text>
                <Pressable onPress={doneEditor} accessibilityRole="button" accessibilityLabel="Done, add sticker">
                  <Text style={styles.doneText}>Done</Text>
                </Pressable>
              </View>
              <View style={[styles.editorPreview, { backgroundColor: editing.color }]}>
                {editing.text ? (
                  <Text style={styles.iconText}>{editing.text}</Text>
                ) : (
                  <Ionicons name={editing.icon ?? 'star'} size={34} color={WHITE} />
                )}
              </View>
              <Text style={styles.fieldLabel}>{editing.fieldLabel}</Text>
              <TextInput
                value={value}
                onChangeText={setValue}
                placeholder={editing.placeholder}
                placeholderTextColor={MUTED}
                style={styles.fieldInput}
                autoFocus
                accessibilityLabel={editing.fieldLabel}
              />
              <Pressable style={styles.doneButton} onPress={doneEditor} accessibilityRole="button" accessibilityLabel="Done, add sticker">
                <Text style={styles.doneButtonText}>Done</Text>
              </Pressable>
            </View>
          ) : null}
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: WHITE },
  photoArea: {
    flex: 1,
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 14,
    backgroundColor: WHITE,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  photoBox: {
    flex: 1,
    borderRadius: 22,
    backgroundColor: PLACEHOLDER_BG,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: PLACEHOLDER_BORDER,
    overflow: 'hidden',
  },
  userPhoto: { width: '100%', height: '100%' },
  emptyPhoto: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
    paddingHorizontal: 20,
  },
  emptyPhotoText: {
    color: '#9CA3AF',
    fontSize: 18,
    lineHeight: 24,
    textAlign: 'center',
    letterSpacing: 0.4,
    fontFamily: fonts2026.sansMedium,
  },
  placedSticker: {
    position: 'absolute',
    alignItems: 'center',
    maxWidth: 140,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.88)',
  },
  placedEmoji: { fontSize: 30 },
  placedLabel: { color: BLACK, fontSize: 12, fontFamily: fonts2026.sansMedium },
  sheet: {
    backgroundColor: WHITE,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 16,
    paddingTop: 8,
    maxHeight: '58%',
    shadowColor: '#000000',
    shadowOpacity: 0.12,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: -4 },
    elevation: 12,
  },
  handle: {
    alignSelf: 'center',
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#D1D5DB',
    marginBottom: 12,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 46,
    borderRadius: 12,
    backgroundColor: SEARCH_BG,
    paddingHorizontal: 12,
    marginBottom: 14,
  },
  searchInput: {
    flex: 1,
    color: BLACK,
    fontSize: 16,
    fontFamily: fonts2026.sans,
    paddingVertical: 0,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingBottom: 12,
  },
  gridCell: {
    width: '25%',
    alignItems: 'center',
    marginBottom: 16,
  },
  iconTile: {
    width: 62,
    height: 62,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconText: {
    color: WHITE,
    fontSize: 24,
    fontFamily: fonts2026.sansHeadline,
    letterSpacing: 0.5,
  },
  iconLabel: {
    color: BLACK,
    fontSize: 12,
    marginTop: 6,
    textAlign: 'center',
    fontFamily: fonts2026.sans,
  },
  emptySearch: {
    width: '100%',
    textAlign: 'center',
    color: MUTED,
    fontSize: 14,
    paddingVertical: 24,
    fontFamily: fonts2026.sans,
  },
  modalRoot: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' },
  editorSheet: {
    backgroundColor: WHITE,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 16,
    paddingTop: 14,
    gap: 12,
  },
  editorHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cancelText: { color: MUTED, fontSize: 16, fontFamily: fonts2026.sans },
  editorTitle: { color: BLACK, fontSize: 17, fontFamily: fonts2026.sansBold },
  doneText: { color: '#2196F3', fontSize: 16, fontFamily: fonts2026.sansBold },
  editorPreview: {
    alignSelf: 'center',
    width: 68,
    height: 68,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fieldLabel: { color: MUTED, fontSize: 13, fontFamily: fonts2026.sans },
  fieldInput: {
    height: 46,
    borderRadius: 12,
    backgroundColor: SEARCH_BG,
    paddingHorizontal: 12,
    color: BLACK,
    fontSize: 16,
    fontFamily: fonts2026.sans,
  },
  doneButton: {
    height: 50,
    borderRadius: 12,
    backgroundColor: '#2196F3',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  doneButtonText: { color: WHITE, fontSize: 17, fontFamily: fonts2026.sansBold },
});
