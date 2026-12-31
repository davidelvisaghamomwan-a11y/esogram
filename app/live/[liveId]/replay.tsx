import { useEffect, useState } from 'react';
import { useEventListener } from 'expo';
import { useIsFocused } from '@react-navigation/native';
import { ActivityIndicator, AppState, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { VideoView, useVideoPlayer } from 'expo-video';
import { fetchLiveReplay, type LiveReplay } from '@/lib/api';
import { useLayout, TOUCH_TARGET } from '@/lib/layout';

export default function LiveReplayScreen() {
  const { liveId } = useLocalSearchParams<{ liveId: string }>();
  const layout = useLayout();
  const [replay, setReplay] = useState<LiveReplay | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    let active = true;
    fetchLiveReplay(liveId).then((value) => { if (active) setReplay(value); })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : 'Replay could not be loaded.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [liveId]);
  const focused = useIsFocused();
  const [appActive, setAppActive] = useState(
    AppState.currentState == null || AppState.currentState === 'active'
  );
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => setAppActive(state === 'active'));
    return () => subscription.remove();
  }, []);
  const player = useVideoPlayer(replay?.video_url ?? null, (instance) => { instance.loop = false; });
  // Time updates run only while the replay is on screen and in the foreground.
  useEffect(() => {
    if (!replay?.video_url) return;
    try {
      player.timeUpdateEventInterval = focused && appActive ? 0.5 : 0;
      if (focused && appActive) player.play();
      else player.pause();
    } catch {
      // The player may already be released.
    }
  }, [appActive, focused, player, replay?.video_url]);
  useEventListener(player, 'timeUpdate', ({ currentTime }) => setElapsed(currentTime));
  const currentComment = replay?.comments.filter((comment) => comment.timestamp <= elapsed).slice(-1)[0];
  const share = async () => {
    if (!replay) return;
    await Share.share({ message: `Watch this Esogram Live replay: esogram://live/${liveId}/replay` });
  };
  return (
    <SafeAreaView style={[styles.root, { backgroundColor: '#000000' }]}>
      <View style={[styles.header, { paddingHorizontal: layout.gutter }]}>
        <Pressable onPress={() => router.back()} style={styles.back}><Text style={styles.white}>×</Text></Pressable>
        <View style={styles.badge}><Text style={styles.badgeText}>REPLAY</Text></View>
        <Pressable onPress={share} style={styles.share}><Text style={styles.white}>Share</Text></Pressable>
      </View>
      {loading ? <ActivityIndicator color="#FFFFFF" style={{ flex: 1 }} /> : replay ? (
        <VideoView player={player} style={styles.video} nativeControls allowsFullscreen contentFit="contain" />
      ) : <View style={styles.empty}><Text style={styles.emptyTitle}>Replay unavailable</Text><Text style={styles.emptyText}>{error || 'This live was not saved as a replay.'}</Text></View>}
      {!!currentComment && <View style={styles.replayComment}><Text style={styles.replayCommentUser}>{currentComment.is_pinned ? '📌 ' : ''}{currentComment.username}</Text><Text style={styles.replayCommentText}>{currentComment.text}</Text></View>}
      <View style={[styles.footer, { paddingHorizontal: layout.gutter, paddingBottom: Math.max(layout.insets.bottom, 14) }]}>
        <Text style={styles.footerTitle}>{replay?.title ?? 'Esogram Live'}</Text>
        <Text style={styles.footerHint}>Comments, hearts and gifts are disabled during replay.</Text>
      </View>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { minHeight: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  back: { width: TOUCH_TARGET, height: TOUCH_TARGET, justifyContent: 'center' },
  white: { color: '#FFFFFF', fontSize: 17, fontWeight: '800' },
  badge: { backgroundColor: '#737373', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  badgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '900', letterSpacing: 0.6 },
  share: { minWidth: TOUCH_TARGET, minHeight: TOUCH_TARGET, alignItems: 'flex-end', justifyContent: 'center' },
  video: { flex: 1, width: '100%', backgroundColor: '#000000' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 10 },
  emptyTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '900' },
  emptyText: { color: '#BDBDBD', textAlign: 'center', lineHeight: 20 },
  replayComment: { marginHorizontal: 16, marginBottom: 8, padding: 12, borderRadius: 12, backgroundColor: '#222222' },
  replayCommentUser: { color: '#FFFFFF', fontSize: 12, fontWeight: '900' },
  replayCommentText: { color: '#FFFFFF', fontSize: 13, marginTop: 3 },
  footer: { paddingTop: 14, gap: 5 },
  footerTitle: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  footerHint: { color: '#BDBDBD', fontSize: 12 },
});
