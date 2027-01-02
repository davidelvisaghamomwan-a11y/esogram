import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { rememberStoryOpenOrigin } from '@/lib/storyOpenOrigin';
import { SmartPressable as TouchableOpacity } from '@/components/SmartPressable';
import { Avatar } from '@/components/Avatar';
import { StoryRing } from '@/components/story/StoryRing';
import type { FeedStory, MediaSource } from '@/lib/feed';
import { orderStoryTray } from '@/lib/storyNavigation';
import { useTheme } from '@/lib/theme';
import {
  STORY_AVATAR_SIZE,
  STORY_ITEM_GAP,
  STORY_NAME_GAP,
  STORY_NAME_SIZE,
  STORY_RING_GAP,
  STORY_RING_SIZE,
  STORY_RING_THICKNESS,
  STORY_TRAY_EDGE,
} from '@/lib/layout';

type StoryTrayProps = {
  stories: FeedStory[];
  /** The signed-in username; their own ring is always first. */
  me?: string | null;
  /** Only people you follow can appear after your own ring. */
  followingUsernames?: ReadonlySet<string>;
  /** Username -> time that account's stories were finished. */
  seenOrder?: Record<string, number>;
  yourStoryLabel: string;
  onPressStory: (story: FeedStory) => void;
  onPressOwnStory?: () => void;
  onLongPressStory?: (story: FeedStory) => void;
  onAddStory: () => void;
  /** The signed-in avatar, shown in the "Your story" ring. */
  yourAvatar?: MediaSource;
  /** The signed-in handle, shown under the ring once a story is live. */
  yourUsername?: string;
  /** True when any live story of yours uses the Close Friends audience. */
  yourCloseFriendsStory?: boolean;
  /** Accounts muted for stories: their ring stays at the end, grey. */
  mutedUsernames?: ReadonlySet<string>;
};

export function StoryTray({
  stories,
  me,
  followingUsernames,
  seenOrder,
  yourStoryLabel,
  onPressStory,
  onPressOwnStory,
  onLongPressStory,
  onAddStory,
  yourAvatar,
  yourUsername,
  yourCloseFriendsStory = false,
  mutedUsernames,
}: StoryTrayProps) {
  const theme = useTheme();
  // Close the ring automatically when a story turns 24 hours old.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  // Seen rings use a grey that stays visible on both the white and black canvas.
  const seenRing = theme.isDark ? theme.borderStrong : theme.border;
  const ordered = orderStoryTray(stories, {
    me,
    following: followingUsernames,
    muted: mutedUsernames,
    seenOrder,
    now,
  });
  const mine = ordered.find(
    (story) => story.isMine || (Boolean(me) && story.author.username === me)
  );
  const others = ordered.filter((story) => story !== mine);
  const mineIsClose = yourCloseFriendsStory || mine?.audience === 'close_friends';

  // The signed-in photo. A letter is only the last resort when there is none.
  const ownAvatar = (
    <Avatar
      source={mine?.author.avatar ?? yourAvatar}
      name={yourUsername || yourStoryLabel}
      size={STORY_AVATAR_SIZE}
    />
  );
  const ownName = mine ? yourUsername || yourStoryLabel : yourStoryLabel;

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={[styles.row, { borderBottomColor: theme.border }]}>
      <View style={styles.item}>
        <TouchableOpacity
          onPress={(event) => {
            rememberStoryOpenOrigin(event.nativeEvent.pageX, event.nativeEvent.pageY);
            (mine ? (onPressOwnStory ?? onAddStory) : onAddStory)();
          }}
          accessibilityRole="button"
          accessibilityLabel={mine ? `View your story, ${yourUsername ?? ''}` : yourStoryLabel}
          accessibilityHint={mine ? undefined : 'Opens Story mode in the picker.'}
          style={styles.ringWrap}>
          {/* Your own ring: green for a Close Friends story, grey after you
              have seen it, otherwise the gradient, so a new story shows. */}
          {mine || mineIsClose ? (
            <StoryRing
              size={STORY_RING_SIZE}
              thickness={STORY_RING_THICKNESS}
              gap={STORY_RING_GAP}
              backgroundColor={theme.background}
              color={mineIsClose ? theme.closeFriend : mine?.seen ? seenRing : undefined}>
              {ownAvatar}
            </StoryRing>
          ) : (
            ownAvatar
          )}
        </TouchableOpacity>
        <View style={styles.usernameRow}>
          <Text style={[styles.username, { color: theme.text }]} numberOfLines={1}>
            {ownName}
          </Text>
        </View>
        <TouchableOpacity
          onPress={onAddStory}
          accessibilityRole="button"
          accessibilityLabel="Add to your story"
          touchSize={28}
          style={styles.plusTarget}>
          <View style={[styles.plusBadge, { backgroundColor: theme.accent, borderColor: theme.background }]}>
            <Text style={[styles.plusText, { color: theme.onAccent }]}>+</Text>
          </View>
        </TouchableOpacity>
      </View>

      {others.map((story) => {
        const closeFriendsStory = story.audience === 'close_friends';
        // A muted story is not hidden: it waits after the unseen stories grey.
        const dimmed = Boolean(mutedUsernames?.has(story.author.username));
        return (
          <TouchableOpacity
            key={story.id}
            style={styles.item}
            onPress={(event) => {
              rememberStoryOpenOrigin(event.nativeEvent.pageX, event.nativeEvent.pageY);
              onPressStory(story);
            }}
            onLongPress={() => onLongPressStory?.(story)}
            delayLongPress={400}
            accessibilityRole="button"
            accessibilityLabel={story.author.username}>
            <View style={styles.ringWrap}>
              {/* Close Friends stories keep a solid green ring. Other unseen
                  stories get the gradient ring; seen stories grey. */}
              <StoryRing
                size={STORY_RING_SIZE}
                thickness={STORY_RING_THICKNESS}
                gap={STORY_RING_GAP}
                backgroundColor={theme.background}
                color={
                  closeFriendsStory
                    ? dimmed
                      ? seenRing
                      : theme.closeFriend
                    : story.seen || dimmed
                      ? seenRing
                      : undefined
                }>
                <View style={dimmed ? styles.dimmed : undefined}>
                  <Avatar
                    source={story.author.avatar}
                    name={story.author.username}
                    size={STORY_AVATAR_SIZE}
                  />
                </View>
              </StoryRing>
            </View>
            <View style={styles.usernameRow}>
              <Text
                style={[styles.username, { color: dimmed ? theme.textMuted : theme.text }]}
                numberOfLines={1}>
                {story.author.username}
              </Text>
            </View>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: {
    paddingLeft: STORY_TRAY_EDGE,
    paddingRight: STORY_TRAY_EDGE,
    paddingVertical: 8,
    gap: STORY_ITEM_GAP,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  // The item is exactly as wide as the story circle, so the 12sp name below
  // truncates to the circle width and the 14dp gap sits between circles only.
  item: {
    width: STORY_RING_SIZE,
    alignItems: 'center',
  },
  ringWrap: {
    width: STORY_RING_SIZE,
    height: STORY_RING_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Only the badge corner opens Create. The old 48px box (plus hitSlop)
  // covered the middle of the ring, so a tap on the avatar opened the camera.
  plusTarget: {
    position: 'absolute',
    right: -8,
    top: 46,
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plusBadge: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plusText: {
    fontSize: 19,
    fontWeight: '700',
    lineHeight: 21,
  },
  dimmed: { opacity: 0.45 },
  usernameRow: {
    width: STORY_RING_SIZE,
    marginTop: STORY_NAME_GAP,
    alignItems: 'center',
    justifyContent: 'center',
  },
  username: {
    width: STORY_RING_SIZE,
    fontSize: STORY_NAME_SIZE,
    lineHeight: 16,
    textAlign: 'center',
  },
});
