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

  // Tile and avatar follow the screen width: about 4 rings fit on a phone,
  // 6-7 on a tablet, as in the Instagram app.
  // Breakpoint size: 88 small, 96 normal, 100 large, 104 tablet, 112 large tablet.
  // The width guard keeps four rings on a narrow screen.
  const tile = Math.min(storySize, Math.max(76, Math.round(width / 3.7)));
  const avatar = Math.round(tile * 0.72);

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
          {/* Your own ring: green for a Close Friends story, otherwise the
              red-yellow gradient, so a just-posted story shows straight away. */}
          {mine || mineIsClose ? (
            <View
              style={[
                styles.ring,
                {
                  width: avatar + 8,
                  height: avatar + 8,
                  borderRadius: (avatar + 8) / 2,
                  borderTopColor: mineIsClose ? theme.closeFriend : '#F9CE34',
                  borderRightColor: mineIsClose ? theme.closeFriend : '#EE2A7B',
                  borderBottomColor: mineIsClose ? theme.closeFriend : '#6228D7',
                  borderLeftColor: mineIsClose ? theme.closeFriend : '#EE2A7B',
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
        <Text style={[styles.username, { color: theme.text, fontSize: small ? 11 : 13 }]} numberOfLines={1}>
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
                  width: avatar + 8,
                  height: avatar + 8,
                  borderRadius: (avatar + 8) / 2,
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
    borderWidth: 3,
  },
  plusBadge: {
    position: 'absolute',
    right: 2,
    bottom: 2,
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
  username: {
    marginTop: 8,
    fontSize: 12,
    textAlign: 'center',
    width: '100%',
  },
});
