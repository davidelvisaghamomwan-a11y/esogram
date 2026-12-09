import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import type { FeedStory } from '@/lib/feed';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';

type StoryTrayProps = {
  stories: FeedStory[];
  yourStoryLabel: string;
  onPressStory: (story: FeedStory) => void;
  onAddStory: () => void;
};

export function StoryTray({ stories, yourStoryLabel, onPressStory, onAddStory }: StoryTrayProps) {
  const theme = useTheme();
  const { width, gutter } = useLayout();
  const mine = stories.find((story) => story.isMine);
  const others = stories.filter((story) => !story.isMine);

  // Tile and avatar follow the screen width: 5 fit on a phone, 6-7 on a tablet.
  const tile = Math.round(Math.min(86, Math.max(58, width / 5.4)));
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
          <Avatar source={mine?.author.avatar} name={yourStoryLabel} size={avatar} />
          <View
            style={[
              styles.plusBadge,
              { backgroundColor: theme.accent, borderColor: theme.background },
            ]}>
            <Text style={[styles.plusText, { color: theme.onAccent }]}>+</Text>
          </View>
        </View>
        <Text style={[styles.username, { color: theme.text }]} numberOfLines={1}>
          {yourStoryLabel}
        </Text>
      </TouchableOpacity>

      {others.map((story) => (
        <TouchableOpacity
          key={story.id}
          style={[styles.item, { width: tile }]}
          onPress={() => onPressStory(story)}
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
                  borderColor: story.seen ? theme.border : theme.accent,
                },
              ]}
            />
            <Avatar source={story.author.avatar} name={story.author.username} size={avatar} />
          </View>
          <Text style={[styles.username, { color: theme.text }]} numberOfLines={1}>
            {story.author.username}
          </Text>
        </TouchableOpacity>
      ))}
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
