/**
 * Shared edit page for Reel stickers: Location, Mention, Hashtag, Poll, Quiz,
 * Question, GIF, Countdown, Link and Weather.
 *
 * The user fills the fields, taps Done (BLUE #2196F3), and the sticker OBJECT
 * { id, type, data, x: 0.5, y: 0.4, size: 1, rotation: 0, start: 0, end: clipEnd }
 * is appended to the reel draft and the page returns to ReelStickers.
 */
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { gifPreview, searchGifs, trendingStickers, type GiphyGif } from '@/lib/giphy';
import {
  stickerMeta,
  type ReelStickerData,
  type ReelStickerType,
} from '@/lib/reelStickers';
import { useNotificationStore } from '@/store/notificationStore';
import { peekReelDraft, updateReelDraft } from '../../navigation/reelDraft';
import { fonts2026 } from '../../theme/fonts2026';

const WHITE = '#FFFFFF';
const BLACK = '#000000';
const GRAY = '#9CA3AF';
const BLUE = '#2196F3';
const INPUT_BG = '#F3F4F6';
const MAX_STICKERS = 10;

type FormKind =
  | 'location'
  | 'mention'
  | 'hashtag'
  | 'poll'
  | 'quiz'
  | 'question'
  | 'gif'
  | 'countdown'
  | 'link'
  | 'weather';

type Field = { key: string; label: string; placeholder: string; initial: string; required?: boolean };

const CONFIG: Record<
  Exclude<FormKind, 'gif'>,
  { title: string; hint: string; fields: Field[]; build: (values: Record<string, string>) => ReelStickerData }
> = {
  location: {
    title: 'Location',
    hint: 'Pick a place for your reel',
    fields: [{ key: 'place', label: 'Location', placeholder: 'Naples', initial: 'Naples', required: true }],
    build: (v) => ({ place: v.place.trim() }),
  },
  mention: {
    title: 'Mention',
    hint: 'Type a username to mention',
    fields: [{ key: 'username', label: 'Username', placeholder: '@username', initial: '', required: true }],
    build: (v) => ({ username: v.username.trim().startsWith('@') ? v.username.trim() : `@${v.username.trim()}` }),
  },
  hashtag: {
    title: 'Hashtag',
    hint: 'Type a hashtag',
    fields: [{ key: 'tag', label: 'Hashtag', placeholder: '#travel', initial: '', required: true }],
    build: (v) => ({ tag: v.tag.trim().startsWith('#') ? v.tag.trim() : `#${v.tag.trim()}` }),
  },
  poll: {
    title: 'Poll',
    hint: 'Ask a question with two options',
    fields: [
      { key: 'question', label: 'Question', placeholder: 'Plan for tonight?', initial: 'Plan for tonight?', required: true },
      { key: 'option1', label: 'Option 1', placeholder: 'Yes', initial: 'Yes', required: true },
      { key: 'option2', label: 'Option 2', placeholder: 'No', initial: 'No', required: true },
    ],
    build: (v) => ({ question: v.question.trim(), option1: v.option1.trim(), option2: v.option2.trim() }),
  },
  quiz: {
    title: 'Quiz',
    hint: 'Question + A / B / C / D options',
    fields: [
      { key: 'question', label: 'Question', placeholder: 'Where are we?', initial: 'Where are we?', required: true },
      { key: 'option1', label: 'A', placeholder: 'Naples', initial: 'Naples', required: true },
      { key: 'option2', label: 'B', placeholder: 'Rome', initial: 'Rome', required: true },
      { key: 'option3', label: 'C', placeholder: 'Milan', initial: 'Milan', required: true },
      { key: 'option4', label: 'D', placeholder: 'Turin', initial: 'Turin', required: true },
    ],
    build: (v) => ({
      question: v.question.trim(),
      options: [v.option1.trim(), v.option2.trim(), v.option3.trim(), v.option4.trim()],
    }),
  },
  question: {
    title: 'Question',
    hint: 'Ask me anything',
    fields: [{ key: 'prompt', label: 'Question', placeholder: 'Ask me anything', initial: 'Ask me anything', required: true }],
    build: (v) => ({ prompt: v.prompt.trim() }),
  },
  countdown: {
    title: 'Countdown',
    hint: 'Pick a name and a date',
    fields: [
      { key: 'eventName', label: 'Event name', placeholder: 'Launch Day', initial: 'Launch Day', required: true },
      { key: 'date', label: 'Date', placeholder: 'YYYY-MM-DD', initial: '2026-12-31', required: true },
    ],
    build: (v) => ({ eventName: v.eventName.trim(), date: v.date.trim() }),
  },
  link: {
    title: 'Link',
    hint: 'Paste a URL',
    fields: [{ key: 'url', label: 'URL', placeholder: 'https://example.com', initial: '', required: true }],
    build: (v) => ({ url: v.url.trim() }),
  },
  weather: {
    title: 'Weather',
    hint: 'Pick a city',
    fields: [{ key: 'city', label: 'City', placeholder: 'Naples', initial: 'Naples', required: true }],
    build: (v) => ({ city: v.city.trim() }),
  },
};

function flash(message: string) {
  useNotificationStore.getState().flash(message);
}

export default function StickerFormScreen({ kind }: { kind: FormKind }) {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ editId?: string }>();
  const editId = typeof params.editId === 'string' && params.editId ? params.editId : null;
  const meta = stickerMeta(kind as ReelStickerType);
  const config = kind === 'gif' ? null : CONFIG[kind];

  const initialValues = useMemo(() => {
    if (!config) return {};
    const out: Record<string, string> = {};
    for (const field of config.fields) out[field.key] = field.initial;
    return out;
  }, [config]);
  const [values, setValues] = useState<Record<string, string>>(initialValues);
  const [error, setError] = useState<string | null>(null);

  // GIF search state.
  const [gifQuery, setGifQuery] = useState('');
  const [gifs, setGifs] = useState<GiphyGif[]>([]);
  const [gifLoading, setGifLoading] = useState(false);
  const [gifError, setGifError] = useState<string | null>(null);

  const onBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/reel/stickers' as never);
  };

  const appendSticker = (data: ReelStickerData) => {
    const draft = peekReelDraft();
    // Editing an existing sticker updates its data in place (no duplicate).
    if (editId && draft.stickers.some((item) => item.id === editId)) {
      updateReelDraft({
        stickers: draft.stickers.map((item) =>
          item.id === editId ? { ...item, data } : item,
        ),
      });
      flash(`${meta.label} sticker updated`);
      onBack();
      return;
    }
    if (draft.stickers.length >= MAX_STICKERS) {
      setError('You can add up to 10 stickers.');
      return;
    }
    const end = draft.trim.end > draft.trim.start ? draft.trim.end : draft.duration || 30;
    const offset = (draft.stickers.length % 5) * 0.05;
    updateReelDraft({
      stickers: [
        ...draft.stickers,
        {
          id: `sticker-${Date.now()}`,
          type: kind as ReelStickerType,
          data,
          x: 0.5,
          y: 0.4 + offset,
          size: 1,
          rotation: 0,
          start: 0,
          end,
        },
      ],
    });
    flash(`${meta.label} sticker added`);
    onBack();
  };

  const onDone = () => {
    if (!config) return;
    setError(null);
    const missing = config.fields.find((field) => field.required && !(values[field.key] ?? '').trim());
    if (missing) {
      setError(`Add ${missing.label.toLowerCase()} first.`);
      return;
    }
    if (kind === 'link') {
      const url = (values.url ?? '').trim();
      if (!/^https?:\/\/\S+/i.test(url)) {
        setError('Enter a full link starting with http:// or https://');
        return;
      }
    }
    appendSticker(config.build(values));
  };

  /* ---------------- GIF search (GIPHY) ---------------- */
  useEffect(() => {
    if (kind !== 'gif') return;
    let active = true;
    setGifLoading(true);
    setGifError(null);
    const timer = setTimeout(() => {
      const value = gifQuery.trim();
      const request = value ? searchGifs(value, true) : trendingStickers(12);
      void request
        .then((list) => {
          if (active) setGifs(list);
        })
        .catch(() => {
          if (active) {
            setGifs([]);
            setGifError('GIF search is unavailable right now. Check your connection and try again.');
          }
        })
        .finally(() => {
          if (active) setGifLoading(false);
        });
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [kind, gifQuery]);

  useFocusEffect(useCallback(() => undefined, []));

  const canDone = config
    ? config.fields.filter((f) => f.required).every((f) => (values[f.key] ?? '').trim().length > 0)
    : false;

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.topBar}>
        <Pressable style={styles.topIcon} onPress={onBack} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={30} color={BLACK} />
        </Pressable>
        <Text style={styles.topTitle}>{config?.title ?? 'GIF'}</Text>
        {config ? (
          <Pressable
            style={styles.topDone}
            onPress={onDone}
            disabled={!canDone}
            accessibilityRole="button"
            accessibilityLabel="Done">
            <Text style={[styles.topDoneText, !canDone ? styles.doneDisabled : null]}>Done</Text>
          </Pressable>
        ) : (
          <View style={styles.topIcon} />
        )}
      </View>

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={[styles.badge, { backgroundColor: meta.color }]}>
          <Ionicons name="pricetag" size={16} color={WHITE} />
          <Text style={styles.badgeText}>{config?.hint ?? 'Search GIPHY for a sticker'}</Text>
        </View>

        {config
          ? config.fields.map((field) => (
              <View key={field.key} style={styles.field}>
                <Text style={styles.label}>{field.label}</Text>
                <TextInput
                  value={values[field.key] ?? ''}
                  onChangeText={(text) => setValues((current) => ({ ...current, [field.key]: text }))}
                  placeholder={field.placeholder}
                  placeholderTextColor={GRAY}
                  style={styles.input}
                  autoCapitalize="none"
                  autoCorrect={false}
                  accessibilityLabel={field.label}
                />
              </View>
            ))
          : null}

        {kind === 'gif' ? (
          <>
            <View style={styles.searchBar}>
              <Ionicons name="search" size={20} color={GRAY} />
              <TextInput
                value={gifQuery}
                onChangeText={setGifQuery}
                placeholder="Search GIPHY"
                placeholderTextColor={GRAY}
                style={styles.searchInput}
                autoCapitalize="none"
                autoCorrect={false}
                accessibilityLabel="Search GIPHY"
              />
              {gifQuery.length > 0 ? (
                <Pressable onPress={() => setGifQuery('')} hitSlop={10} accessibilityRole="button" accessibilityLabel="Clear search">
                  <Ionicons name="close-circle" size={20} color={GRAY} />
                </Pressable>
              ) : null}
            </View>
            {gifLoading ? (
              <ActivityIndicator color={BLUE} style={styles.loader} />
            ) : gifError ? (
              <Text style={styles.errorText}>{gifError}</Text>
            ) : gifs.length === 0 ? (
              <Text style={styles.emptyText}>No GIFs found for that search.</Text>
            ) : (
              <View style={styles.gifGrid}>
                {gifs.map((gif) => (
                  <Pressable
                    key={gif.id}
                    style={styles.gifTile}
                    onPress={() =>
                      appendSticker({ giphyId: gif.id, giphyUrl: gifPreview(gif), title: gif.title })
                    }
                    accessibilityRole="button"
                    accessibilityLabel={`Add GIF ${gif.title}`}>
                    <Image source={{ uri: gifPreview(gif) }} style={styles.gifImage} resizeMode="cover" />
                  </Pressable>
                ))}
              </View>
            )}
          </>
        ) : null}

        {error ? <Text style={styles.errorText}>{error}</Text> : null}
      </ScrollView>

      {config ? (
        <View style={[styles.bottomBar, { paddingBottom: insets.bottom + 12 }]}>
          <Pressable
            style={[styles.doneBtn, !canDone ? styles.doneBtnDisabled : null]}
            onPress={onDone}
            disabled={!canDone}
            accessibilityRole="button"
            accessibilityLabel="Done"
            accessibilityState={{ disabled: !canDone }}>
            <Text style={styles.doneText}>Done</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: WHITE },
  topBar: { height: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 },
  topIcon: { width: 44, height: 48, alignItems: 'center', justifyContent: 'center' },
  topTitle: { flex: 1, textAlign: 'center', color: BLACK, fontSize: 23, fontFamily: fonts2026.sansBold },
  topDone: { minWidth: 64, height: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  topDoneText: { color: BLUE, fontSize: 18, fontFamily: fonts2026.sansSemiBold },
  doneDisabled: { color: GRAY },
  content: { paddingHorizontal: 18, paddingBottom: 20 },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    alignSelf: 'flex-start',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginTop: 6,
    marginBottom: 14,
  },
  badgeText: { color: WHITE, fontSize: 13, fontFamily: fonts2026.sansMedium },
  field: { marginBottom: 14 },
  label: { color: BLACK, fontSize: 15, marginBottom: 6, fontFamily: fonts2026.sansSemiBold },
  input: {
    height: 50,
    borderRadius: 12,
    backgroundColor: INPUT_BG,
    color: BLACK,
    fontSize: 16,
    paddingHorizontal: 14,
    fontFamily: fonts2026.sans,
  },
  searchBar: {
    height: 48,
    borderRadius: 12,
    backgroundColor: INPUT_BG,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    marginTop: 6,
  },
  searchInput: { flex: 1, color: BLACK, fontSize: 16, paddingVertical: 0, fontFamily: fonts2026.sans },
  loader: { paddingVertical: 28 },
  emptyText: { color: GRAY, fontSize: 14, textAlign: 'center', paddingVertical: 26, fontFamily: fonts2026.sans },
  gifGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 },
  gifTile: { width: '31%', aspectRatio: 1, borderRadius: 12, overflow: 'hidden', backgroundColor: INPUT_BG },
  gifImage: { width: '100%', height: '100%' },
  errorText: {
    color: '#EF4444',
    fontSize: 14,
    textAlign: 'center',
    marginTop: 14,
    fontFamily: fonts2026.sansMedium,
  },
  bottomBar: { paddingHorizontal: 18, paddingTop: 8, backgroundColor: WHITE },
  doneBtn: {
    height: 54,
    borderRadius: 16,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneBtnDisabled: { backgroundColor: '#9CA3AF' },
  doneText: { color: WHITE, fontSize: 19, fontFamily: fonts2026.sansSemiBold },
});
