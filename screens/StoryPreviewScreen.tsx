import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { MentionSticker } from '@/components/MentionSticker';
import { StoryMedia } from '@/components/story/StoryMedia';
import type { Story, StorySticker } from '@/lib/storyData';

type Mention = Extract<StorySticker, { type: 'mention' }>;
export function StoryPreviewScreen({ uri, isVideo, mentions, onChange }: {
  uri: string; isVideo: boolean; mentions: Mention[]; onChange: (id: string, patch: Partial<Mention>) => void;
}) {
  const [size, setSize] = useState({ width: 1, height: 1 });
  const preview: Story = {
    id: 'preview', username: '', kind: isVideo ? 'video' : 'photo', image: isVideo ? undefined : uri,
    video: isVideo ? uri : undefined, durationMs: 5000, createdAt: '', audience: 'everyone',
    stickers: [], likes: 0, replies: 0, viewers: [],
  };
  return (
    <View style={styles.card} onLayout={(event) => setSize(event.nativeEvent.layout)}>
      <StoryMedia story={preview} paused muted />
      {mentions.map((mention) => <MentionSticker key={mention.id} mention={mention} width={size.width} height={size.height} onChange={(patch) => onChange(mention.id, patch)} />)}
    </View>
  );
}
const styles = StyleSheet.create({ card: { width: '100%', aspectRatio: 1.5, borderRadius: 16, overflow: 'hidden' } });
