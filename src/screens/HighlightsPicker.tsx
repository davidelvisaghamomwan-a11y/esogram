import { EMPTY_ARRAY } from '@/lib/stableEmpty';
/**
 * Esogram STORY — ADD TO HIGHLIGHTS Page (new design, MAIN; inside Story Flow).
 *
 *   ┌──────────────────────────────────┐
 *   │ <       Add to Highlights        │  white #FFFFFF, black title
 *   ├──────────────────────────────────┤
 *   │      ┌ ─ ─ ─ ─ ─ ─ ─ ─ ┐        │  EMPTY user photo placeholder:
 *   │      │     (camera)     │        │  #F3F4F6, dashed border, tap goes
 *   │      │ USER PHOTO WILL  │        │  to the full-screen StoryViewer
 *   │      │ GO HERE - EMPTY  │        │
 *   │      └ ─ ─ ─ ─ ─ ─ ─ ─ ┘        │
 *   │ [ 🔍 Search                  ]   │  #F3F4F6 bar, #9CA3AF placeholder
 *   │ (✈ Travel) (🍴 Food)  ( + New )  │  Travel YELLOW #FACC15, Food ORANGE
 *   │   Travel     Food       New      │  #F97316, New white + dashed #9CA3AF;
 *   │                                  │  selected ring = BLUE #2196F3
 *   │ New Highlight name               │  BLACK label
 *   │ [ Name                       ]   │  white input, #E5E7EB border
 *   │ [            Done            ]   │  BLUE #2563EB, white text
 *   └──────────────────────────────────┘
 *
 * No photo is hardcoded. The box is empty unless the user's own photo URI is
 * passed from the story flow; then that photo shows in the box.
 *
 * Done saves the story into the chosen highlight (or a new one) on the profile
 * store, so it stays on the profile forever and never expires in 24 hours.
 * One story can be added to more than one highlight.
 * highlight = { storyId, highlightId, highlightName, cameFrom: 'StoryViewers',
 *               nextPage: 'Profile' }
 */
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { liveStories } from '@/lib/storyNavigation';
import { useNotificationStore } from '@/store/notificationStore';
import { useProfileStore } from '@/store/profileStore';
import { useStoryStore } from '@/store/storyStore';
import { fonts2026 } from '../theme/fonts2026';

const WHITE = '#FFFFFF';
const BLACK = '#000000';
const GRAY = '#9CA3AF';
const BLUE = '#2196F3';
const YELLOW = '#FACC15';
const ORANGE = '#F97316';
const INPUT_BORDER = '#E5E7EB';
const SEARCH_BG = '#F3F4F6';
const BOX_BG = '#F3F4F6';
const BOX_BORDER = '#D1D5DB';
const DONE_BLUE = '#2563EB';
const NEW_ID = '__new__';

function flash(message: string) {
  useNotificationStore.getState().flash(message);
}

type Circle = {
  id: string;
  title: string;
  icon: keyof typeof Ionicons.glyphMap;
  bg: string;
  existing: boolean;
};

export default function HighlightsPicker() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ photoUri?: string; storyId?: string; from?: string }>();
  const userSelectedPhoto =
    typeof params.photoUri === 'string' && params.photoUri ? params.photoUri : null;

  const me = useProfileStore((state) => state.me);
  const highlights = useProfileStore((state) => state.highlights);
  const allStories = useStoryStore((state) => (me ? state.stories[me] ?? EMPTY_ARRAY : EMPTY_ARRAY));
  const stories = useMemo(() => liveStories(allStories), [allStories]);
  const story = useMemo(() => {
    if (typeof params.storyId === 'string' && params.storyId) {
      return allStories.find((item) => item.id === params.storyId || item.remoteId === params.storyId) ?? null;
    }
    return stories[0] ?? allStories[0] ?? null;
  }, [params.storyId, allStories, stories]);

  const storyImage = userSelectedPhoto ?? story?.image ?? '';
  const storyId = story?.remoteId ?? story?.id ?? 'story1';

  const myHighlights = useMemo(
    () => highlights.filter((item) => !me || item.ownerUsername === me),
    [highlights, me],
  );

  const circles: Circle[] = useMemo(() => {
    const byTitle = new Map<string, Circle>();
    for (const item of myHighlights) {
      const key = item.title.trim();
      if (!key) continue;
      const lower = key.toLowerCase();
      byTitle.set(lower, {
        id: item.id,
        title: key,
        icon: lower === 'travel' ? 'airplane' : lower === 'food' ? 'restaurant' : 'star',
        bg: lower === 'travel' ? YELLOW : lower === 'food' ? ORANGE : BLUE,
        existing: true,
      });
    }
    // The two starter circles from the design, when you do not have them yet.
    if (!byTitle.has('travel')) {
      byTitle.set('travel', { id: 'travel', title: 'Travel', icon: 'airplane', bg: YELLOW, existing: false });
    }
    if (!byTitle.has('food')) {
      byTitle.set('food', { id: 'food', title: 'Food', icon: 'restaurant', bg: ORANGE, existing: false });
    }
    return [...byTitle.values()];
  }, [myHighlights]);

  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const inputRef = useRef<TextInput>(null);
  const saving = useRef(false);

  const visibleCircles = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return circles;
    return circles.filter((circle) => circle.title.toLowerCase().includes(needle));
  }, [circles, query]);

  const goStoryViewer = () => {
    // Photo preview opens the full-screen StoryViewer.
    router.push({
      pathname: '/story/viewer',
      params: userSelectedPhoto ? { photoUri: userSelectedPhoto } : {},
    } as never);
  };

  const onBack = () => {
    // Back returns to the Viewers list.
    if (router.canGoBack()) router.back();
    else router.replace('/story/story-viewers' as never);
  };

  const selectNew = () => {
    setSelectedId(NEW_ID);
    inputRef.current?.focus();
  };

  const onNameChange = (value: string) => {
    setNewName(value);
    if (value.trim()) setSelectedId(NEW_ID);
  };

  const onDone = () => {
    if (saving.current) return;
    if (!selectedId) {
      flash('Pick a highlight or create a New one.');
      return;
    }
    let title = '';
    if (selectedId === NEW_ID) {
      title = newName.trim();
      if (!title) {
        flash('Enter a highlight name.');
        inputRef.current?.focus();
        return;
      }
    } else {
      title = circles.find((circle) => circle.id === selectedId)?.title ?? '';
      if (!title) {
        flash('Pick a highlight or create a New one.');
        return;
      }
    }
    saving.current = true;
    const store = useProfileStore.getState();
    const existing = store.highlights.find(
      (item) =>
        (!me || item.ownerUsername === me) &&
        (item.id === selectedId || item.title.trim().toLowerCase() === title.toLowerCase()),
    );
    if (existing) {
      // One story can live in several highlights: append it, never replace.
      useProfileStore.setState({
        highlights: store.highlights.map((item) =>
          item.id === existing.id
            ? {
                ...item,
                stories: [
                  ...item.stories,
                  {
                    id: `${item.id}-story-${Date.now()}`,
                    image: storyImage,
                    createdAt: new Date().toISOString(),
                    viewers: 0,
                  },
                ],
              }
            : item,
        ),
      });
    } else {
      store.addHighlight(title, storyImage);
    }
    // highlight = { storyId, highlightId, highlightName, cameFrom: 'StoryViewers', nextPage: 'Profile' }
    const highlight = {
      storyId,
      highlightId: existing?.id ?? title.toLowerCase(),
      highlightName: title,
      cameFrom: 'StoryViewers',
      nextPage: 'Profile',
    };
    flash(`Added to ${highlight.highlightName}`);
    saving.current = false;
    if (me) router.replace(`/profile/${encodeURIComponent(me)}` as never);
    else router.replace('/profile' as never);
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {/* Top bar: back < and Add to Highlights */}
      <View style={styles.topBar}>
        <Pressable
          style={styles.backBtn}
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel="Back to Viewers">
          <Ionicons name="chevron-back" size={30} color={BLACK} />
        </Pressable>
        <Text style={styles.topTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
          Add to Highlights
        </Text>
        <View style={styles.backBtn} />
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        {/* Empty user photo preview; tap opens the full-screen StoryViewer */}
        <Pressable
          style={styles.photoBox}
          onPress={goStoryViewer}
          accessibilityRole="button"
          accessibilityLabel="Open your story full screen">
          {userSelectedPhoto ? (
            <Image source={{ uri: userSelectedPhoto }} style={styles.userPhoto} resizeMode="cover" />
          ) : (
            <View style={styles.emptyPhoto} pointerEvents="none">
              <Ionicons name="camera-outline" size={58} color={BOX_BORDER} />
              <Text style={styles.emptyText}>{'USER PHOTO WILL GO HERE -\nEMPTY'}</Text>
            </View>
          )}
        </Pressable>

        {/* Search bar: stay on this page, filter highlights by name */}
        <View style={styles.searchBar}>
          <Ionicons name="search" size={21} color={GRAY} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search"
            placeholderTextColor={GRAY}
            style={styles.searchInput}
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="Search highlights"
          />
        </View>

        {/* Highlight circles: Travel, Food, existing highlights, New */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.circlesRow}
          keyboardShouldPersistTaps="handled">
          {visibleCircles.map((circle) => {
            const active = selectedId === circle.id;
            return (
              <Pressable
                key={circle.id}
                style={styles.circleWrap}
                onPress={() => setSelectedId(circle.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`${circle.title} highlight`}>
                <View style={[styles.circleRing, active ? styles.circleRingActive : null]}>
                  <View style={[styles.circle, { backgroundColor: circle.bg }]}>
                    <Ionicons name={circle.icon} size={38} color={WHITE} />
                  </View>
                </View>
                <Text style={styles.circleLabel} numberOfLines={1}>
                  {circle.title}
                </Text>
              </Pressable>
            );
          })}

          {/* New circle: white bg, gray dashed border, black + */}
          <Pressable
            style={styles.circleWrap}
            onPress={selectNew}
            accessibilityRole="button"
            accessibilityState={{ selected: selectedId === NEW_ID }}
            accessibilityLabel="New highlight">
            <View style={[styles.circleRing, selectedId === NEW_ID ? styles.circleRingActive : null]}>
              <View style={styles.newCircle}>
                <Ionicons name="add" size={40} color={BLACK} />
              </View>
            </View>
            <Text style={styles.circleLabel}>New</Text>
          </Pressable>
        </ScrollView>

        {/* New Highlight name label + input (max 15 characters) */}
        <Text style={styles.fieldLabel}>New Highlight name</Text>
        <View style={styles.inputWrap}>
          <TextInput
            ref={inputRef}
            value={newName}
            onChangeText={onNameChange}
            onFocus={() => setSelectedId(NEW_ID)}
            placeholder="Name"
            placeholderTextColor={GRAY}
            style={styles.input}
            maxLength={15}
            autoCapitalize="words"
            accessibilityLabel="New Highlight name"
          />
        </View>
      </ScrollView>

      {/* Bottom: BLUE Done button */}
      <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
        <Pressable
          style={styles.doneBtn}
          onPress={onDone}
          accessibilityRole="button"
          accessibilityLabel="Done">
          <Text style={styles.doneText}>Done</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: WHITE,
  },
  topBar: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  backBtn: {
    width: 44,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topTitle: {
    flex: 1,
    textAlign: 'center',
    color: BLACK,
    fontSize: 24,
    fontFamily: fonts2026.sansBold,
  },
  content: {
    paddingHorizontal: 16,
    paddingBottom: 20,
  },
  photoBox: {
    marginTop: 6,
    width: '65%',
    maxWidth: 280,
    aspectRatio: 1,
    alignSelf: 'center',
    borderRadius: 30,
    backgroundColor: BOX_BG,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: BOX_BORDER,
    overflow: 'hidden',
  },
  userPhoto: {
    width: '100%',
    height: '100%',
  },
  emptyPhoto: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingHorizontal: 16,
  },
  emptyText: {
    color: GRAY,
    fontSize: 14,
    lineHeight: 20,
    letterSpacing: 0.5,
    textAlign: 'center',
    fontFamily: fonts2026.sans,
  },
  searchBar: {
    marginTop: 18,
    height: 50,
    borderRadius: 12,
    backgroundColor: SEARCH_BG,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
  },
  searchInput: {
    flex: 1,
    color: BLACK,
    fontSize: 18,
    fontFamily: fonts2026.sans,
    paddingVertical: 0,
  },
  circlesRow: {
    gap: 18,
    paddingTop: 18,
    paddingBottom: 6,
    paddingRight: 12,
  },
  circleWrap: {
    alignItems: 'center',
    width: 90,
  },
  circleRing: {
    width: 92,
    height: 92,
    borderRadius: 46,
    borderWidth: 3,
    borderColor: WHITE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleRingActive: {
    borderColor: BLUE,
  },
  circle: {
    width: 82,
    height: 82,
    borderRadius: 41,
    alignItems: 'center',
    justifyContent: 'center',
  },
  newCircle: {
    width: 82,
    height: 82,
    borderRadius: 41,
    backgroundColor: WHITE,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: GRAY,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleLabel: {
    marginTop: 6,
    color: BLACK,
    fontSize: 17,
    fontFamily: fonts2026.sansMedium,
  },
  fieldLabel: {
    marginTop: 22,
    color: BLACK,
    fontSize: 17,
    fontFamily: fonts2026.sansMedium,
  },
  inputWrap: {
    marginTop: 10,
    height: 52,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: INPUT_BORDER,
    backgroundColor: WHITE,
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  input: {
    color: BLACK,
    fontSize: 18,
    fontFamily: fonts2026.sans,
    paddingVertical: 0,
  },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 10,
    backgroundColor: WHITE,
  },
  doneBtn: {
    height: 56,
    borderRadius: 14,
    backgroundColor: DONE_BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneText: {
    color: WHITE,
    fontSize: 20,
    fontFamily: fonts2026.sansBold,
  },
});
