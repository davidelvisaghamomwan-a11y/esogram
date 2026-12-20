import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as TouchableOpacity } from '@/components/SmartPressable';
import { Avatar } from '@/components/Avatar';
import { StoryRing } from '@/components/story/StoryRing';
import type { FeedStory, MediaSource } from '@/lib/feed';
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
  mutedUsernames?: Set<string>;
};

function storyTime(story: FeedStory): number {
  const time = Date.parse(story.createdAt ?? '');
  return Number.isFinite(time) ? time : 0;
}

export function StoryTray({
  stories,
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
  // Seen rings use a grey that stays visible on both the white and black canvas.
  const seenRing = theme.isDark ? theme.borderStrong : theme.border;
  const mine = stories.find((story) => story.isMine);
  const mineIsClose = yourCloseFriendsStory || mine?.audience === 'close_friends';

  // Unseen stories come first, newest first. Seen and muted stories stay after
  // them with a grey ring. Your own story is always the first circle.
  const others = stories
    .filter((story) => !story.isMine)
    .sort((a, b) => {
      const aGrey = a.seen || Boolean(mutedUsernames?.has(a.author.username));
      const bGrey = b.seen || Boolean(mutedUsernames?.has(b.author.username));
      if (aGrey !== bGrey) return Number(aGrey) - Number(bGrey);
      return storyTime(b) - storyTime(a);
    });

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
          onPress={onAddStory}
          onLongPress={mine ? onPressOwnStory : undefined}
          delayLongPress={400}
          accessibilityRole="button"
          accessibilityLabel={mine ? `Add to your story. Long press to view your story` : yourStoryLabel}
          accessibilityHint={mine ? 'Opens Story mode in the picker. Long press to view your story.' : undefined}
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
            onPress={() => onPressStory(story)}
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
  plusTarget: {
    position: 'absolute',
    right: -6,
    top: 40,
    width: 48,
    height: 48,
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
