import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import type { FeedStory, MediaSource } from '@/lib/feed';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useResponsive } from '@/hooks/useResponsive';

type StoryTrayProps = {
  stories: FeedStory[];
  yourStoryLabel: string;
  onPressStory: (story: FeedStory) => void;
  onLongPressStory?: (story: FeedStory) => void;
  onAddStory: () => void;
  /** The signed-in avatar, shown in the "Your story" ring. */
  yourAvatar?: MediaSource;
  /** True when any live story of yours uses the Close Friends audience. */
  yourCloseFriendsStory?: boolean;
};

export function StoryTray({
  stories,
  yourStoryLabel,
  onPressStory,
  onLongPressStory,
  onAddStory,
  yourAvatar,
  yourCloseFriendsStory = false,
}: StoryTrayProps) {
  const theme = useTheme();
  const { width, gutter, small } = useLayout();
  const { storySize } = useResponsive();
  const mine = stories.find((story) => story.isMine);
  const mineIsClose = yourCloseFriendsStory || mine?.audience === 'close_friends';
  const others = stories.filter((story) => !story.isMine);

  // Tile and avatar follow the screen width: 5 fit on a phone, 6-7 on a tablet.
  // Breakpoint size: 60 small, 65 normal, 70 large, 75 tablet, 80 large tablet.
  // The width guard keeps five rings on a narrow screen.
  const tile = Math.min(storySize, Math.max(54, Math.round(width / 5.4)));
  const avatar = Math.round(tile * 0.76);

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={[
        styles.row,
        { paddingHorizontal: Math.max(gutter - 8, 4), borderBottomColor: theme.border },
      ]}>
      <TouchableOpacity
        style={[styles.item, { width: tile }]}
        onPress={onAddStory}
        accessibilityRole="button"
        accessibilityLabel={yourStoryLabel}>
        <View style={[styles.ringWrap, { width: tile, height: tile }]}>
          {mineIsClose ? (
            <View
              style={[
                styles.ring,
                {
                  width: avatar + 6,
                  height: avatar + 6,
                  borderRadius: (avatar + 6) / 2,
                  borderColor: theme.closeFriend,
                },
              ]}
            />
          ) : null}
          <Avatar source={mine?.author.avatar ?? yourAvatar} name={yourStoryLabel} size={avatar} />
          <View
            style={[
              styles.plusBadge,
              { backgroundColor: theme.accent, borderColor: theme.background },
            ]}>
            <Text style={[styles.plusText, { color: theme.onAccent }]}>+</Text>
          </View>
        </View>
        <Text style={[styles.username, { color: theme.text, fontSize: small ? 10 : 12 }]} numberOfLines={1}>
          {yourStoryLabel}
        </Text>
      </TouchableOpacity>

      {others.map((story) => {
        const closeFriendsStory = story.audience === 'close_friends';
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
            <View
              style={[
                styles.ring,
                {
                  width: avatar + 6,
                  height: avatar + 6,
                  borderRadius: (avatar + 6) / 2,
                  // Close Friends stories keep a solid green ring. Other unseen
                  // stories get the four-colour gradient; seen stories grey.
                  borderTopColor: closeFriendsStory
                    ? theme.closeFriend
                    : story.seen
                      ? theme.border
                      : '#F9CE34',
                  borderRightColor: closeFriendsStory
                    ? theme.closeFriend
                    : story.seen
                      ? theme.border
                      : '#EE2A7B',
                  borderBottomColor: closeFriendsStory
                    ? theme.closeFriend
                    : story.seen
                      ? theme.border
                      : '#6228D7',
                  borderLeftColor: closeFriendsStory
                    ? theme.closeFriend
                    : story.seen
                      ? theme.border
                      : '#EE2A7B',
                },
              ]}
            />
            <Avatar source={story.author.avatar} name={story.author.username} size={avatar} />
          </View>
          <Text style={[styles.username, { color: theme.text }]} numberOfLines={1}>
            {story.author.username}
          </Text>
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
    borderWidth: 2,
  },
  plusBadge: {
    position: 'absolute',
    right: 2,
    bottom: 2,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plusText: {
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 15,
  },
  username: {
    marginTop: 6,
    fontSize: 11,
    textAlign: 'center',
    width: '100%',
  },
});
