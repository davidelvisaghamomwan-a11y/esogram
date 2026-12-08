import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { toImageSource, type FeedStory } from '@/lib/feed';

type StoryTrayProps = {
  stories: FeedStory[];
  yourStoryLabel: string;
  onPressStory: (story: FeedStory) => void;
  onAddStory: () => void;
};

const UNSEEN_RING = '#E1306C';
const SEEN_RING = '#D5D0D0';

export function StoryTray({ stories, yourStoryLabel, onPressStory, onAddStory }: StoryTrayProps) {
  const mine = stories.find((story) => story.isMine);
  const others = stories.filter((story) => !story.isMine);
  const avatar = toImageSource(mine?.author.avatar) ?? require('@/assets/images/profile1.jpg');

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}>
      <TouchableOpacity
        style={styles.item}
        onPress={onAddStory}
        accessibilityRole="button"
        accessibilityLabel={yourStoryLabel}>
        <View style={styles.avatarWrap}>
          <Image source={avatar} style={styles.avatar} />
          <View style={styles.plusBadge}>
            <Text style={styles.plusText}>+</Text>
          </View>
        </View>
        <Text style={styles.username} numberOfLines={1}>
          {yourStoryLabel}
        </Text>
      </TouchableOpacity>

      {others.map((story) => (
        <TouchableOpacity
          key={story.id}
          style={styles.item}
          onPress={() => onPressStory(story)}
          accessibilityRole="button"
          accessibilityLabel={story.author.username}>
          <View style={[styles.ring, { borderColor: story.seen ? SEEN_RING : UNSEEN_RING }]}>
            <Image source={toImageSource(story.author.avatar)} style={styles.avatar} />
          </View>
          <Text style={styles.username} numberOfLines={1}>
            {story.author.username}
          </Text>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: {
    paddingVertical: 4,
  },
  item: {
    width: 62,
    marginLeft: 10,
    alignItems: 'center',
  },
  avatarWrap: {
    width: 54,
    height: 54,
    justifyContent: 'center',
    alignItems: 'center',
  },
  ring: {
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: 2,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: '#f2f2f2',
  },
  plusBadge: {
    position: 'absolute',
    right: 2,
    bottom: 2,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#1877F2',
    borderWidth: 1.5,
    borderColor: '#ffffff',
    justifyContent: 'center',
    alignItems: 'center',
  },
  plusText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '700',
    lineHeight: 13,
  },
  username: {
    marginTop: 4,
    fontSize: 10,
    textAlign: 'center',
  },
});
