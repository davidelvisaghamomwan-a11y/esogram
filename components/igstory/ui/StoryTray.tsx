/**
 * The story row at the top of Home, drawn the Instagram way:
 *  - "Your story" first, with a blue + badge (or your ring when you have a story).
 *  - Others after it, in home-row order (same sort as orderStoryTray).
 *  - Unseen = gradient ring, seen = grey, close friends = green, muted = grey and last.
 *  - Each name sits under its ring, one line, cut with "…".
 *
 * Same props as components/StoryTray.tsx, so home can swap it in.
 */
import type { FeedStory, MediaSource } from '@/lib/feed';
import { orderStoryTray } from '@/lib/storyNavigation';
import { useTheme } from '@/lib/theme';
import { Avatar } from '@/components/Avatar';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useEffect, useState } from 'react';
import { StoryRing, type StoryRingState } from './StoryRing';

const RING_SIZE = 68;
const AVATAR_SIZE = 60;
const BADGE = 22;

export type IgStoryTrayProps = {
  stories: FeedStory[];
  me?: string | null;
  followingUsernames?: ReadonlySet<string>;
  seenOrder?: Record<string, number>;
  mutedUsernames?: ReadonlySet<string>;
  yourStoryLabel: string;
  yourAvatar?: MediaSource;
  yourUsername?: string;
  yourCloseFriendsStory?: boolean;
  onPressStory: (story: FeedStory) => void;
  onPressOwnStory?: () => void;
  onLongPressStory?: (story: FeedStory) => void;
  onAddStory: () => void;
};

export function IgStoryTray({
  stories,
  me,
  followingUsernames,
  seenOrder,
  mutedUsernames,
  yourStoryLabel,
  yourAvatar,
  yourUsername,
  yourCloseFriendsStory = false,
  onPressStory,
  onPressOwnStory,
  onLongPressStory,
  onAddStory,
}: IgStoryTrayProps) {
  const theme = useTheme();
  // Ring time-outs: re-sort every 30 seconds so a 24-hour story leaves the row.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const ordered = orderStoryTray(stories, {
    me,
    following: followingUsernames,
    muted: mutedUsernames,
    seenOrder,
    now,
  });
  const mine = ordered.find((story) => story.isMine || (Boolean(me) && story.author.username === me));
  const others = ordered.filter((story) => story !== mine);
  const ownRing: StoryRingState | null = yourCloseFriendsStory || mine?.audience === 'close_friends'
    ? 'close_friends'
    : mine
      ? mine.seen ? 'seen' : 'unseen'
      : null;

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={[styles.row, { borderBottomColor: theme.border }]}
    >
      <View style={styles.item}>
        <Pressable
          onPress={mine ? (onPressOwnStory ?? onAddStory) : onAddStory}
          accessibilityRole="button"
          accessibilityLabel={mine ? `View your story, ${yourUsername ?? ''}` : yourStoryLabel}
          style={styles.ringWrap}
        >
          {ownRing ? (
            <StoryRing state={ownRing} size={RING_SIZE}>
              <Avatar source={mine?.author.avatar ?? yourAvatar} name={yourUsername || yourStoryLabel} size={AVATAR_SIZE} />
            </StoryRing>
          ) : (
            <Avatar source={yourAvatar} name={yourUsername || yourStoryLabel} size={AVATAR_SIZE} />
          )}
          <View style={[styles.plus, { backgroundColor: theme.accent, borderColor: theme.background }]}>
            <Text style={[styles.plusText, { color: theme.onAccent }]}>+</Text>
          </View>
        </Pressable>
        <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
          {mine ? yourUsername || yourStoryLabel : yourStoryLabel}
        </Text>
      </View>

      {others.map((story) => {
        const username = story.author.username;
        const dimmed = Boolean(mutedUsernames?.has(username));
        const state: StoryRingState =
          story.audience === 'close_friends' ? 'close_friends' : dimmed || story.seen ? 'seen' : 'unseen';
        return (
          <View key={story.id} style={styles.item}>
            <Pressable
              onPress={() => onPressStory(story)}
              onLongPress={onLongPressStory ? () => onLongPressStory(story) : undefined}
              accessibilityRole="button"
              accessibilityLabel={`Story from ${username}`}
              style={[styles.ringWrap, dimmed ? styles.dimmed : null]}
            >
              <StoryRing state={state} size={RING_SIZE}>
                <Avatar source={story.author.avatar} name={username} size={AVATAR_SIZE} />
              </StoryRing>
            </Pressable>
            <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
              {username}
            </Text>
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: {
    paddingHorizontal: 10,
    paddingVertical: 10,
    gap: 12,
  },
  item: {
    width: RING_SIZE + 8,
    alignItems: 'center',
  },
  ringWrap: {
    width: RING_SIZE,
    height: RING_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dimmed: {
    opacity: 0.55,
  },
  plus: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: BADGE,
    height: BADGE,
    borderRadius: BADGE / 2,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plusText: {
    fontSize: 16,
    fontWeight: '700',
    lineHeight: 18,
  },
  name: {
    fontSize: 12,
    marginTop: 4,
    maxWidth: RING_SIZE + 8,
  },
});
