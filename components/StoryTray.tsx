import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { toImageSource, type FeedStory } from '@/lib/feed';

type StoryTrayProps = {
  stories: FeedStory[];
  yourStoryLabel: string;
  onPressStory: (story: FeedStory) => void;
  onAddStory: () => void;
};

const SEEN_RING = '#3C3C3C';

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
        <View style={styles.ringWrap}>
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
          <View style={styles.ringWrap}>
            {story.seen ? (
              <View style={styles.seenRing} />
            ) : (
              <Image
                source={require('@/assets/images/story-ring.png')}
                style={styles.gradientRing}
              />
            )}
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
    paddingVertical: 8,
    paddingRight: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#262626',
  },
  item: {
    width: 68,
    marginLeft: 8,
    alignItems: 'center',
  },
  ringWrap: {
    width: 62,
    height: 62,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gradientRing: {
    position: 'absolute',
    width: 62,
    height: 62,
    resizeMode: 'contain',
  },
  seenRing: {
    position: 'absolute',
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 1.5,
    borderColor: SEEN_RING,
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#1A1A1A',
  },
  plusBadge: {
    position: 'absolute',
    right: 2,
    bottom: 2,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#0095F6',
    borderWidth: 2,
    borderColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
  },
  plusText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 14,
  },
  username: {
    marginTop: 6,
    fontSize: 11,
    color: '#FFFFFF',
    textAlign: 'center',
    width: '100%',
  },
});
