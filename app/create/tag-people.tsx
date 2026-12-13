/**
 * Tag people — /create/tag-people (esogram://create/tag-people)
 *
 * The photo is full screen. A tap drops a red pin, then the search sheet
 * slides up. Pick a person and the pin becomes a black username chip that can
 * be dragged to a better spot. Done returns to the caption with the tags kept
 * in createStore, so Back never loses them.
 *
 * The point is stored as x/y of the photo (0–1), not pixels, so it lands in the
 * same place on every screen size.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useRef, useState } from 'react';
import { fetchSearchSuggestions, searchAll } from '@/lib/api';
import { checkTagEligibility } from '@/lib/tagApprovalApi';
import {
  Animated,
  Image,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { clampTagPoint, TAG_COPY, type Tag } from '@/lib/mockTags';
import { useCreateStore, type CreateTag } from '@/store/createStore';
import { CreateHeader } from '@/components/create/ui';
import { ListRow, PrimaryButton, Sheet } from '@/components/profile/ui';
import { go, goBack } from '@/utils/navigation';

/** One row in the picker. Only real accounts from the server reach this list. */
type Person = { username: string; displayName: string; avatar: string | null };

export default function TagPeopleScreen() {
  const theme = useTheme();
  const media = useCreateStore((state) => state.media);
  const activeIndex = useCreateStore((state) => state.activeIndex);
  const tags = useCreateStore((state) => state.tags);
  const addTag = useCreateStore((state) => state.addTag);
  const moveTag = useCreateStore((state) => state.moveTag);
  const removeTag = useCreateStore((state) => state.removeTag);

  const canvasRef = useRef<View>(null);
  const [size, setSize] = useState({ width: 1, height: 1 });
  const [pending, setPending] = useState<{ x: number; y: number } | null>(null);
  const [search, setSearch] = useState('');
  const [activeTag, setActiveTag] = useState<CreateTag | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  const [loading, setLoading] = useState(false);
  const [tagError, setTagError] = useState('');
  const [checkingTag, setCheckingTag] = useState(false);

  const current = media[activeIndex];
  const image = current?.uri;

  // Only real accounts are listed. Before typing, the sheet shows suggestions
  // from the server; after typing it shows the search result.
  useEffect(() => {
    let alive = true;
    const value = search.trim();
    setLoading(true);
    const timer = setTimeout(() => {
      const request = value
        ? searchAll(value).then((result) => result.users)
        : fetchSearchSuggestions().then((result) => result.users);
      request
        .then((list) => {
          if (!alive) return;
          setPeople(
            list.map((user) => ({
              username: user.username,
              displayName: user.displayName,
              avatar:
                typeof user.avatar === 'string'
                  ? user.avatar
                  : typeof user.avatar === 'object' && user.avatar
                    ? user.avatar.uri
                    : null,
            }))
          );
        })
        .catch(() => {
          if (alive) setPeople([]);
        })
        .finally(() => {
          if (alive) setLoading(false);
        });
    }, value ? 350 : 0);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [search]);

  const results = useMemo(
    () => people.filter((user) => !tags.some((tag) => tag.username === user.username)).slice(0, 20),
    [people, tags]
  );

  const close = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    goBack('/create/caption');
  };

  if (!image) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
        <CreateHeader title="Tag people" onBack={() => goBack('/create/caption')} />
        <View style={styles.center}>
          <Ionicons name="image-outline" size={44} color={theme.textMuted} />
          <Text style={{ color: theme.textMuted }}>Pick a photo first.</Text>
          <PrimaryButton label="Back to create" onPress={() => go('/create/select')} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: '#000000' }]} edges={['top']}>
      <CreateHeader
        title="Tag people"
        onBack={close}
        right={
          <Pressable
            onPress={close}
            style={styles.headerAction}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Done tagging">
            <Text style={styles.headerActionText}>{TAG_COPY.done}</Text>
          </Pressable>
        }
      />

      <View style={styles.body}>
        <Text style={styles.hint}>{TAG_COPY.instruction}</Text>
        <View
          ref={canvasRef}
          style={styles.canvas}
          onLayout={(event) => setSize(event.nativeEvent.layout)}>
          <Pressable
            onPress={(event) => {
              // Measure the photo on screen: locationX/Y point at the tapped
              // element, which can be a smaller child.
              const { pageX, pageY } = event.nativeEvent;
              canvasRef.current?.measureInWindow((left, top, w, h) => {
                const point = clampTagPoint((pageX - left) / (w || 1), (pageY - top) / (h || 1));
                setPending(point);
                setSearch('');
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              });
            }}
            style={StyleSheet.absoluteFill}>
            {current.type === 'image' ? (
              <Image source={{ uri: image }} style={StyleSheet.absoluteFill} resizeMode="cover" />
            ) : (
              <View style={styles.videoFallback}>
                <Ionicons name="videocam" size={40} color="#FFFFFF" />
                <Text style={styles.videoText}>Video — tap where the person appears</Text>
              </View>
            )}

            {pending ? <PendingPin x={pending.x} y={pending.y} width={size.width} height={size.height} /> : null}
          </Pressable>

          {/* The chips sit on top of the tap layer. A chip inside the Pressable
              loses the finger to it, so it could not be dragged. */}
          {tags.map((tag) => (
            <TagPin
              key={tag.id}
              tag={tag}
              width={size.width}
              height={size.height}
              onOpen={() => setActiveTag(tag)}
              onMove={(x, y) => moveTag(tag.id, x, y)}
            />
          ))}
        </View>
        <Text style={styles.count}>
          {tags.length ? `${tags.length} ${tags.length === 1 ? 'person' : 'people'} tagged` : 'No one tagged yet'}
        </Text>
      </View>

      {/* Search slides up from the bottom. */}
      <Sheet visible={pending !== null} onClose={() => setPending(null)} title="Tag a person">
        <View style={styles.searchBox}>
          <Ionicons name="search" size={17} color="#737373" />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder={TAG_COPY.search}
            placeholderTextColor="#737373"
            style={styles.search}
            autoCapitalize="none"
            autoCorrect={false}
            autoFocus
            accessibilityLabel={TAG_COPY.search}
          />
          {search ? (
            <Pressable onPress={() => setSearch('')} hitSlop={8} accessibilityLabel="Clear search">
              <Ionicons name="close-circle" size={17} color="#8E8E8E" />
            </Pressable>
          ) : null}
        </View>

        <ScrollView style={styles.results} keyboardShouldPersistTaps="handled">
          {results.map((user) => (
            <View key={user.username} style={styles.resultRow}>
              {user.avatar ? (
                <Image source={{ uri: user.avatar }} style={styles.avatar} />
              ) : (
                <View style={[styles.avatar, styles.avatarEmpty]}>
                  <Ionicons name="person" size={20} color="#8E8E8E" />
                </View>
              )}
              <View style={styles.resultText}>
                <Text style={styles.resultUser} numberOfLines={1}>
                  {user.username}
                </Text>
                <Text style={styles.resultName} numberOfLines={1}>
                  {user.displayName}
                </Text>
              </View>
              <Pressable
                disabled={checkingTag}
                onPress={() => {
                  if (!pending || checkingTag) return;
                  const point = pending;
                  setCheckingTag(true);
                  setTagError('');
                  void checkTagEligibility(user.username).then(() => {
                    addTag({ id: `tag-${user.username}-${Date.now()}`, username: user.username, x: point.x, y: point.y });
                    setPending(null);
                    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
                  }).catch((error) => {
                    setTagError(error instanceof Error ? error.message : 'Could not check tag settings. Try again.');
                  }).finally(() => setCheckingTag(false));
                }}
                style={styles.tagButton}
                accessibilityRole="button"
                accessibilityLabel={`Tag ${user.username}`}>
                <Text style={styles.tagButtonText}>Tag</Text>
              </Pressable>
            </View>
          ))}
          {tagError ? <Text accessibilityLiveRegion="polite" style={{ color: theme.danger }}>{tagError}</Text> : null}
          {results.length === 0 ? (
            <Text style={styles.noResults}>
              {loading ? 'Searching…' : search.trim() ? `No people found for “${search}”.` : 'No other accounts yet.'}
            </Text>
          ) : null}
        </ScrollView>
        <Text style={styles.note}>{TAG_COPY.notify}</Text>
      </Sheet>

      {/* Existing tag: view or remove. */}
      <Sheet
        visible={activeTag !== null}
        onClose={() => setActiveTag(null)}
        title={activeTag ? `@${activeTag.username}` : undefined}>
        {activeTag ? (
          <>
            <ListRow
              title="View profile"
              icon="person-outline"
              onPress={() => {
                const username = activeTag.username;
                setActiveTag(null);
                go(`/profile/${username}`);
              }}
            />
            <ListRow
              title="Remove tag"
              destructive
              icon="close-circle-outline"
              onPress={() => {
                removeTag(activeTag.id);
                setActiveTag(null);
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              }}
            />
          </>
        ) : null}
      </Sheet>
    </SafeAreaView>
  );
}

/** Red 24-pixel pin on the tapped spot; the chip replaces it after a pick. */
function PendingPin({ x, y, width, height }: { x: number; y: number; width: number; height: number }) {
  const scale = useRef(new Animated.Value(0.6)).current;

  useEffect(() => {
    Animated.spring(scale, { toValue: 1, friction: 4, tension: 160, useNativeDriver: true }).start();
  }, [scale]);

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.pendingPin,
        { left: x * width - 12, top: y * height - 12, transform: [{ scale }] },
      ]}>
      <Ionicons name="person" size={12} color="#FFFFFF" />
    </Animated.View>
  );
}

/** A draggable tag chip. A tap opens its actions; a drag moves the point. */
function TagPin({
  tag,
  width,
  height,
  onOpen,
  onMove,
}: {
  tag: Tag | CreateTag;
  width: number;
  height: number;
  onOpen: () => void;
  onMove: (x: number, y: number) => void;
}) {
  const start = useRef({ x: 0, y: 0 });
  const moved = useRef(false);
  // Latest props for the gesture callbacks, so the responder is made once and a
  // re-render in the middle of a drag cannot drop the finger.
  const latest = useRef({ tag, width, height, onOpen, onMove });
  latest.current = { tag, width, height, onOpen, onMove };

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        moved.current = false;
        start.current = { x: latest.current.tag.x, y: latest.current.tag.y };
      },
      onPanResponderMove: (_, gesture) => {
        if (Math.abs(gesture.dx) + Math.abs(gesture.dy) > 4) moved.current = true;
        const { width: w, height: h, onMove: move } = latest.current;
        const x = Math.max(0, Math.min(1, start.current.x + gesture.dx / w));
        const y = Math.max(0, Math.min(1, start.current.y + gesture.dy / h));
        move(x, y);
      },
      onPanResponderRelease: () => {
        if (!moved.current) latest.current.onOpen();
      },
      onPanResponderTerminate: () => {},
    })
  ).current;

  return (
    <View
      style={[styles.pin, { left: tag.x * width - 14, top: tag.y * height - 14 }]}
      accessibilityRole="button"
      accessibilityLabel={`Tag ${tag.username}. Move with one finger, tap for actions.`}
      {...responder.panHandlers}>
      <Ionicons name="person" size={11} color="#FFFFFF" />
      <Text style={styles.pinText} numberOfLines={1}>
        {tag.username}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  headerAction: { paddingHorizontal: 14, paddingVertical: 10 },
  headerActionText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  body: { flex: 1 },
  hint: { color: '#FFFFFF', fontSize: 14, fontWeight: '500', textAlign: 'center', paddingVertical: 10 },
  count: { color: 'rgba(255,255,255,0.72)', fontSize: 12, textAlign: 'center', paddingVertical: 8 },
  canvas: { flex: 1, overflow: 'hidden', backgroundColor: '#111111' },
  videoFallback: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', gap: 8 },
  videoText: { color: '#FFFFFF', fontSize: 13 },
  pin: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(0,0,0,0.8)',
    borderRadius: 12,
    paddingHorizontal: 6,
    paddingVertical: 4,
    maxWidth: 150,
  },
  pinText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  pendingPin: {
    position: 'absolute',
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#FF3040',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#EFEFEF',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#DBDBDB',
    borderRadius: 10,
    paddingHorizontal: 10,
    marginBottom: 8,
  },
  search: { flex: 1, paddingVertical: 10, fontSize: 14, color: '#111111' },
  results: { maxHeight: 300 },
  resultRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  avatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: '#EFEFEF' },
  avatarEmpty: { alignItems: 'center', justifyContent: 'center' },
  resultText: { flex: 1 },
  resultUser: { fontSize: 14, fontWeight: '700', color: '#111111' },
  resultName: { fontSize: 13, color: '#737373', marginTop: 1 },
  tagButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#DBDBDB',
  },
  tagButtonText: { fontSize: 13, fontWeight: '700', color: '#111111' },
  noResults: { fontSize: 14, color: '#737373', paddingVertical: 20, textAlign: 'center' },
  note: { fontSize: 12, color: '#737373', paddingTop: 8 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
});
