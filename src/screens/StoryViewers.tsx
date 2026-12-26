import { EMPTY_ARRAY } from '@/lib/stableEmpty';
/**
 * Esogram STORY — VIEWERS Page (new design, MAIN; owner only, inside Story Flow).
 *
 *   ┌──────────────────────────────────┐
 *   │ <            Viewers         (👁) │  white #FFFFFF, black title + eye
 *   ├──────────────────────────────────┤
 *   │ ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐  │
 *   │ │          (camera)           │  │  EMPTY user photo placeholder:
 *   │ │       USER PHOTO            │  │  #F3F4F6, dashed border, tap goes
 *   │ │ WILL GO HERE - EMPTY        │  │  to the full-screen StoryViewer
 *   │ └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘  │
 *   │  👁 128 Views   |   ❤ 24 Likes   │  BLUE #2196F3 eye, RED #EF4444 heart,
 *   │ [ 🔍 Search                  ]   │  #F3F4F6 bar, #9CA3AF placeholder
 *   │ (gray) Viewer 1    2h   ♥        │  gray #D1D5DB avatar (no face),
 *   │ (gray) Viewer 2    2h   ♥        │  gray time, RED #EF4444 heart outline
 *   │ (gray) Viewer 3    5h   ♥        │  (filled = viewer liked the story)
 *   │ (gray) Viewer 4    5h   ♥        │
 *   │ [ + Add to Highlights ] [Delete] │  YELLOW #FACC15 / #FECACA + #EF4444
 *   └──────────────────────────────────┘
 *
 * No photo is hardcoded. The box is empty unless the user's own photo URI is
 * passed from the story flow; then that photo shows in the box.
 *
 * Only the owner sees this page. Views and likes come from the owner's story
 * viewer store. Nothing here is shown for someone else's story.
 * storyViewers = { storyId, views, likes, viewers, cameFrom: 'StoryViewer',
 *                  nextPage: 'HighlightsPicker' }
 */
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  Modal,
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
import { useStoryViewersStore } from '@/store/storyViewersStore';
import { fonts2026 } from '../theme/fonts2026';

const WHITE = '#FFFFFF';
const BLACK = '#000000';
const GRAY = '#9CA3AF';
const BLUE = '#2196F3';
const RED = '#EF4444';
const SEARCH_BG = '#F3F4F6';
const AVATAR_GRAY = '#D1D5DB';
const LINE = '#E5E7EB';
const BOX_BG = '#F3F4F6';
const BOX_BORDER = '#D1D5DB';
const HIGHLIGHT_BG = '#FACC15';
const DELETE_BG = '#FECACA';

function flash(message: string) {
  useNotificationStore.getState().flash(message);
}

export default function StoryViewers() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ photoUri?: string; storyId?: string }>();
  const userSelectedPhoto =
    typeof params.photoUri === 'string' && params.photoUri ? params.photoUri : null;

  const me = useProfileStore((state) => state.me);
  const allStories = useStoryStore((state) => (me ? state.stories[me] ?? EMPTY_ARRAY : EMPTY_ARRAY));
  const stories = useMemo(() => liveStories(allStories), [allStories]);
  const story = useMemo(() => {
    if (typeof params.storyId === 'string' && params.storyId) {
      return allStories.find((item) => item.id === params.storyId || item.remoteId === params.storyId) ?? null;
    }
    return stories[0] ?? allStories[0] ?? null;
  }, [params.storyId, allStories, stories]);

  const storyId = story?.id ?? '';
  const viewerRows = useStoryViewersStore((state) => (storyId ? state.viewers[storyId] : undefined));
  const likeRows = useStoryViewersStore((state) => (storyId ? state.likes[storyId] : undefined));
  const ensure = useStoryViewersStore((state) => state.ensure);

  useEffect(() => {
    if (story && me && story.username === me) ensure(story.id);
  }, [story, me, ensure]);

  const [query, setQuery] = useState('');
  const [manualLikes, setManualLikes] = useState<string[]>([]);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const deleting = useRef(false);

  // Viewers are only kept for 48 hours.
  const detailsExpired = useMemo(() => {
    if (!story) return false;
    const createdAt = new Date(story.createdAt).getTime();
    return Number.isFinite(createdAt) && Date.now() - createdAt > 48 * 3_600_000;
  }, [story]);

  const rows = useMemo(() => {
    if (detailsExpired) return [];
    const list = viewerRows ?? [];
    return [...list].sort((a, b) => {
      // Most interacted (liked) first, then most recent viewer.
      const likedDiff = Number(b.liked) - Number(a.liked);
      if (likedDiff !== 0) return likedDiff;
      return new Date(b.viewedAtTimestamp).getTime() - new Date(a.viewedAtTimestamp).getTime();
    });
  }, [viewerRows, detailsExpired]);

  // storyViewers data read by this page.
  const storyViewers = {
    storyId: story?.id ?? 'story1',
    views: detailsExpired ? 0 : (viewerRows?.length ?? 0),
    likes: likeRows?.length ?? 0,
    viewers: rows.map((row) => row.username),
    cameFrom: 'StoryViewer',
    nextPage: 'HighlightsPicker',
  };

  const visibleRows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter(
      (row) =>
        row.username.toLowerCase().includes(needle) ||
        row.name.toLowerCase().includes(needle),
    );
  }, [rows, query]);

  /* ---------------- After 24 hours: open the Archive ---------------- */
  useEffect(() => {
    if (!story || !me) return;
    const createdAt = new Date(story.createdAt).getTime();
    if (!Number.isFinite(createdAt)) return;
    const remaining = createdAt + 24 * 3_600_000 - Date.now();
    if (remaining <= 0) return;
    const timer = setTimeout(() => {
      router.replace(`/profile/${encodeURIComponent(me)}/archive/stories` as never);
    }, remaining + 500);
    return () => clearTimeout(timer);
  }, [story, me]);

  const goStoryViewer = () => {
    // Back < and the photo preview both open your live story.
    router.replace({
      pathname: '/story/viewer',
      params: userSelectedPhoto ? { photoUri: userSelectedPhoto } : {},
    } as never);
  };

  const onViewerPress = (username: string) => {
    router.push(`/profile/${encodeURIComponent(username)}` as never);
  };

  const onHeartPress = (username: string, liked: boolean) => {
    if (liked || manualLikes.includes(username)) {
      // Only the viewer can unlike; tapping again does nothing.
      return;
    }
    setManualLikes((current) => [...current, username]);
    flash('Liked your story');
  };

  const openHighlights = () => {
    // Add to Highlights opens the new Highlights picker.
    router.push({
      pathname: '/story/highlights-picker',
      params: {
        ...(story ? { storyId: story.remoteId ?? story.id } : {}),
        ...(userSelectedPhoto ? { photoUri: userSelectedPhoto } : {}),
      },
    } as never);
  };

  const confirmDelete = async () => {
    if (deleting.current) return;
    deleting.current = true;
    try {
      if (story) await useStoryStore.getState().deleteStory(story.id);
      setDeleteOpen(false);
      router.replace('/home' as never);
    } finally {
      deleting.current = false;
    }
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {/* Top bar: back <, Viewers, eye icon */}
      <View style={styles.topBar}>
        <Pressable
          style={styles.topIcon}
          onPress={goStoryViewer}
          accessibilityRole="button"
          accessibilityLabel="Back to your story">
          <Ionicons name="chevron-back" size={30} color={BLACK} />
        </Pressable>
        <Text style={styles.topTitle}>Viewers</Text>
        <Pressable
          style={styles.topIcon}
          onPress={goStoryViewer}
          accessibilityRole="button"
          accessibilityLabel="Open your story">
          <Ionicons name="eye" size={26} color={BLACK} />
        </Pressable>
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
              <Text style={styles.emptyTitle}>USER PHOTO</Text>
              <Text style={styles.emptyText}>WILL GO HERE - EMPTY</Text>
            </View>
          )}
        </Pressable>

        {/* Stats: 128 Views | 24 Likes */}
        <View style={styles.statsRow}>
          <View style={styles.stat}>
            <Ionicons name="eye" size={20} color={BLUE} />
            <Text style={styles.statNumber}>{storyViewers.views}</Text>
            <Text style={styles.statLabel}>Views</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.stat}>
            <Ionicons name="heart" size={20} color={RED} />
            <Text style={styles.statNumber}>{storyViewers.likes}</Text>
            <Text style={styles.statLabel}>Likes</Text>
          </View>
        </View>

        {/* Search bar: stay on this page, filter by name */}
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
            accessibilityLabel="Search viewers"
          />
        </View>

        {/* Viewer rows: tap = profile, heart = liked by viewer (tap does nothing after) */}
        {detailsExpired ? (
          <Text style={styles.emptyList}>Viewer details are only kept for 48 hours.</Text>
        ) : visibleRows.length === 0 ? (
          <Text style={styles.emptyList}>
            {query.trim() ? 'No viewers match that search.' : 'No viewers yet.'}
          </Text>
        ) : (
          visibleRows.map((row) => {
            const liked = row.liked || manualLikes.includes(row.username);
            return (
              <Pressable
                key={row.id}
                style={styles.personRow}
                onPress={() => onViewerPress(row.username)}
                accessibilityRole="button"
                accessibilityLabel={`Open ${row.username}'s profile`}>
                <View style={styles.avatar} />
                <Text style={styles.personName} numberOfLines={1}>
                  {row.username}
                </Text>
                <Text style={styles.time}>{row.viewedAt.replace(' ago', '')}</Text>
                <Pressable
                  style={styles.heartBtn}
                  onPress={() => onHeartPress(row.username, liked)}
                  accessibilityRole="button"
                  accessibilityLabel={
                    liked ? `${row.username} liked your story` : `${row.username} did not like your story`
                  }>
                  <Ionicons
                    name={liked ? 'heart' : 'heart-outline'}
                    size={26}
                    color={RED}
                  />
                </Pressable>
              </Pressable>
            );
          })
        )}
      </ScrollView>

      {/* Bottom: Add to Highlights (YELLOW), Delete (light RED) */}
      <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
        <Pressable
          style={styles.highlightBtn}
          onPress={openHighlights}
          accessibilityRole="button"
          accessibilityLabel="Add to Highlights">
          <Ionicons name="add-circle-outline" size={21} color={WHITE} />
          <Text style={styles.highlightText}>Add to Highlights</Text>
        </Pressable>
        <Pressable
          style={styles.deleteBtn}
          onPress={() => setDeleteOpen(true)}
          accessibilityRole="button"
          accessibilityLabel="Delete story">
          <Ionicons name="trash-outline" size={20} color={RED} />
          <Text style={styles.deleteText}>Delete</Text>
        </Pressable>
      </View>

      {/* Popup: Are you sure? Delete this story? [Cancel / Delete] */}
      <Modal visible={deleteOpen} transparent animationType="fade" onRequestClose={() => setDeleteOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Are you sure?</Text>
            <Text style={styles.modalText}>Delete this story?</Text>
            <View style={styles.modalBtns}>
              <Pressable
                style={styles.modalCancel}
                onPress={() => setDeleteOpen(false)}
                accessibilityRole="button"
                accessibilityLabel="Cancel">
                <Text style={styles.modalCancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={styles.modalDelete}
                onPress={() => void confirmDelete()}
                accessibilityRole="button"
                accessibilityLabel="Delete story">
                <Text style={styles.modalDeleteText}>Delete</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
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
  topIcon: {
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
    paddingBottom: 16,
  },
  photoBox: {
    marginTop: 6,
    height: 210,
    borderRadius: 16,
    backgroundColor: BOX_BG,
    borderWidth: 1.5,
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
    gap: 6,
  },
  emptyTitle: {
    color: GRAY,
    fontSize: 19,
    letterSpacing: 0.4,
    fontFamily: fonts2026.sans,
  },
  emptyText: {
    color: GRAY,
    fontSize: 15,
    letterSpacing: 0.3,
    fontFamily: fonts2026.sansMedium,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: LINE,
  },
  stat: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  statNumber: {
    color: BLACK,
    fontSize: 20,
    fontFamily: fonts2026.sansBold,
  },
  statLabel: {
    color: GRAY,
    fontSize: 17,
    fontFamily: fonts2026.sans,
  },
  statDivider: {
    width: StyleSheet.hairlineWidth,
    height: 28,
    backgroundColor: LINE,
  },
  searchBar: {
    marginTop: 14,
    marginBottom: 6,
    height: 48,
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
  personRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 76,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: LINE,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: AVATAR_GRAY,
  },
  personName: {
    flex: 1,
    color: BLACK,
    fontSize: 19,
    fontFamily: fonts2026.sansMedium,
  },
  time: {
    color: GRAY,
    fontSize: 16,
    fontFamily: fonts2026.sans,
  },
  heartBtn: {
    width: 38,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyList: {
    color: GRAY,
    fontSize: 15,
    fontFamily: fonts2026.sans,
    textAlign: 'center',
    paddingVertical: 24,
  },
  footer: {
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 10,
    backgroundColor: WHITE,
  },
  highlightBtn: {
    flex: 1.15,
    height: 52,
    borderRadius: 12,
    backgroundColor: HIGHLIGHT_BG,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 8,
  },
  highlightText: {
    color: BLACK,
    fontSize: 15,
    fontFamily: fonts2026.sansBold,
  },
  deleteBtn: {
    flex: 1,
    height: 52,
    borderRadius: 12,
    backgroundColor: DELETE_BG,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  deleteText: {
    color: RED,
    fontSize: 17,
    fontFamily: fonts2026.sansSemiBold,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  modalCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: WHITE,
    borderRadius: 18,
    paddingHorizontal: 22,
    paddingTop: 22,
    paddingBottom: 16,
  },
  modalTitle: {
    color: BLACK,
    fontSize: 20,
    fontFamily: fonts2026.sansBold,
    textAlign: 'center',
  },
  modalText: {
    color: '#4B5563',
    fontSize: 16,
    fontFamily: fonts2026.sans,
    textAlign: 'center',
    marginTop: 6,
  },
  modalBtns: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 20,
  },
  modalCancel: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    backgroundColor: SEARCH_BG,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelText: {
    color: BLACK,
    fontSize: 16,
    fontFamily: fonts2026.sansSemiBold,
  },
  modalDelete: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    backgroundColor: RED,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalDeleteText: {
    color: WHITE,
    fontSize: 16,
    fontFamily: fonts2026.sansBold,
  },
});
