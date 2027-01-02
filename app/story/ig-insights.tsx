/**
 * /story/ig-insights?storyId=ID — who saw and liked one of your stories
 * (branch: new-instagram-design). Owner only: the server refuses other people.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { shortAgo, storyInsights, type StoryInsights } from '@/components/igstory/storyInsights';
import { useTheme } from '@/lib/theme';
import { fetchStoryLikesRemote, fetchStoryViewersRemote, type ServerViewerRow } from '@/lib/storyViewersApi';

const TOUCH_TARGET = 48;

type Row = { key: string; username: string; name: string; avatar: string | null; detail: string; ago: string; close: boolean };

export default function StoryInsightsRoute() {
  const params = useLocalSearchParams<{ storyId?: string }>();
  const storyId = typeof params.storyId === 'string' ? params.storyId : '';
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [state, setState] = useState<{ status: 'loading' } | { status: 'ready'; data: StoryInsights } | { status: 'error' }>({ status: 'loading' });

  useEffect(() => {
    let alive = true;
    if (!storyId) {
      setState({ status: 'error' });
      return;
    }
    (async () => {
      const [viewers, likes] = await Promise.all([fetchStoryViewersRemote(storyId), fetchStoryLikesRemote(storyId)]);
      if (!alive) return;
      if (viewers === null) setState({ status: 'error' });
      else setState({ status: 'ready', data: storyInsights(viewers, likes ?? []) });
    })();
    return () => {
      alive = false;
    };
  }, [storyId]);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/home' as never));

  const header = (
    <View style={[styles.header, { paddingTop: insets.top + 8, borderBottomColor: theme.border }]}>
      <Pressable onPress={close} style={styles.back} accessibilityRole="button" accessibilityLabel="Back">
        <Text style={[styles.backText, { color: theme.text }]}>‹</Text>
      </Pressable>
      <Text style={[styles.title, { color: theme.text }]}>Story insights</Text>
    </View>
  );

  if (state.status === 'loading') {
    return (
      <View style={[styles.root, { backgroundColor: theme.background }]}>
        {header}
        <ActivityIndicator style={styles.spinner} color={theme.textMuted} />
      </View>
    );
  }

  if (state.status === 'error') {
    return (
      <View style={[styles.root, { backgroundColor: theme.background }]}>
        {header}
        <Text style={[styles.message, { color: theme.textMuted }]}>Viewers are only shown for your own stories, and only when you are online.</Text>
      </View>
    );
  }

  const { data } = state;
  const rows: Row[] = data.viewers.map((row: ServerViewerRow) => ({
    key: `v-${row.id}`,
    username: row.username,
    name: row.display_name,
    avatar: row.avatar_url,
    detail: row.is_close_friend ? 'Close friends' : 'Viewer',
    ago: shortAgo(row.seen_at),
    close: row.is_close_friend,
  }));

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      {header}
      <View style={styles.stats}>
        <Stat label="Views" value={data.views} color={theme.text} muted={theme.textMuted} />
        <Stat label="Likes" value={data.likes} color={theme.text} muted={theme.textMuted} />
        <Stat label="Close friends" value={data.closeFriendViews} color={theme.text} muted={theme.textMuted} />
      </View>
      <FlatList
        data={rows}
        keyExtractor={(row) => row.key}
        ListEmptyComponent={<Text style={[styles.message, { color: theme.textMuted }]}>No views yet.</Text>}
        renderItem={({ item }) => (
          <View style={[styles.row, { borderBottomColor: theme.border }]}>
            <View style={[styles.avatar, { backgroundColor: theme.surfaceAlt }]}>
              {item.avatar ? <Image source={{ uri: item.avatar }} style={styles.avatarImage} /> : null}
            </View>
            <View style={styles.rowText}>
              <Text style={[styles.username, { color: theme.text }]} numberOfLines={1}>{item.username}</Text>
              <Text style={[styles.detail, { color: item.close ? theme.success : theme.textMuted }]} numberOfLines={1}>
                {item.detail}
              </Text>
            </View>
            <Text style={[styles.ago, { color: theme.textMuted }]}>{item.ago}</Text>
          </View>
        )}
      />
    </View>
  );
}

function Stat({ label, value, color, muted }: { label: string; value: number; color: string; muted: string }) {
  return (
    <View style={styles.stat}>
      <Text style={[styles.statValue, { color }]}>{value}</Text>
      <Text style={[styles.statLabel, { color: muted }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingBottom: 8, borderBottomWidth: StyleSheet.hairlineWidth, gap: 8 },
  back: { width: TOUCH_TARGET, height: TOUCH_TARGET, alignItems: 'center', justifyContent: 'center' },
  backText: { fontSize: 30 },
  title: { fontSize: 17, fontWeight: '700' },
  stats: { flexDirection: 'row', paddingVertical: 16 },
  stat: { flex: 1, alignItems: 'center' },
  statValue: { fontSize: 20, fontWeight: '700' },
  statLabel: { fontSize: 12, marginTop: 2 },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, minHeight: TOUCH_TARGET + 8, borderBottomWidth: StyleSheet.hairlineWidth, gap: 12 },
  avatar: { width: 40, height: 40, borderRadius: 20, overflow: 'hidden' },
  avatarImage: { width: 40, height: 40 },
  rowText: { flex: 1 },
  username: { fontSize: 15, fontWeight: '600' },
  detail: { fontSize: 13, marginTop: 2 },
  ago: { fontSize: 13 },
  message: { textAlign: 'center', padding: 24 },
  spinner: { marginTop: 40 },
});
