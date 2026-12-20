import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as TouchableOpacity } from '@/components/SmartPressable';
import { Avatar } from '@/components/Avatar';
import { StoryRing } from '@/components/story/StoryRing';
import type { FeedStory, MediaSource } from '@/lib/feed';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useResponsive } from '@/hooks/useResponsive';
import { VerifiedBadge } from '@/components/verified/VerifiedBadge';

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
  const { width, gutter, small } = useLayout();
  const { storySize } = useResponsive();
  const mine = stories.find((story) => story.isMine);
  const mineIsClose = yourCloseFriendsStory || mine?.audience === 'close_friends';
  const others = stories.filter((story) => !story.isMine);

  // Tile and avatar follow the screen width: about 4 rings fit on a phone,
  // 6-7 on a tablet, as in the Instagram app.
  // Breakpoint size: 88 small, 96 normal, 100 large, 104 tablet, 112 large tablet.
  // The width guard keeps four rings on a narrow screen.
  const tile = Math.min(storySize, Math.max(76, Math.round(width / 3.7)));
  const avatar = Math.round(tile * 0.72);
  // The signed-in photo. A letter is only the last resort when there is none.
  const ownAvatar = (
    <Avatar
      source={mine?.author.avatar ?? yourAvatar}
      name={yourUsername || yourStoryLabel}
      size={avatar}
    />
  );

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={[
        styles.row,
        { paddingHorizontal: Math.max(gutter - 8, 4), borderBottomColor: theme.border },
      ]}>
      <View style={[styles.item, { width: tile }]}>
        <TouchableOpacity
          onPress={mine ? (onPressOwnStory ?? onAddStory) : onAddStory}
          accessibilityRole="button"
          accessibilityLabel={mine ? `View your story, ${yourUsername ?? ''}` : yourStoryLabel}>
        <View style={[styles.ringWrap, { width: tile, height: tile }]}>
          {/* Your own ring: green for a Close Friends story, otherwise the
              red-yellow gradient, so a just-posted story shows straight away. */}
          {mine || mineIsClose ? (
            // Your own ring: green for Close Friends, else the full gradient.
            <StoryRing
              size={avatar + 10}
              thickness={3}
              gap={2}
              backgroundColor={theme.background}
              color={mineIsClose ? theme.closeFriend : undefined}>
              {ownAvatar}
            </StoryRing>
          ) : (
            ownAvatar
          )}
        </View>
        <View style={styles.usernameRow}>
          <Text style={[styles.username, { color: theme.text, fontSize: small ? 11 : 13 }]} numberOfLines={1}>
            {mine ? yourUsername || yourStoryLabel : yourStoryLabel}
          </Text>
          {mine?.author.isVerified ? <VerifiedBadge username={mine.author.username} isVerified showUsername={false} size={12} /> : null}
        </View>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={onAddStory}
          accessibilityRole="button"
          accessibilityLabel="Add to your story"
          touchSize={28}
          style={[styles.plusTarget, { top: tile - 42 }]}>
          <View style={[styles.plusBadge, { backgroundColor: theme.accent, borderColor: theme.background }]}>
            <Text style={[styles.plusText, { color: theme.onAccent }]}>+</Text>
          </View>
        </TouchableOpacity>
      </View>

      {others.map((story) => {
        const closeFriendsStory = story.audience === 'close_friends';
        // A muted story is not hidden: it waits at the end with a grey ring.
        const dimmed = Boolean(mutedUsernames?.has(story.author.username));
        return (
        <TouchableOpacity
          key={story.id}
          style={[styles.item, { width: tile }]}
          onPress={() => onPressStory(story)}
          onLongPress={() => onLongPressStory?.(story)}
          delayLongPress={400}
          accessibilityRole="button"
          accessibilityLabel={story.author.username}>
          <View style={[styles.ringWrap, { width: tile, height: tile }]}>
            {/* Close Friends stories keep a solid green ring. Other unseen
                stories get the full gradient ring; seen stories grey. */}
            <StoryRing
              size={avatar + 10}
              thickness={3}
              gap={2}
              backgroundColor={theme.background}
              color={
                closeFriendsStory
                  ? (dimmed ? theme.border : theme.closeFriend)
                  : story.seen || dimmed
                    ? theme.border
                    : undefined
              }>
              <View style={dimmed ? styles.dimmed : undefined}>
                <Avatar source={story.author.avatar} name={story.author.username} size={avatar} />
              </View>
            </StoryRing>
          </View>
          <View style={styles.usernameRow}>
            <Text
              style={[styles.username, { color: dimmed ? theme.textMuted : theme.text }]}
              numberOfLines={1}>
              {story.author.username}
            </Text>
            {story.author.isVerified ? <VerifiedBadge username={story.author.username} isVerified showUsername={false} size={12} /> : null}
          </View>
        </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: {
    paddingVertical: 8,
    paddingRight: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  item: {
    marginLeft: 8,
    alignItems: 'center',
  },
  ringWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: {
    position: 'absolute',
    borderWidth: 3,
  },
  plusTarget: {
    position: 'absolute',
    right: 0,
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plusBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plusText: {
    fontSize: 17,
    fontWeight: '700',
    lineHeight: 19,
  },
  dimmed: { opacity: 0.45 },
  usernameRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3, marginTop: 8, maxWidth: '100%' },
  username: {
    marginTop: 0,
    fontSize: 12,
    textAlign: 'center',
    flexShrink: 1,
  },
});
