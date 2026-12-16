/**
 * Esogram STORY — MENTION STICKER Page (new design, MAIN).
 *
 *   ┌──────────────────────────────────┐
 *   │ X          Mention           ✓   │
 *   ├──────────────────────────────────┤
 *   │  ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐    │
 *   │  │        (camera)          │    │  EMPTY user photo placeholder
 *   │  │ USER PHOTO WILL GO HERE  │    │  + PURPLE #9333EA mention pill
 *   │  │         - EMPTY -        │    │    on top, center
 *   │  │    ( @username )         │    │
 *   │  └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘    │
 *   │ ┌──────────────────────────────┐ │
 *   │ │ [ Search people            ] │ │  #F3F4F6 search bar
 *   │ │ ● ▬▬▬▬▬▬▬▬▬▬        @  >    │ │  gray avatar #D1D5DB, gray name
 *   │ │ ● ▬▬▬▬▬▬▬▬▬▬        @  >    │ │  bar, purple @, arrow right
 *   │ │ [          Done            ] │ │  PURPLE #9333EA, white text
 *   │ └──────────────────────────────┘ │
 *   └──────────────────────────────────┘
 *
 * No photo and no real faces: the top box is empty unless the user's own photo
 * URI is passed, and avatars are gray #D1D5DB circles only. Search filters
 * people live through the real search API. Tapping a row updates the sticker
 * preview. Done saves
 * mentionSticker = { userId, username, x: 0.5, y: 0.4, style: 'purple' }
 * to the shared sticker draft and returns to the Story Editor. X cancels.
 */
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { searchAll, type SearchUser } from '@/lib/api';
import { addStoryStickerDraft } from '../navigation/storyStickerDraft';
import { fonts2026 } from '../theme/fonts2026';

const WHITE = '#FFFFFF';
const BLACK = '#111111';
const MUTED = '#6B7280';
const PURPLE = '#9333EA';
const AVATAR_GRAY = '#D1D5DB';
const NAME_BAR = '#E5E7EB';
const PLACEHOLDER_BG = '#F3F4F6';
const PLACEHOLDER_BORDER = '#C4C9D0';
const SEARCH_BG = '#F3F4F6';
const LINE = '#E5E7EB';

function uid() {
  return `men-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

export default function StoryMentionSticker() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ photoUri?: string }>();
  const userSelectedPhoto = typeof params.photoUri === 'string' && params.photoUri ? params.photoUri : null;

  const [query, setQuery] = useState('');
  const [users, setUsers] = useState<SearchUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<SearchUser | null>(null);

  // Live search through the real search API (debounced).
  useEffect(() => {
    let alive = true;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const term = query.trim() || 'a';
        const result = await searchAll(term);
        if (!alive) return;
        setUsers(result.users.slice(0, 20));
      } catch {
        if (alive) setUsers([]);
      } finally {
        if (alive) setLoading(false);
      }
    }, 250);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [query]);

  const previewName = useMemo(
    () => (selected ? `@${selected.username}` : '@username'),
    [selected],
  );

  const onClose = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/story/stickers' as never);
  };

  const onDone = () => {
    if (!selected) return;
    addStoryStickerDraft({
      id: uid(),
      type: 'mention',
      emoji: '@',
      label: `@${selected.username}`,
      x: 0.5,
      y: 0.4,
      scale: 1,
      userId: selected.id,
      style: 'purple',
    });
    if (router.canGoBack()) router.back();
    else router.replace('/story/editor' as never);
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {/* Top bar: X, Mention, check */}
      <View style={styles.topBar}>
        <Pressable
          style={styles.topBtn}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close without adding mention">
          <Ionicons name="close" size={28} color={BLACK} />
        </Pressable>
        <Text style={styles.topTitle}>Mention</Text>
        <Pressable
          style={[styles.topBtn, selected ? null : styles.disabled]}
          onPress={onDone}
          disabled={!selected}
          accessibilityRole="button"
          accessibilityLabel="Confirm mention">
          <Ionicons name="checkmark" size={28} color={BLACK} />
        </Pressable>
      </View>

      {/* Top: empty user photo placeholder + purple mention sticker */}
      <View style={styles.photoArea}>
        <View style={styles.photoBox}>
          {userSelectedPhoto ? (
            <Image source={{ uri: userSelectedPhoto }} style={styles.userPhoto} resizeMode="cover" />
          ) : (
            <View style={styles.emptyPhoto} pointerEvents="none">
              <Ionicons name="camera-outline" size={64} color="#AEB4BD" />
              <Text style={styles.emptyPhotoText}>{'USER PHOTO\nWILL GO HERE -\nEMPTY'}</Text>
            </View>
          )}

          {/* Purple mention pill on top, center */}
          <View style={styles.stickerWrap} pointerEvents="none">
            <View style={styles.stickerPill}>
              <Text style={styles.stickerAt}>@</Text>
              <Text style={styles.stickerText} numberOfLines={1}>
                {selected ? selected.username : 'username'}
              </Text>
            </View>
          </View>
        </View>
      </View>

      {/* Bottom sheet: search, people list, Done */}
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 12 }]}>
        <View style={styles.handle} />
        <View style={styles.searchBar}>
          <Ionicons name="search" size={20} color={MUTED} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search people"
            placeholderTextColor={MUTED}
            style={styles.searchInput}
            autoCorrect={false}
            autoCapitalize="none"
            accessibilityLabel="Search people"
          />
          {query ? (
            <Pressable onPress={() => setQuery('')} accessibilityRole="button" accessibilityLabel="Clear search">
              <Ionicons name="close-circle" size={18} color={MUTED} />
            </Pressable>
          ) : null}
        </View>

        <ScrollView style={styles.list} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {loading && users.length === 0 ? (
            <ActivityIndicator style={styles.loader} color={PURPLE} />
          ) : null}
          {users.map((user) => {
            const active = selected?.id === user.id;
            return (
              <Pressable
                key={user.id}
                style={[styles.row, active ? styles.rowActive : null]}
                onPress={() => setSelected(user)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`Mention ${user.username}`}>
                <View style={styles.avatar} />
                <View style={styles.nameCol}>
                  <View style={styles.nameBar} />
                  <Text style={styles.usernameText} numberOfLines={1}>
                    @{user.username}
                  </Text>
                </View>
                <Text style={styles.rowAt}>@</Text>
                <Ionicons name="chevron-forward" size={22} color="#9CA3AF" />
              </Pressable>
            );
          })}
          {!loading && users.length === 0 ? (
            <Text style={styles.emptyText}>No people match your search.</Text>
          ) : null}
        </ScrollView>

        <Pressable
          style={[styles.doneButton, selected ? null : styles.disabled]}
          onPress={onDone}
          disabled={!selected}
          accessibilityRole="button"
          accessibilityLabel="Done, add mention sticker">
          <Text style={styles.doneButtonText}>Done</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: WHITE },
  disabled: { opacity: 0.45 },
  topBar: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
  },
  topBtn: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  topTitle: { color: BLACK, fontSize: 19, fontFamily: fonts2026.sansBold },
  photoArea: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 14 },
  photoBox: {
    height: 300,
    borderRadius: 20,
    backgroundColor: PLACEHOLDER_BG,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: PLACEHOLDER_BORDER,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  userPhoto: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  emptyPhoto: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 20,
    marginTop: -30,
  },
  emptyPhotoText: {
    color: '#9CA3AF',
    fontSize: 16,
    lineHeight: 21,
    textAlign: 'center',
    letterSpacing: 0.3,
    fontFamily: fonts2026.sansMedium,
  },
  stickerWrap: {
    position: 'absolute',
    bottom: 34,
    alignItems: 'center',
    maxWidth: '86%',
  },
  stickerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: PURPLE,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 16,
    shadowColor: '#000000',
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 5,
  },
  stickerAt: {
    color: WHITE,
    fontSize: 28,
    fontFamily: fonts2026.sansBold,
  },
  stickerText: {
    color: WHITE,
    fontSize: 28,
    fontFamily: fonts2026.sansBold,
    flexShrink: 1,
  },
  sheet: {
    flex: 1,
    backgroundColor: WHITE,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 16,
    paddingTop: 8,
    shadowColor: '#000000',
    shadowOpacity: 0.1,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: -4 },
    elevation: 10,
  },
  handle: {
    alignSelf: 'center',
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#D1D5DB',
    marginBottom: 10,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 46,
    borderRadius: 12,
    backgroundColor: SEARCH_BG,
    paddingHorizontal: 12,
    marginBottom: 8,
  },
  searchInput: {
    flex: 1,
    color: BLACK,
    fontSize: 16,
    fontFamily: fonts2026.sans,
    paddingVertical: 0,
  },
  list: { flex: 1 },
  loader: { marginTop: 20 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 66,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: LINE,
    paddingHorizontal: 4,
  },
  rowActive: { backgroundColor: '#F5EDFF' },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: AVATAR_GRAY,
  },
  nameCol: { flex: 1, gap: 5 },
  nameBar: {
    width: '62%',
    height: 14,
    borderRadius: 7,
    backgroundColor: NAME_BAR,
  },
  usernameText: {
    color: MUTED,
    fontSize: 13,
    fontFamily: fonts2026.sans,
  },
  rowAt: {
    color: PURPLE,
    fontSize: 22,
    fontFamily: fonts2026.sansBold,
  },
  emptyText: { color: MUTED, fontSize: 14, textAlign: 'center', paddingVertical: 24, fontFamily: fonts2026.sans },
  doneButton: {
    height: 52,
    borderRadius: 12,
    backgroundColor: PURPLE,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
  },
  doneButtonText: { color: WHITE, fontSize: 18, fontFamily: fonts2026.sansBold },
});
