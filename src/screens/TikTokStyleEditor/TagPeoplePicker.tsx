import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fetchSearchSuggestions, searchAll } from '@/lib/api';
import type { PostTag } from './postDraftState';

type Person = { username: string; displayName: string };

/**
 * Full-screen tag picker for the shared editor. Tap the photo to drop a pin,
 * then choose an account from real user search. Tags travel with the draft and
 * are sent as tagged_users on publish.
 */
export function TagPeoplePicker({
  cover,
  tags,
  onDone,
  onCancel,
}: {
  cover?: string;
  tags: PostTag[];
  onDone: (tags: PostTag[]) => void;
  onCancel: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [localTags, setLocalTags] = useState<PostTag[]>(tags);
  const [pending, setPending] = useState<{ x: number; y: number } | null>(null);
  const [query, setQuery] = useState('');
  const [people, setPeople] = useState<Person[]>([]);
  const [searching, setSearching] = useState(false);
  const photoSize = useRef({ width: Math.max(1, width - 32), height: Math.round(Math.min(width - 32, 420) * 1.25) });
  const inputRef = useRef<TextInput>(null);

  useEffect(() => {
    let alive = true;
    const trimmed = query.trim();
    setSearching(true);
    const timer = setTimeout(() => {
      const request = trimmed
        ? searchAll(trimmed).then((result) => result.users)
        : fetchSearchSuggestions().then((result) => result.users);
      request
        .then((users) => {
          if (!alive) return;
          const needle = trimmed.toLowerCase();
          setPeople(
            users
              .map((user) => ({ username: user.username, displayName: user.displayName || user.username }))
              .filter((user) => !needle || user.username.toLowerCase().includes(needle) || user.displayName.toLowerCase().includes(needle))
              .filter((user) => !localTags.some((tag) => tag.username === user.username))
              .slice(0, 20)
          );
        })
        .catch(() => {
          if (alive) setPeople([]);
        })
        .finally(() => {
          if (alive) setSearching(false);
        });
    }, 260);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [query, localTags]);

  const results = useMemo(
    () => people.filter((person) => !localTags.some((tag) => tag.username === person.username)),
    [people, localTags]
  );

  const addTag = (person: Person) => {
    if (!pending) return;
    setLocalTags((current) => [
      ...current.filter((tag) => tag.username !== person.username),
      { username: person.username, x: pending.x, y: pending.y },
    ]);
    setPending(null);
    setQuery('');
    inputRef.current?.blur();
  };

  return (
    <KeyboardAvoidingView
      style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.header}>
        <Pressable onPress={onCancel} style={styles.icon} accessibilityRole="button" accessibilityLabel="Cancel tagging">
          <Ionicons name="chevron-back" size={26} color="#171717" />
        </Pressable>
        <Text style={styles.title}>Tag people</Text>
        <Pressable onPress={() => onDone(localTags)} style={styles.done} accessibilityRole="button" accessibilityLabel="Done tagging">
          <Text style={styles.doneText}>Done</Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        <View
          style={styles.photoWrap}
          onLayout={(event) => {
            const next = event.nativeEvent.layout;
            if (next.width > 0) photoSize.current.width = next.width;
            if (next.height > 0) photoSize.current.height = next.height;
          }}>
          {cover ? (
            <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} contentFit="cover" />
          ) : (
            <View style={styles.noPhoto}>
              <Ionicons name="image-outline" size={44} color="#666" />
              <Text style={styles.noPhotoText}>No preview photo</Text>
            </View>
          )}
          <Pressable
            style={StyleSheet.absoluteFill}
            accessibilityRole="button"
            accessibilityLabel="Tap the photo to place a tag"
            onPress={(event) => {
              const x = Math.max(0.08, Math.min(0.92, event.nativeEvent.locationX / Math.max(1, photoSize.current.width)));
              const y = Math.max(0.08, Math.min(0.92, event.nativeEvent.locationY / Math.max(1, photoSize.current.height)));
              setPending({ x, y });
              setQuery('');
              inputRef.current?.focus();
            }}
          />
          {pending ? (
            <View pointerEvents="none" style={[styles.pin, { left: `${pending.x * 100}%`, top: `${pending.y * 100}%` }]}>
              <Ionicons name="person" size={16} color="#fff" />
            </View>
          ) : null}
          {localTags.map((tag) => (
            <View
              key={tag.username}
              style={[
                styles.tagBubble,
                {
                  left: `${tag.x * 100}%`,
                  top: `${tag.y * 100}%`,
                  backgroundColor: 'rgba(0,0,0,0.72)',
                },
              ]}>
              <Text style={styles.tagText} numberOfLines={1}>@{tag.username}</Text>
              <Pressable
                onPress={() => setLocalTags((current) => current.filter((item) => item.username !== tag.username))}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={`Remove tag ${tag.username}`}>
                <Ionicons name="close-circle" size={16} color="#fff" />
              </Pressable>
            </View>
          ))}
        </View>

        <Text style={styles.hint}>
          {pending
            ? `Choose a person for (${Math.round(pending.x * 100)}%, ${Math.round(pending.y * 100)}%)`
            : 'Tap the photo where you want to tag someone.'}
        </Text>

        <View style={styles.searchBox}>
          <Ionicons name="search" size={18} color="#777" />
          <TextInput
            ref={inputRef}
            value={query}
            onChangeText={setQuery}
            placeholder="Search people"
            placeholderTextColor="#777"
            autoCapitalize="none"
            autoCorrect={false}
            style={styles.searchInput}
          />
        </View>

        {searching ? <ActivityIndicator color="#FE2C55" style={styles.loader} /> : null}
        {!searching && !results.length ? <Text style={styles.empty}>No people found.</Text> : null}
        {results.map((person) => (
          <Pressable
            key={person.username}
            style={styles.personRow}
            disabled={!pending}
            onPress={() => addTag(person)}
            accessibilityRole="button"
            accessibilityLabel={`Tag ${person.username}`}>
            <View style={styles.avatar}>
              <Ionicons name="person" size={18} color="#fff" />
            </View>
            <View style={styles.personText}>
              <Text style={styles.personName} numberOfLines={1}>{person.displayName}</Text>
              <Text style={styles.personHandle} numberOfLines={1}>@{person.username}</Text>
            </View>
            <Ionicons name={pending ? 'add-circle-outline' : 'lock-closed-outline'} size={22} color="#555" />
          </Pressable>
        ))}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFillObject, zIndex: 11, backgroundColor: '#FFFFFF' },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingHorizontal: 10 },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '800', color: '#161616' },
  done: { minWidth: 64, height: 44, alignItems: 'flex-end', justifyContent: 'center', paddingHorizontal: 8 },
  doneText: { color: '#FE2C55', fontSize: 15, fontWeight: '800' },
  body: { paddingHorizontal: 16, paddingBottom: 24, gap: 10 },
  photoWrap: { width: '100%', aspectRatio: 0.8, borderRadius: 14, overflow: 'hidden', backgroundColor: '#1A1A1A' },
  noPhoto: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  noPhotoText: { color: '#888', fontSize: 13 },
  pin: {
    position: 'absolute',
    width: 34,
    height: 34,
    marginLeft: -17,
    marginTop: -17,
    borderRadius: 17,
    backgroundColor: '#FE2C55',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#fff',
  },
  tagBubble: {
    position: 'absolute',
    transform: [{ translateX: -36 }, { translateY: -14 }],
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 14,
    maxWidth: 150,
  },
  tagText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  hint: { color: '#666', fontSize: 13 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F3F3F3',
    borderRadius: 10,
    paddingHorizontal: 10,
    minHeight: 44,
  },
  searchInput: { flex: 1, color: '#171717', fontSize: 15, paddingVertical: 8 },
  loader: { paddingVertical: 12 },
  empty: { color: '#777', fontSize: 13, textAlign: 'center', paddingVertical: 12 },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, minHeight: 54 },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#5A5A5A', alignItems: 'center', justifyContent: 'center' },
  personText: { flex: 1, minWidth: 0 },
  personName: { color: '#161616', fontSize: 14, fontWeight: '700' },
  personHandle: { color: '#777', fontSize: 12, marginTop: 1 },
});
