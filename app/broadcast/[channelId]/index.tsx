/**
 * Broadcast channel — /broadcast/:channelId
 *
 * A creator's one-to-many feed: posts, polls and reactions from the channel
 * owner only. Join, mute and the controls screen are one tap away, and the
 * member count and the voted poll change in place.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader } from '@/components/ui/AppHeader';
import { Badge } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { SPACE } from '@/lib/design';
import { broadcastRepo } from '@/lib/spec/repository';
import type { BroadcastChannel } from '@/lib/spec/fixtures';
import { pollPercent, vote } from '@/lib/spec/interactions';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';
import { go } from '@/utils/navigation';

export default function BroadcastChannelScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ channelId?: string }>();
  const id = typeof params.channelId === 'string' ? params.channelId : 'demo';
  const [channel, setChannel] = useState<BroadcastChannel | null>(null);
  const [error, setError] = useState('');
  const [votes, setVotes] = useState<Record<string, number>>({});

  useEffect(() => {
    broadcastRepo.channel(id).then((result) => {
      if (result.status === 'error') setError(result.message);
      else setChannel(result.data);
    });
  }, [id]);

  if (error) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]}>
        <AppHeader title="Channel" />
        <View style={styles.center}>
          <Text style={[type.body, { color: theme.textMuted }]}>{error}</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!channel) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]}>
        <AppHeader title="Channel" />
        <View style={styles.center}>
          <ActivityIndicator color={theme.accent} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['bottom']}>
      <AppHeader
        title={channel.name}
        subtitle={channel.members}
        actions={[
          {
            icon: channel.muted ? 'notifications-off-outline' : 'notifications-outline',
            label: channel.muted ? 'Unmute channel' : 'Mute channel',
            onPress: () => setChannel({ ...channel, muted: !channel.muted }),
          },
          {
            icon: 'options-outline',
            label: 'Channel controls',
            onPress: () => go(`/broadcast/${channel.id}/controls`),
          },
        ]}
      />

      <ScrollView contentContainerStyle={styles.content}>
        <Image source={{ uri: channel.cover }} style={styles.cover} />
        <Text style={[type.body, { color: theme.textMuted }]}>{channel.description}</Text>

        <View style={styles.joinRow}>
          <Button
            label={channel.joined ? 'Joined' : 'Join channel'}
            variant={channel.joined ? 'secondary' : 'primary'}
            size="sm"
            onPress={() => {
              const joined = !channel.joined;
              void broadcastRepo.setJoined(channel.id, joined);
              setChannel({ ...channel, joined });
            }}
          />
          {channel.muted ? <Badge label="Muted" /> : null}
        </View>

        {channel.posts.map((post) => (
          <View
            key={post.id}
            style={[styles.post, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={styles.postHead}>
              <Image source={{ uri: post.avatar }} style={styles.avatar} />
              <View style={styles.postHeadBody}>
                <Text style={[type.label, { color: theme.text }]}>@{post.author}</Text>
                <Text style={[type.caption, { color: theme.textMuted }]}>{post.time}</Text>
              </View>
              <Ionicons name="megaphone-outline" size={16} color={theme.textMuted} />
            </View>

            <Text style={[type.body, { color: theme.text }]}>{post.text}</Text>

            {post.image ? <Image source={{ uri: post.image }} style={styles.postImage} /> : null}

            {post.poll ? (
              <View style={styles.poll}>
                <Text style={[type.label, { color: theme.text }]}>{post.poll.question}</Text>
                {post.poll.options.map((option, index) => {
                  const chosen = votes[post.id] === index;
                  const counted = vote({ options: post.poll!.options, votes: post.poll!.votes }, index, null);
                  const percent = pollPercent(counted)[index];
                  return (
                    <Pressable
                      key={option}
                      onPress={() => setVotes((prev) => ({ ...prev, [post.id]: index }))}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: chosen }}
                      accessibilityLabel={option}
                      style={[styles.pollRow, { borderColor: chosen ? theme.accent : theme.border }]}>
                      <View style={styles.pollBarWrap}>
                        <View
                          style={[
                            styles.pollBar,
                            { width: `${percent}%`, backgroundColor: theme.accentSoft },
                          ]}
                        />
                      </View>
                      <Text style={[type.label, { color: theme.text, flex: 1 }]}>{option}</Text>
                      <Text style={[type.caption, { color: theme.textMuted }]}>{percent}%</Text>
                      {chosen ? <Ionicons name="checkmark" size={18} color={theme.accent} /> : null}
                    </Pressable>
                  );
                })}
              </View>
            ) : null}

            <View style={styles.postFoot}>
              <Ionicons name="heart" size={16} color={theme.danger} />
              <Text style={[type.caption, { color: theme.textMuted }]}>
                {post.reactions.toLocaleString()}
              </Text>
              <Pressable
                onPress={() => setChannel({ ...channel, posts: channel.posts })}
                accessibilityRole="button"
                accessibilityLabel="Share post"
                style={styles.share}>
                <Ionicons name="share-outline" size={18} color={theme.textMuted} />
              </Pressable>
            </View>
          </View>
        ))}

        <Text style={[type.caption, { color: theme.textMuted, textAlign: 'center' }]}>
          Only {channel.name} can post here.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { padding: SPACE.lg, gap: SPACE.md, paddingBottom: SPACE.huge },
  cover: { width: '100%', aspectRatio: 2, borderRadius: 14, backgroundColor: '#EFEFEF' },
  joinRow: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm },
  post: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 14, padding: SPACE.md, gap: SPACE.sm },
  postHead: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm },
  postHeadBody: { flex: 1 },
  avatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#EFEFEF' },
  postImage: { width: '100%', aspectRatio: 4 / 3, borderRadius: 10, backgroundColor: '#EFEFEF' },
  poll: { gap: SPACE.xs },
  pollRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    minHeight: SPACE.giant,
    paddingHorizontal: SPACE.sm,
    overflow: 'hidden',
  },
  pollBarWrap: { ...StyleSheet.absoluteFillObject, justifyContent: 'center' },
  pollBar: { height: '100%' },
  postFoot: { flexDirection: 'row', alignItems: 'center', gap: SPACE.xs },
  share: { marginLeft: 'auto', padding: SPACE.xs },
});
