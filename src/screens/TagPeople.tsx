/**
 * Esogram POST — TAG PEOPLE Page (new Post flow, MAIN).
 *
 *   ┌──────────────────────────────────┐
 *   │ <       Tag people         Done  │  black top bar
 *   ├──────────────────────────────────┤
 *   │   ┌──────────────────────────┐   │
 *   │   │  GRAY photo placeholder  │   │  tap photo -> X,Y (0-1)
 *   │   │   [tag icon]             │   │  drag tag to move, X to delete
 *   │   │   Tap photo to tag       │   │
 *   │   └──────────────────────────┘   │
 *   │  [🔍 Search people           ]   │  opens keyboard after photo tap
 *   │  ( )  ────────────────           │  gray avatars + rows
 *   │  ( )  ────────────────           │  (4 gray skeleton rows by design;
 *   │  ( )  ────────────────           │   matching users when typing)
 *   │  Tap the photo where you want…   │
 *   └──────────────────────────────────┘
 *
 * No <Image /> tag: the photo preview is a gray #1A1A1A box and every avatar
 * is a gray circle. Only the ONE selected photo from the Caption page is used;
 * the gallery is never loaded here.
 *
 * Tags are stored in createStore as { id, username, x, y } where x and y are
 * 0..1 positions on the photo. Done returns to the Caption page, which shows
 * "Tagged N people".
 */
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fetchSearchSuggestions, searchAll } from '@/lib/api';
import { useKeyboardPadding } from '@/lib/hooks/useKeyboardPadding';
import { useLayout } from '@/lib/layout';
import { useCreateStore, type CreateTag } from '@/store/createStore';
import { colors } from '../theme';
import { fonts2026 } from '../theme/fonts2026';
import { clamp } from '../utils/filters';

const PHOTO_FILL = '#1A1A1A';
const AVATAR_FILL = '#5A5A5A';
const BAR_FILL = '#5A5A5A';
const SEARCH_FILL = '#1A1A1A';

type Person = { username: string; displayName: string };

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
}

/** Seconds on a reel tag, shown as m:ss. */
function formatTagTime(value: number): string {
  const seconds = Math.max(0, Math.round(value));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

const REEL_TAG_TIMES = [0, 3, 6, 9, 12, 15];

export default function TagPeople() {
  const insets = useSafeAreaInsets();
  const keyboardPad = useKeyboardPadding();
  const { gutter, contentMax } = useLayout();
  const params = useLocalSearchParams<{ reel?: string }>();
  const reelMode = params.reel === '1';
  const [tagTime, setTagTime] = useState(0);
  const tags = useCreateStore((state) => state.tags);
  const addTag = useCreateStore((state) => state.addTag);
  const moveTag = useCreateStore((state) => state.moveTag);
  const removeTag = useCreateStore((state) => state.removeTag);

  const [search, setSearch] = useState('');
  const [people, setPeople] = useState<Person[]>([]);
  const [searching, setSearching] = useState(false);
  const [pendingPoint, setPendingPoint] = useState<{ x: number; y: number } | null>(null);
  const inputRef = useRef<TextInput>(null);

  // Fetch real accounts while typing; the rows show gray placeholder avatars.
  useEffect(() => {
    const query = search.trim();
    if (!query) {
      setPeople([]);
      setSearching(false);
      return;
    }
    let alive = true;
    setSearching(true);
    const timer = setTimeout(() => {
      const request = query ? searchAll(query).then((result) => result.users) : fetchSearchSuggestions().then((result) => result.users);
      request
        .then((list) => {
          if (!alive) return;
          const needle = query.toLowerCase();
          setPeople(
            list
              .map((user) => ({ username: user.username, displayName: user.displayName }))
              .filter(
                (user) =>
                  user.username.toLowerCase().includes(needle) ||
                  user.displayName.toLowerCase().includes(needle)
              )
              .slice(0, 20)
          );
        })
        .catch(() => {
          if (alive) setPeople([]);
        })
        .finally(() => {
          if (alive) setSearching(false);
        });
    }, 280);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [search]);

  const onTapPhoto = useCallback(
    (event: { nativeEvent: { locationX: number; locationY: number } }, width: number, height: number) => {
      if (width <= 0 || height <= 0) return;
      const point = {
        x: clamp01(event.nativeEvent.locationX / width),
        y: clamp01(event.nativeEvent.locationY / height),
      };
      setPendingPoint(point);
      setSearch('');
      inputRef.current?.focus();
    },
    []
  );

  const onPickPerson = useCallback(
    (person: Person) => {
      if (!pendingPoint) return;
      const tag: CreateTag = {
        id: `tag-${person.username}-${Date.now()}`,
        username: person.username,
        x: pendingPoint.x,
        y: pendingPoint.y,
        ...(reelMode
          ? { time: tagTime, track: [{ t: tagTime, x: pendingPoint.x, y: pendingPoint.y }] }
          : {}),
      };
      addTag(tag);
      setPendingPoint(null);
      setSearch('');
      Keyboard.dismiss();
    },
    [addTag, pendingPoint, reelMode, tagTime]
  );

  const onDone = useCallback(() => {
    Keyboard.dismiss();
    if (router.canGoBack()) router.back();
    else router.replace('/create/caption' as never);
  }, []);

  const results = useMemo(() => people.filter((person) => !tags.some((tag) => tag.username === person.username)), [people, tags]);
  const showSkeleton = search.trim().length === 0;

  return (
    <KeyboardAvoidingView
      style={[styles.root, { paddingTop: insets.top }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {/* Top bar: Back, Tag people, Done */}
      <View style={styles.topBar}>
        <Pressable
          style={styles.backBtn}
          onPress={onDone}
          accessibilityRole="button"
          accessibilityLabel="Back to caption">
          <Ionicons name="chevron-back" size={30} color={colors.text} />
        </Pressable>
        <View style={styles.titleWrap}>
          <Text style={styles.title}>Tag people</Text>
        </View>
        <Pressable
          style={styles.doneBtn}
          onPress={onDone}
          accessibilityRole="button"
          accessibilityLabel="Done tagging">
          <Text style={styles.doneText}>Done</Text>
        </Pressable>
      </View>

      <ScrollView
        style={styles.flex}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 + keyboardPad, paddingHorizontal: gutter, maxWidth: contentMax, width: '100%', alignSelf: 'center' }]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
        automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
        showsVerticalScrollIndicator={false}>
        {/* Gray photo placeholder: the one selected photo from Caption */}
        <View style={styles.photoWrap}>
          <PhotoBox
            tags={tags}
            pendingPoint={pendingPoint}
            onTapPhoto={onTapPhoto}
            onMoveTag={(id, x, y) => moveTag(id, x, y, reelMode ? tagTime : undefined)}
            onRemoveTag={removeTag}
            showTime={reelMode}
          />
        </View>

        {/* Reel tag time: drag the tag at each time so it follows the person */}
        {reelMode ? (
          <View style={styles.timeBlock}>
            <Text style={styles.timeLabel}>Tag time</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.timeRow}>
              {REEL_TAG_TIMES.map((seconds) => {
                const active = tagTime === seconds;
                return (
                  <Pressable
                    key={seconds}
                    onPress={() => setTagTime(seconds)}
                    style={[styles.timeChip, active ? styles.timeChipOn : null]}
                    accessibilityRole="button"
                    accessibilityLabel={`Tag at ${formatTagTime(seconds)}`}
                    accessibilityState={{ selected: active }}>
                    <Text style={[styles.timeChipText, active ? styles.timeChipTextOn : null]}>
                      {formatTagTime(seconds)}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}

        {/* Search bar */}
        <View style={styles.searchBar}>
          <Ionicons name="search" size={20} color="#8E8E8E" />
          <TextInput
            ref={inputRef}
            style={styles.searchInput}
            value={search}
            onChangeText={setSearch}
            placeholder="Search people"
            placeholderTextColor="#8E8E8E"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            accessibilityLabel="Search people"
          />
          {search ? (
            <Pressable
              onPress={() => setSearch('')}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Clear search">
              <Ionicons name="close-circle" size={18} color="#8E8E8E" />
            </Pressable>
          ) : null}
        </View>

        {/* People list: 4 gray rows by design, matching users while typing */}
        <View style={styles.list}>
          {showSkeleton ? (
            Array.from({ length: 4 }).map((_, index) => (
              <View key={`skeleton-${index}`} style={styles.skeletonRow}>
                <View style={styles.skeletonAvatar} />
                <View style={styles.skeletonBars}>
                  <View style={styles.skeletonBarName} />
                  <View style={styles.skeletonBarUser} />
                </View>
              </View>
            ))
          ) : results.length > 0 ? (
            results.map((person) => (
              <Pressable
                key={person.username}
                style={styles.userRow}
                onPress={() => onPickPerson(person)}
                accessibilityRole="button"
                accessibilityLabel={`Tag ${person.username}`}>
                <View style={styles.userAvatar} />
                <View style={styles.userText}>
                  <Text style={styles.userName} numberOfLines={1}>
                    {person.displayName || person.username}
                  </Text>
                  <Text style={styles.userUsername} numberOfLines={1}>
                    {person.username}
                  </Text>
                </View>
                <Ionicons name="add-circle" size={24} color={colors.primary} />
              </Pressable>
            ))
          ) : (
            <Text style={styles.noResults}>
              {searching ? 'Searching…' : `No people found for “${search.trim()}”.`}
            </Text>
          )}
        </View>
      </ScrollView>

      <Text style={[styles.bottomHint, { paddingBottom: insets.bottom + 14 }]}>
        {reelMode
          ? 'Pick a time, then tap the video where the person is. Drag the tag at each time to follow them.'
          : 'Tap the photo where you want to tag someone.'}
      </Text>
    </KeyboardAvoidingView>
  );
}

/* -------------------------------------------------------------------------- */
/* Photo placeholder with tags                                                */
/* -------------------------------------------------------------------------- */

function PhotoBox({
  tags,
  pendingPoint,
  onTapPhoto,
  onMoveTag,
  onRemoveTag,
  showTime,
}: {
  tags: CreateTag[];
  pendingPoint: { x: number; y: number } | null;
  showTime?: boolean;
  onTapPhoto: (
    event: { nativeEvent: { locationX: number; locationY: number } },
    width: number,
    height: number
  ) => void;
  onMoveTag: (id: string, x: number, y: number) => void;
  onRemoveTag: (id: string) => void;
}) {
  const [size, setSize] = useState({ width: 0, height: 0 });

  return (
    <View
      style={styles.photoBox}
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        setSize({ width, height });
      }}>
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={(event) => onTapPhoto(event, size.width, size.height)}
        accessibilityRole="button"
        accessibilityLabel="Photo placeholder. Tap to tag someone.">
        {tags.length === 0 && !pendingPoint ? (
          <View pointerEvents="none" style={styles.photoHint}>
            <Ionicons name="person-add-outline" size={44} color="#BDBDBD" />
            <Text style={styles.photoHintText}>Tap photo to{'\n'}tag people</Text>
          </View>
        ) : null}
      </Pressable>

      {/* Pending location while the user searches */}
      {pendingPoint && size.width > 0 ? (
        <View
          pointerEvents="none"
          style={[
            styles.pendingPin,
            { left: pendingPoint.x * size.width - 12, top: pendingPoint.y * size.height - 12 },
          ]}>
          <Ionicons name="person" size={12} color={colors.text} />
        </View>
      ) : null}

      {/* Saved tags: drag to move, tap X to delete */}
      {tags.map((tag) => (
        <TagPin
          key={tag.id}
          tag={tag}
          width={size.width}
          height={size.height}
          onMove={(x, y) => onMoveTag(tag.id, x, y)}
          onRemove={() => onRemoveTag(tag.id)}
          showTime={showTime}
        />
      ))}
    </View>
  );
}

function TagPin({
  tag,
  width,
  height,
  onMove,
  onRemove,
  showTime,
}: {
  tag: CreateTag;
  width: number;
  height: number;
  onMove: (x: number, y: number) => void;
  onRemove: () => void;
  showTime?: boolean;
}) {
  const moved = useRef(false);
  const latest = useRef({ tag, width, height, onMove });
  latest.current = { tag, width, height, onMove };

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_event, gesture) =>
        Math.abs(gesture.dx) + Math.abs(gesture.dy) > 4,
      onPanResponderGrant: () => {
        moved.current = false;
      },
      onPanResponderMove: (_event, gesture) => {
        const { tag: current, width: w, height: h, onMove: move } = latest.current;
        if (w <= 0 || h <= 0) return;
        moved.current = true;
        const x = clamp(current.x + gesture.dx / w, 0, 1);
        const y = clamp(current.y + gesture.dy / h, 0, 1);
        move(x, y);
      },
      onPanResponderRelease: () => {
        moved.current = false;
      },
      onPanResponderTerminate: () => {
        moved.current = false;
      },
    })
  ).current;

  if (width <= 0 || height <= 0) return null;

  return (
    <View
      style={[styles.tag, { left: tag.x * width, top: tag.y * height }]}
      pointerEvents="box-none">
      <View
        style={styles.tagBody}
        {...responder.panHandlers}
        accessibilityRole="button"
        accessibilityLabel={`Tag ${tag.username}. Drag to move.`}>
        <View style={styles.tagPin}>
          <Ionicons name="person" size={10} color={colors.text} />
        </View>
        <Text style={styles.tagName} numberOfLines={1}>
          {tag.username}{showTime && tag.time !== undefined ? ` · ${formatTagTime(tag.time)}` : ''}
        </Text>
      </View>
      <Pressable
        style={styles.tagRemove}
        onPress={onRemove}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={`Remove tag ${tag.username}`}>
        <Ionicons name="close" size={12} color={colors.text} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  flex: {
    flex: 1,
  },
  topBar: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  backBtn: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    color: colors.text,
    fontSize: 18,
    fontFamily: fonts2026.sansBold,
  },
  doneBtn: {
    minWidth: 64,
    height: 48,
    alignItems: 'flex-end',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  doneText: {
    color: colors.primary,
    fontSize: 17,
    fontFamily: fonts2026.sansBold,
  },
  content: {
    paddingHorizontal: 16,
  },
  photoWrap: {
    alignItems: 'center',
    marginTop: 12,
  },
  photoBox: {
    width: '78%',
    maxWidth: 480,
    aspectRatio: 1,
    borderRadius: 12,
    backgroundColor: PHOTO_FILL,
    overflow: 'hidden',
  },
  photoHint: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  photoHintText: {
    color: '#BDBDBD',
    fontSize: 16,
    lineHeight: 22,
    textAlign: 'center',
    fontFamily: fonts2026.sans,
  },
  pendingPin: {
    position: 'absolute',
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.text,
  },
  tag: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: -40,
    marginTop: -16,
  },
  tagBody: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(0, 0, 0, 0.78)',
    borderRadius: 12,
    paddingLeft: 4,
    paddingRight: 7,
    paddingVertical: 4,
    maxWidth: 140,
  },
  tagPin: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tagName: {
    color: colors.text,
    fontSize: 12,
    fontFamily: fonts2026.sansSemiBold,
  },
  tagRemove: {
    width: 20,
    height: 20,
    borderRadius: 10,
    marginLeft: 2,
    backgroundColor: 'rgba(0, 0, 0, 0.78)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  timeBlock: {
    marginTop: 14,
  },
  timeLabel: {
    color: '#8E8E8E',
    fontSize: 13,
    marginBottom: 8,
    fontFamily: fonts2026.sansMedium,
  },
  timeRow: {
    gap: 8,
    paddingRight: 8,
  },
  timeChip: {
    height: 34,
    paddingHorizontal: 14,
    borderRadius: 17,
    backgroundColor: SEARCH_FILL,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timeChipOn: {
    backgroundColor: colors.primary,
  },
  timeChipText: {
    color: '#BDBDBD',
    fontSize: 13,
    fontFamily: fonts2026.sansSemiBold,
  },
  timeChipTextOn: {
    color: colors.text,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 48,
    marginTop: 22,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: SEARCH_FILL,
  },
  searchInput: {
    flex: 1,
    color: colors.text,
    fontSize: 16,
    fontFamily: fonts2026.sans,
    paddingVertical: 0,
  },
  list: {
    marginTop: 16,
    gap: 16,
  },
  skeletonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 64,
  },
  skeletonAvatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: AVATAR_FILL,
  },
  skeletonBars: {
    flex: 1,
    gap: 10,
  },
  skeletonBarName: {
    height: 16,
    borderRadius: 8,
    backgroundColor: BAR_FILL,
    width: '82%',
  },
  skeletonBarUser: {
    height: 14,
    borderRadius: 7,
    backgroundColor: BAR_FILL,
    width: '58%',
  },
  userRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 64,
  },
  userAvatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: AVATAR_FILL,
  },
  userText: {
    flex: 1,
  },
  userName: {
    color: colors.text,
    fontSize: 16,
    fontFamily: fonts2026.sansSemiBold,
  },
  userUsername: {
    color: '#8E8E8E',
    fontSize: 13,
    marginTop: 2,
    fontFamily: fonts2026.sans,
  },
  noResults: {
    color: '#8E8E8E',
    fontSize: 14,
    textAlign: 'center',
    paddingVertical: 24,
    fontFamily: fonts2026.sans,
  },
  bottomHint: {
    color: '#9A9A9A',
    fontSize: 14,
    textAlign: 'center',
    paddingHorizontal: 24,
    paddingTop: 8,
    fontFamily: fonts2026.sans,
  },
});
