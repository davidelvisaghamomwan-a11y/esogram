import { EMPTY_ARRAY } from '@/lib/stableEmpty';
/**
 * Esogram STORY — LIVE STORY VIEWER (new design, MAIN; Your Story).
 *
 *   ┌──────────────────────────────────┐
 *   │ ▬▬▬▬ ──── ──── ────              │  progress: WHITE filled, #4B5563 rest
 *   │ (●) Your Story  2h            ✕  │  avatar #4B4B4B, white name, gray time
 *   │    ┌──────────────────────┐      │
 *   │    │ 🌐 Everyone | 24h    │      │  badge #2A2A2A pill, BLUE #2196F3 globe
 *   │    └──────────────────────┘      │
 *   │   ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐   │
 *   │   │        (camera)         │   │  EMPTY user photo placeholder:
 *   │   │ USER PHOTO WILL GO HERE  │   │  #2A2A2A, dashed border
 *   │   │         - EMPTY         │   │
 *   │   └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘   │
 *   │ [ Send message        ] ❤️  ✈  │  black bar, gray border; RED #EF4444 heart;
 *   └──────────────────────────────────┘  WHITE paper plane
 *
 * No photo is hardcoded. The box is empty unless the user's own photo URI is
 * passed from the Editor/flow; then that photo shows in the box.
 *
 * Controls: tap right = next story (last → Feed), tap left = previous story
 * (first → Feed), swipe up = Story Insights (viewers), X = Feed (or Profile
 * where the poster came from), avatar/name = Profile, heart = like, plane =
 * send the story as a DM, message bar = reply as a DM. After 24 hours the
 * story opens the Archive.
 */
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ShareSheet, type SharePerson } from '@/components/share/ShareSheet';
import { liveStories } from '@/lib/storyNavigation';
import { useDmStore } from '@/store/dmStore';
import { useNotificationStore } from '@/store/notificationStore';
import { useProfileStore } from '@/store/profileStore';
import { useStoryStore } from '@/store/storyStore';
import { peekStoryAudienceDraft } from '../navigation/storyAudienceDraft';
import { fonts2026 } from '../theme/fonts2026';

const BLACK = '#000000';
const WHITE = '#FFFFFF';
const GRAY = '#9CA3AF';
const BAR_OFF = '#4B5563';
const AVATAR_GRAY = '#4B4B4B';
const BADGE_BG = '#2A2A2A';
const BLUE = '#2196F3';
const RED = '#EF4444';
const BOX_BG = '#2A2A2A';
const BOX_BORDER = '#6B7280';
const SEND_BORDER = '#4B5563';
const SEGMENTS = 4;

function flash(message: string) {
  useNotificationStore.getState().flash(message);
}

export default function StoryViewer() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{
    photoUri?: string;
    from?: string;
    audience?: string;
    username?: string;
  }>();
  const userSelectedPhoto =
    typeof params.photoUri === 'string' && params.photoUri ? params.photoUri : null;
  const fromProfile = params.from === 'profile';

  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const owner = (typeof params.username === 'string' && params.username) || me || 'you';
  const isMine = !me || owner === me;
  const settings = useStoryStore((state) => state.settings);
  const likedMap = useStoryStore((state) => state.liked);
  const allStories = useStoryStore((state) => (me ? state.stories[me] ?? EMPTY_ARRAY : EMPTY_ARRAY));

  const stories = useMemo(() => liveStories(allStories), [allStories]);
  const [index, setIndex] = useState(0);
  const current = stories[Math.min(index, Math.max(0, stories.length - 1))];
  const story = current ?? null;
  const storyCount = Math.max(1, stories.length);

  const audience: 'everyone' | 'close_friends' =
    params.audience === 'close_friends' ||
    (params.audience !== 'everyone' && peekStoryAudienceDraft()?.type === 'close_friends')
      ? 'close_friends'
      : 'everyone';

  const [localLiked, setLocalLiked] = useState(false);
  const liked = story ? Boolean(likedMap[story.id]) : localLiked;
  const [message, setMessage] = useState('');
  const [shareOpen, setShareOpen] = useState(false);
  const repliesOff = settings.replies === 'off';

  const postedAt = useMemo(() => {
    if (!story) return '2h';
    const hours = Math.max(1, Math.floor((Date.now() - new Date(story.createdAt).getTime()) / 3_600_000));
    return `${Math.min(24, hours)}h`;
  }, [story]);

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

  /* ---------------- Navigation ---------------- */
  const goFeed = useCallback(() => {
    router.replace('/home' as never);
  }, []);

  const goProfile = useCallback(() => {
    router.push(`/profile/${encodeURIComponent(owner)}` as never);
  }, [owner]);

  const goInsights = useCallback(() => {
    // Swipe up on your own story opens the new Viewers page.
    if (isMine) router.push('/story/story-viewers' as never);
  }, [isMine]);

  const goNext = useCallback(() => {
    if (index + 1 < stories.length) {
      setIndex(index + 1);
      return;
    }
    // Last story: back to Feed.
    goFeed();
  }, [index, stories.length, goFeed]);

  const goPrev = useCallback(() => {
    if (index > 0) {
      setIndex(index - 1);
      return;
    }
    // First story: back to Feed.
    goFeed();
  }, [index, goFeed]);

  const onClose = () => {
    // X goes back to Profile when opened there, otherwise to Feed.
    if (fromProfile && me) router.replace(`/profile/${encodeURIComponent(me)}` as never);
    else router.replace('/home' as never);
  };

  /* ---------------- Photo taps + swipe up ---------------- */
  const boxW = useRef(1);
  const touchStart = useRef({ x: 0, y: 0 });
  const photoPan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (event) => {
          touchStart.current = {
            x: event.nativeEvent.locationX,
            y: event.nativeEvent.locationY,
          };
        },
        onPanResponderRelease: (_event, gesture) => {
          // Swipe up: viewers list (Story Insights) for your own story.
          if (gesture.dy < -50 && Math.abs(gesture.dy) > Math.abs(gesture.dx)) {
            goInsights();
            return;
          }
          if (Math.abs(gesture.dx) < 12 && Math.abs(gesture.dy) < 12) {
            if (touchStart.current.x < boxW.current / 2) goPrev();
            else goNext();
          }
        },
      }),
    [goInsights, goPrev, goNext],
  );

  /* ---------------- Heart / reply / share ---------------- */
  const onHeart = () => {
    if (story) useStoryStore.getState().toggleLike(story.id);
    else setLocalLiked((value) => !value);
  };

  const sendMessage = () => {
    const text = message.trim();
    if (!text || repliesOff) return;
    if (!owner) {
      flash('Could not open a chat');
      return;
    }
    const dm = useDmStore.getState();
    const threadId = dm.ensureThreadWith(owner);
    if (!threadId) {
      flash('Could not open a chat');
      return;
    }
    dm.send(threadId, {
      kind: 'story',
      text,
      storyId: story?.id,
      username: owner,
      media: userSelectedPhoto ?? undefined,
    });
    setMessage('');
    flash('Message sent');
  };

  const sharePeople: SharePerson[] = useMemo(
    () =>
      Object.values(users)
        .filter((person) => person.username !== me && person.username !== owner)
        .map((person) => ({
          username: person.username,
          name: person.displayName,
          avatar: person.avatar,
        })),
    [users, me, owner],
  );

  const sendStoryTo = (username: string) => {
    const dm = useDmStore.getState();
    const threadId = dm.ensureThreadWith(username);
    if (!threadId) {
      flash('Could not open a chat');
      return;
    }
    dm.send(threadId, {
      kind: 'story',
      storyId: story?.id,
      username: owner,
      media: userSelectedPhoto ?? undefined,
    });
    flash(`Sent to @${username}`);
  };

  const filledSegments = Math.min(SEGMENTS, index + 1);

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={[styles.inner, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 10 }]}>
        {/* Progress bar: WHITE filled, #4B5563 unfilled */}
        <View style={styles.progressRow}>
          {Array.from({ length: SEGMENTS }).map((_, i) => (
            <Pressable
              key={i}
              style={styles.progressTrack}
              onPress={() => {
                if (i < storyCount) setIndex(i);
                else goFeed();
              }}
              accessibilityRole="button"
              accessibilityLabel={`Story ${i + 1} of ${SEGMENTS}`}>
              <View
                style={[
                  styles.progressFill,
                  { width: i < filledSegments ? '100%' : '0%', backgroundColor: WHITE },
                ]}
              />
            </Pressable>
          ))}
        </View>

        {/* Header: avatar, Your Story, 2h, X */}
        <View style={styles.header}>
          <Pressable
            style={styles.headerLeft}
            onPress={goProfile}
            accessibilityRole="button"
            accessibilityLabel={`Open ${owner}'s profile`}>
            <View style={styles.avatarRing}>
              <View style={styles.avatar} />
            </View>
            <Text style={styles.username}>Your Story</Text>
            <Text style={styles.postedAt}>{postedAt}</Text>
          </Pressable>
          <Pressable
            style={styles.closeBtn}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close story">
            <Ionicons name="close" size={32} color={WHITE} />
          </Pressable>
        </View>

        {/* Badge: globe + Everyone | 24h */}
        <View style={styles.badgeRow}>
          <View style={styles.badge}>
            <Ionicons
              name={audience === 'close_friends' ? 'star' : 'earth'}
              size={18}
              color={audience === 'close_friends' ? '#22C55E' : BLUE}
            />
            <Text style={styles.badgeText}>
              {audience === 'close_friends' ? 'Close Friends' : 'Everyone'}
            </Text>
            <View style={styles.badgeDivider} />
            <Text style={styles.badgeHours}>24h</Text>
          </View>
        </View>

        {/* Middle: empty user photo placeholder (tap sides = prev/next, swipe up = insights) */}
        <View style={styles.photoArea}>
          <View
            style={styles.photoBox}
            onLayout={(event) => {
              boxW.current = Math.max(1, event.nativeEvent.layout.width);
            }}
            {...photoPan.panHandlers}>
            {userSelectedPhoto ? (
              <Image source={{ uri: userSelectedPhoto }} style={styles.userPhoto} resizeMode="cover" />
            ) : (
              <View style={styles.emptyPhoto} pointerEvents="none">
                <Ionicons name="camera-outline" size={62} color={BOX_BORDER} />
                <Text style={styles.emptyText}>{'USER PHOTO WILL GO HERE -\nEMPTY'}</Text>
              </View>
            )}
          </View>
        </View>

        {/* Bottom: message bar, RED heart, WHITE paper plane */}
        <View style={styles.bottomRow}>
          <View style={styles.messageBar}>
            <TextInput
              value={message}
              onChangeText={setMessage}
              editable={!repliesOff}
              placeholder={repliesOff ? 'Replies are turned off' : 'Send message'}
              placeholderTextColor={GRAY}
              style={styles.messageInput}
              returnKeyType="send"
              onSubmitEditing={sendMessage}
              accessibilityLabel="Send message"
            />
          </View>
          <Pressable
            style={styles.iconBtn}
            onPress={onHeart}
            accessibilityRole="button"
            accessibilityLabel={liked ? 'Unlike story' : 'Like story'}>
            <Ionicons name={liked ? 'heart' : 'heart-outline'} size={32} color={RED} />
          </Pressable>
          <Pressable
            style={styles.iconBtn}
            onPress={() => setShareOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="Share story">
            <Ionicons name="paper-plane-outline" size={30} color={WHITE} />
          </Pressable>
        </View>
      </View>

      {/* Send to friends list: pick a friend > send the story as a DM */}
      <ShareSheet
        visible={shareOpen}
        onClose={() => setShareOpen(false)}
        people={sharePeople}
        onSendTo={sendStoryTo}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: BLACK,
  },
  inner: {
    flex: 1,
    paddingHorizontal: 14,
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 8,
  },
  progressTrack: {
    flex: 1,
    height: 4,
    borderRadius: 2,
    backgroundColor: BAR_OFF,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 2,
  },
  header: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  avatarRing: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    borderColor: '#555555',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: AVATAR_GRAY,
  },
  username: {
    color: WHITE,
    fontSize: 19,
    fontFamily: fonts2026.sansBold,
  },
  postedAt: {
    color: GRAY,
    fontSize: 16,
    fontFamily: fonts2026.sans,
  },
  closeBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeRow: {
    marginTop: 16,
    alignItems: 'center',
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: BADGE_BG,
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  badgeText: {
    color: WHITE,
    fontSize: 16,
    fontFamily: fonts2026.sansSemiBold,
  },
  badgeDivider: {
    width: 1,
    height: 18,
    backgroundColor: '#6B7280',
    marginHorizontal: 2,
  },
  badgeHours: {
    color: WHITE,
    fontSize: 16,
    fontFamily: fonts2026.sans,
  },
  photoArea: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
  },
  photoBox: {
    width: '72%',
    maxWidth: 340,
    aspectRatio: 0.68,
    borderRadius: 20,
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
    gap: 14,
    paddingHorizontal: 16,
  },
  emptyText: {
    color: GRAY,
    fontSize: 14,
    lineHeight: 20,
    letterSpacing: 0.6,
    textAlign: 'center',
    fontFamily: fonts2026.sansMedium,
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  messageBar: {
    flex: 1,
    height: 56,
    borderRadius: 28,
    borderWidth: 1.5,
    borderColor: SEND_BORDER,
    backgroundColor: BLACK,
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  messageInput: {
    color: WHITE,
    fontSize: 17,
    fontFamily: fonts2026.sans,
    paddingVertical: 0,
  },
  iconBtn: {
    width: 44,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
