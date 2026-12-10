import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Animated, KeyboardAvoidingView, Platform, Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { VideoView, useVideoPlayer } from 'expo-video';
import * as Haptics from 'expo-haptics';
import { useEventListener } from 'expo';
import { fetchLiveSession, fetchLiveComments, sendLiveComment, joinLiveSession, leaveLiveSession, sendLiveHeart, fetchLiveHeartStats, reportLive, fetchLivePresence } from '@/lib/api';
import type { LiveSession, LiveComment } from '@/lib/api';
import { useLiveUpgradeStore } from '@/store/liveUpgradeStore';

export default function LiveViewerScreen() {
  const { liveId } = useLocalSearchParams<{ liveId: string }>();
  const [live, setLive] = useState<LiveSession | null>(null);
  const [comments, setComments] = useState<LiveComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [viewerCount, setViewerCount] = useState(0);
  const [heartCount, setHeartCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [muted, setMuted] = useState(false);
  const [message, setMessage] = useState('');
  const [floatingHeart, setFloatingHeart] = useState(false);
  const heartProgress = useRef(new Animated.Value(0)).current;
  const lastTap = useRef(0);
  const mounted = useRef(true);

  const player = useVideoPlayer(live?.playback_url ?? null, (instance) => {
    instance.loop = false;
    instance.muted = muted;
  });
  useEventListener(player, 'statusChange', ({ status }) => {
    if (status === 'error') setMessage('Live video is temporarily unavailable.');
  });

  const loadComments = useCallback(async () => {
    if (!liveId) return;
    try { const result = await fetchLiveComments(liveId); if (mounted.current) setComments(result); }
    catch { /* Keep the last received comments during brief network loss. */ }
  }, [liveId]);

  useEffect(() => {
    mounted.current = true;
    let active = true;
    fetchLiveSession(liveId).then(async (result) => {
      if (!active) return;
      setLive(result.live);
      const [presence, hearts] = await Promise.all([joinLiveSession(liveId), fetchLiveHeartStats(liveId)]);
      if (active) {
        setViewerCount(presence.viewer_count);
        setHeartCount(hearts.total_hearts);
        await loadComments();
      }
    }).catch((error) => { if (active) setMessage(error instanceof Error ? error.message : 'Could not join this Live.'); })
      .finally(() => { if (active) setLoading(false); });
    const commentsTimer = setInterval(loadComments, 4000);
    const heartbeatTimer = setInterval(() => joinLiveSession(liveId).catch(() => {}), 15000);
    const presenceTimer = setInterval(() => fetchLivePresence(liveId).then((value) => active && setViewerCount(value.viewer_count)).catch(() => {}), 2000);
    return () => {
      active = false;
      mounted.current = false;
      clearInterval(commentsTimer);
      clearInterval(heartbeatTimer);
      clearInterval(presenceTimer);
      leaveLiveSession(liveId).catch(() => {});
    };
  }, [liveId, loadComments]);

  useEffect(() => {
    if (live?.playback_url) player.play();
  }, [live?.playback_url, player]);

  const sendHeart = async () => {
    if (!liveId) return;
    try {
      const result = await sendLiveHeart(liveId);
      setHeartCount(result.total_hearts);
      useLiveUpgradeStore.getState().addHeart({ liveId, senderId: 'self', senderUsername: 'You', x: Math.random() });
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      setFloatingHeart(true);
      heartProgress.setValue(0);
      Animated.timing(heartProgress, { toValue: 1, duration: 1500, useNativeDriver: true }).start(() => setFloatingHeart(false));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not send a heart.');
    }
  };

  const submitComment = async () => {
    const text = commentText.trim();
    if (!liveId || !text || sending) return;
    setSending(true);
    try {
      const comment = await sendLiveComment(liveId, text);
      setComments((current) => [...current, comment].slice(-50));
      setCommentText('');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'You cannot comment in this Live.');
    } finally { setSending(false); }
  };

  const report = () => Alert.alert('Report Live', 'Choose a reason.', [
    ...(['spam', 'harassment', 'nudity', 'violence', 'other'] as const).map((reason) => ({
      text: reason.charAt(0).toUpperCase() + reason.slice(1),
      onPress: () => reportLive(liveId, reason).then(() => setMessage('Reported. Thank you.')).catch(() => setMessage('Could not send report.')),
    })),
    { text: 'Cancel', style: 'cancel' },
  ]);

  const share = () => Share.share({ message: `Watch ${live?.creator?.username ?? 'this creator'} on Esogram Live: esogram://live/${liveId}` });

  if (loading) return <SafeAreaView style={styles.center}><ActivityIndicator color="#FFFFFF" /></SafeAreaView>;
  if (!live) return <SafeAreaView style={styles.center}><Text style={styles.notice}>{message || 'This Live is unavailable.'}</Text><Pressable onPress={() => router.back()}><Text style={styles.link}>Back</Text></Pressable></SafeAreaView>;

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.videoStage}>
        {live.playback_url ? <VideoView player={player} style={StyleSheet.absoluteFill} nativeControls={false} contentFit="cover" /> : <View style={styles.videoFallback}><Text style={styles.notice}>Waiting for the broadcast…</Text></View>}
        <Pressable style={StyleSheet.absoluteFill} onPress={() => { const now = Date.now(); if (now - lastTap.current < 300) sendHeart(); lastTap.current = now; }} accessibilityLabel="Double tap video to send a heart" />
        <View style={styles.topBar}>
          <Pressable onPress={() => router.back()} style={styles.close}><Text style={styles.white}>×</Text></Pressable>
          <View style={styles.liveBadge}><View style={styles.dot} /><Text style={styles.badgeText}>LIVE</Text></View>
          <View style={styles.viewerBadge}><Text style={styles.whiteSmall}>◉ {viewerCount}</Text></View>
        </View>
        <View style={styles.hostPill}><Text style={styles.hostName}>@{live.creator?.username ?? 'Esogram creator'}</Text><Text style={styles.liveTitle}>{live.title}</Text></View>
        {floatingHeart ? <Animated.Text style={[styles.floatHeart, { opacity: heartProgress.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 1, 0] }), transform: [{ translateY: heartProgress.interpolate({ inputRange: [0, 1], outputRange: [0, -190] }) }, { scale: heartProgress.interpolate({ inputRange: [0, 0.25, 1], outputRange: [0.5, 1.3, 1] }) }] }]}>❤️</Animated.Text> : null}
        <View style={styles.bottomOverlay}>
          <View style={styles.commentList}>
            {comments.slice(-5).map((comment) => <View key={comment.id} style={styles.commentBubble}><Text style={styles.commentUser}>{comment.username}</Text><Text style={styles.commentText}>{comment.text}</Text></View>)}
          </View>
          <View style={styles.actions}>
            <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.composer}>
              <TextInput value={commentText} onChangeText={setCommentText} placeholder="Add a comment…" placeholderTextColor="#BDBDBD" maxLength={500} style={styles.input} returnKeyType="send" onSubmitEditing={submitComment} />
              <Pressable onPress={submitComment} disabled={!commentText.trim() || sending}><Text style={styles.send}>{sending ? '…' : 'Send'}</Text></Pressable>
            </KeyboardAvoidingView>
            <Pressable onPress={sendHeart} style={styles.actionButton}><Text style={styles.actionText}>❤️ {heartCount}</Text></Pressable>
            <Pressable onPress={() => router.push(`/live/${liveId}/gift`)} style={styles.actionButton}><Text style={styles.actionText}>🎁</Text></Pressable>
            <Pressable onPress={share} style={styles.actionButton}><Text style={styles.actionText}>↗</Text></Pressable>
            <Pressable onPress={() => { const next = !muted; setMuted(next); player.muted = next; }} style={styles.actionButton}><Text style={styles.actionText}>{muted ? '🔇' : '🔊'}</Text></Pressable>
            <Pressable onPress={report} style={styles.actionButton}><Text style={styles.actionText}>•••</Text></Pressable>
          </View>
          {!!message && <Text style={styles.notice}>{message}</Text>}
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
  center: { flex: 1, backgroundColor: '#000000', alignItems: 'center', justifyContent: 'center', gap: 12 },
  videoStage: { flex: 1, backgroundColor: '#000000', overflow: 'hidden' },
  videoFallback: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  topBar: { position: 'absolute', top: 8, left: 12, right: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  close: { width: 44, height: 44, justifyContent: 'center' },
  white: { color: '#FFFFFF', fontSize: 32, fontWeight: '300' },
  liveBadge: { backgroundColor: '#FF3040', borderRadius: 7, paddingHorizontal: 10, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#FFFFFF' },
  badgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '900' },
  viewerBadge: { backgroundColor: '#00000099', borderRadius: 16, paddingHorizontal: 10, paddingVertical: 7 },
  whiteSmall: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  hostPill: { position: 'absolute', top: 62, left: 14, padding: 10, borderRadius: 12, backgroundColor: '#00000088', gap: 3 },
  hostName: { color: '#FFFFFF', fontSize: 13, fontWeight: '900' },
  liveTitle: { color: '#FFFFFF', fontSize: 12 },
  floatHeart: { position: 'absolute', right: 32, bottom: 160, fontSize: 46 },
  bottomOverlay: { position: 'absolute', left: 12, right: 12, bottom: 10, gap: 10 },
  commentList: { maxHeight: 230, justifyContent: 'flex-end', gap: 6 },
  commentBubble: { alignSelf: 'flex-start', maxWidth: '90%', backgroundColor: '#00000099', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 7, flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  commentUser: { color: '#FFFFFF', fontSize: 12, fontWeight: '900' },
  commentText: { color: '#FFFFFF', fontSize: 12 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 7, flexWrap: 'wrap' },
  composer: { flexGrow: 1, flexBasis: '60%', flexDirection: 'row', alignItems: 'center', minHeight: 44, borderRadius: 22, backgroundColor: '#00000099', paddingHorizontal: 12, gap: 8 },
  input: { flex: 1, color: '#FFFFFF', minHeight: 42, fontSize: 13 },
  send: { color: '#FFFFFF', fontSize: 12, fontWeight: '900' },
  actionButton: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#00000099', alignItems: 'center', justifyContent: 'center' },
  actionText: { color: '#FFFFFF', fontSize: 13, fontWeight: '900' },
  notice: { color: '#FFFFFF', fontSize: 12, textAlign: 'center' },
  link: { color: '#FFFFFF', fontWeight: '800' },
});
