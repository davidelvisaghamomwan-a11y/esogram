/**
 * Tag people — /create/tag-people (instaclone://create/tag-people)
 *
 * Tap the photo, pick a person, and the tag pin drops where you tapped. Drag a
 * pin to move it. Tap a pin for Remove / View profile. Done returns to the
 * caption with the tags kept in createStore.
 */
import { Ionicons } from '@expo/vector-icons';
import { useMemo, useRef, useState } from 'react';
import { Image, PanResponder, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useCreateStore, type CreateTag } from '@/store/createStore';
import { useProfileStore } from '@/store/profileStore';
import { CreateHeader } from '@/components/create/ui';
import { ListRow, PrimaryButton, Sheet } from '@/components/profile/ui';
import { go, goBack } from '@/utils/navigation';

export default function TagPeopleScreen() {
  const theme = useTheme();
  const users = useProfileStore((state) => state.users);
  const media = useCreateStore((state) => state.media);
  const activeIndex = useCreateStore((state) => state.activeIndex);
  const tags = useCreateStore((state) => state.tags);
  const addTag = useCreateStore((state) => state.addTag);
  const moveTag = useCreateStore((state) => state.moveTag);
  const removeTag = useCreateStore((state) => state.removeTag);

  const [size, setSize] = useState({ width: 1, height: 1 });
  const [pending, setPending] = useState<{ x: number; y: number } | null>(null);
  const [search, setSearch] = useState('');
  const [activeTag, setActiveTag] = useState<CreateTag | null>(null);

  const image = media[activeIndex]?.uri;

  const results = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return Object.values(users)
      .filter((user) => !needle || user.username.includes(needle) || user.displayName.toLowerCase().includes(needle))
      .slice(0, 12);
  }, [search, users]);

  if (!image) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
        <CreateHeader title="Tag people" onBack={() => goBack('/create/caption')} />
        <View style={styles.center}>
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
        onBack={() => goBack('/create/caption')}
        right={
          <Pressable onPress={() => goBack('/create/caption')} style={styles.headerAction} accessibilityRole="button">
            <Text style={styles.headerActionText}>Done</Text>
          </Pressable>
        }
      />

      <View style={styles.body}>
        <Text style={styles.hint}>Tap photo to tag people</Text>
        <Pressable
          onPress={(event) => {
            const { locationX, locationY } = event.nativeEvent;
            setPending({ x: locationX / size.width, y: locationY / size.height });
            setSearch('');
          }}
          onLayout={(event) => setSize(event.nativeEvent.layout)}
          style={styles.canvas}>
          <Image source={{ uri: image }} style={StyleSheet.absoluteFill} resizeMode="cover" />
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
        </Pressable>
      </View>

      {/* Person picker for the tapped spot */}
      <Sheet
        visible={pending !== null}
        onClose={() => setPending(null)}
        title="Tag a person">
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search people"
          placeholderTextColor={theme.textMuted}
          style={[styles.search, { color: theme.text, borderColor: theme.border }]}
          autoCapitalize="none"
        />
        {results.map((user) => (
          <ListRow
            key={user.username}
            title={user.username}
            subtitle={user.displayName}
            onPress={() => {
              if (!pending) return;
              addTag({
                id: `tag-${user.username}-${Date.now()}`,
                username: user.username,
                x: pending.x,
                y: pending.y,
              });
              setPending(null);
            }}
          />
        ))}
      </Sheet>

      {/* Existing tag actions */}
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
              }}
            />
          </>
        ) : null}
      </Sheet>
    </SafeAreaView>
  );
}

/** A draggable tag pin. A short press opens the actions, a drag moves it. */
function TagPin({
  tag,
  width,
  height,
  onOpen,
  onMove,
}: {
  tag: CreateTag;
  width: number;
  height: number;
  onOpen: () => void;
  onMove: (x: number, y: number) => void;
}) {
  const start = useRef({ x: 0, y: 0 });
  const moved = useRef(false);

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          moved.current = false;
          start.current = { x: tag.x, y: tag.y };
        },
        onPanResponderMove: (_, gesture) => {
          if (Math.abs(gesture.dx) + Math.abs(gesture.dy) > 4) moved.current = true;
          onMove(
            Math.max(0, Math.min(1, start.current.x + gesture.dx / width)),
            Math.max(0, Math.min(1, start.current.y + gesture.dy / height))
          );
        },
        onPanResponderRelease: () => {
          if (!moved.current) onOpen();
        },
      }),
    [height, onMove, onOpen, tag.x, tag.y, width]
  );

  return (
    <View
      style={[styles.pin, { left: tag.x * width, top: tag.y * height }]}
      {...responder.panHandlers}>
      <Ionicons name="person" size={12} color="#FFFFFF" />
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
  hint: { color: '#FFFFFF', fontSize: 13, textAlign: 'center', paddingVertical: 8 },
  canvas: { flex: 1, overflow: 'hidden' },
  pin: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(0,0,0,0.7)',
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 4,
    transform: [{ translateX: -10 }, { translateY: -10 }],
    maxWidth: 140,
  },
  pinText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  search: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 6 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
});
