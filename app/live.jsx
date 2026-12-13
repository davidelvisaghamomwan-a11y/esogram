import { Ionicons } from '@expo/vector-icons';
import { LiveActivities } from '@/components/live/LiveActivities';
import { Sheet, ListRow } from '@/components/profile/ui';
import { guardRestrictedAction } from '@/lib/restrictedActions';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Animated, KeyboardAvoidingView, Platform, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { RTCView, mediaDevices, RTCPeerConnection } from '@/lib/webrtc';
import { useTheme } from '@/lib/theme';
import { useLayout, TOUCH_TARGET } from '@/lib/layout';
import { useLiveUpgradeStore } from '@/store/liveUpgradeStore';
import * as Haptics from 'expo-haptics';
import { apiRequest, createLiveSession, endLiveSession, fetchLiveSession, fetchLiveSessions, fetchLiveComments, sendLiveComment, joinLiveSession, leaveLiveSession, sendLiveHeart, submitPlatformReport, moderateLiveUser, fetchLiveHeartStats } from '@/lib/api';

const waitForIce = (pc) => new Promise((resolve, reject) => {
  if (pc.iceGatheringState === 'complete') return resolve();
  const timeout = setTimeout(() => reject(new Error('Network setup timed out. Check your connection and try again.')), 12000);
  pc.addEventListener('icegatheringstatechange', () => {
    if (pc.iceGatheringState === 'complete') {
      clearTimeout(timeout);
      resolve();
    }
  });
});

async function publishWhip(url, onPreview) {
  const stream = await mediaDevices.getUserMedia({
    audio: true,
    video: { facingMode: 'user', width: 1280, height: 720, frameRate: 30 },
  });
  const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }] });
  try {
    stream.getTracks().forEach((track) => pc.addTrack(track, stream));
    onPreview(stream);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await waitForIce(pc);
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/sdp', Accept: 'application/sdp' },
      body: pc.localDescription?.sdp ?? offer.sdp,
    });
    if (!response.ok) {
      const message = await response.text().catch(() => '');
      throw new Error(message || 'Cloudflare could not start the broadcast.');
    }
    const answer = await response.text();
    await pc.setRemoteDescription({ type: 'answer', sdp: answer });
    return { pc, stream };
  } catch (error) {
    pc.close();
    stream.getTracks().forEach(track => track.stop());
    throw error;
  }
}

async function watchWhep(url, onRemote) {
  const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }] });
  try {
    pc.addTransceiver('video', { direction: 'recvonly' });
    pc.addTransceiver('audio', { direction: 'recvonly' });
    pc.ontrack = (event) => {
      const stream = event.streams?.[0];
      if (stream) onRemote(stream);
    };
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await waitForIce(pc);
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/sdp', Accept: 'application/sdp' },
      body: pc.localDescription?.sdp ?? offer.sdp,
    });
    if (!response.ok) {
      const message = await response.text().catch(() => '');
      throw new Error(message || 'This live video is not available yet.');
    }
    await pc.setRemoteDescription({ type: 'answer', sdp: await response.text() });
    return pc;
  } catch (error) {
    pc.close();
    throw error;
  }
}

const FILTERS = { Original: 'transparent', Warm: 'rgba(255,163,64,0.22)', Cool: 'rgba(80,155,255,0.22)', Soft: 'rgba(255,255,255,0.18)' };

export default function LiveScreen() {
  const params = useLocalSearchParams();
  const [activity, setActivity] = useState(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [filter, setFilter] = useState('Original');
  const [light, setLight] = useState(false);
  const openedWatch = useRef(null);
  const theme = useTheme();
  const { gutter, safeBottom } = useLayout();
  const [title, setTitle] = useState(typeof params.title === 'string' ? params.title : '');
  const [sessions, setSessions] = useState([]);
  const [selected, setSelected] = useState(null);
  const [preview, setPreview] = useState(null);
  const [remote, setRemote] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('Create a live video or join someone who is broadcasting.');
  const [isBroadcasting, setIsBroadcasting] = useState(false);
  const [isWatching, setIsWatching] = useState(false);
  const [comments, setComments] = useState([]);
  const [commentText, setCommentText] = useState('');
  const [viewerCount, setViewerCount] = useState(0);
  const [sendingComment, setSendingComment] = useState(false);
  const [heartCount, setHeartCount] = useState(0);
  const [micMuted, setMicMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [heartVisible, setHeartVisible] = useState(false);
  const heartFloat = useRef(new Animated.Value(0)).current;
  const lastVideoTap = useRef(0);
  const peerRef = useRef(null);
  const streamRef = useRef(null);
  const mounted = useRef(true);

  const refresh = useCallback(async () => {
    try {
      const items = await fetchLiveSessions();
      if (mounted.current) setSessions(items);
    } catch (error) {
      if (mounted.current) setMessage(error?.message || 'Could not load live videos.');
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    refresh();
    return () => {
      mounted.current = false;
      peerRef.current?.close();
      streamRef.current?.getTracks?.().forEach((track) => track.stop());
    };
  }, [refresh]);

  useEffect(() => {
    if ((!isWatching && !isBroadcasting) || !selected?.id) return undefined;
    let active = true;
    const loadComments = async () => {
      try {
        const items = await fetchLiveComments(selected.id);
        if (active && mounted.current) setComments(items);
      } catch {
        // Keep the last received comments visible during brief network loss.
      }
    };
    loadComments();
    const commentsTimer = setInterval(loadComments, 3500);
    let checkingHost = false;
    const refreshPresence = () => {
      if (isBroadcasting && !checkingHost) {
        checkingHost = true;
        fetchLiveSession(selected.id)
          .then(({ live }) => {
            if (!active || !mounted.current) return;
            setSelected(live);
          })
          .catch((error) => {
            if (active && mounted.current) setMessage(error?.message || 'Could not check broadcast status.');
          })
          .finally(() => { checkingHost = false; });
      }
      const presence = isWatching
        ? joinLiveSession(selected.id)
        : apiRequest(`/api/live/${encodeURIComponent(selected.id)}/presence`);
      presence.then((result) => {
        if (active && mounted.current) setViewerCount(result.viewer_count);
      }).catch(() => {});
    };
    refreshPresence();
    const presenceTimer = setInterval(refreshPresence, 15000);
    return () => {
      active = false;
      clearInterval(commentsTimer);
      if (presenceTimer) clearInterval(presenceTimer);
      if (isWatching) leaveLiveSession(selected.id).catch(() => {});
    };
  }, [isWatching, isBroadcasting, selected?.id]);

  const submitComment = async () => {
    const text = commentText.trim();
    if (!selected?.id || !text || sendingComment) return;
    setSendingComment(true);
    try {
      const comment = await sendLiveComment(selected.id, text);
      setComments((current) => [...current, comment].slice(-50));
      setCommentText('');
    } catch (error) {
      setMessage(error?.message || 'Could not send your comment.');
    } finally {
      setSendingComment(false);
    }
  };


  const toggleMic = () => {
    const track = streamRef.current?.getAudioTracks?.()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    setMicMuted(!track.enabled);
  };

  const toggleCamera = () => {
    const track = streamRef.current?.getVideoTracks?.()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    setCameraOff(!track.enabled);
  };

  const flipCamera = () => {
    const track = streamRef.current?.getVideoTracks?.()[0];
    if (track?._switchCamera) {
      if (light) void toggleLight().finally(() => track._switchCamera());
      else track._switchCamera();
    } else setMessage('Camera switching is unavailable on this device.');
  };

  const handleHeart = async () => {
    if (!selected?.id || !isWatching) return;
    try {
      const result = await sendLiveHeart(selected.id);
      useLiveUpgradeStore.getState().addHeart({ liveId: selected.id, senderId: 'me', senderUsername: 'You', x: Math.random() });
      setHeartCount(result.total_hearts);
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      setHeartVisible(true);
      heartFloat.setValue(0);
      Animated.timing(heartFloat, { toValue: 1, duration: 1500, useNativeDriver: true }).start(() => setHeartVisible(false));
    } catch (error) {
      setMessage(error?.message || 'Could not send a heart.');
    }
  };

  const moderateComment = (comment) => {
    if (!selected?.id || !isBroadcasting) return;
    Alert.alert(`@${comment.username || 'viewer'}`, 'Choose a moderation action.', [
      { text: 'Make moderator', onPress: () => moderateLiveUser(selected.id, 'make_moderator', comment.user_id).then(() => setMessage('Moderator added.')).catch((error) => setMessage(error?.message || 'Action failed.')) },
      { text: 'Mute for this Live', onPress: () => moderateLiveUser(selected.id, 'mute', comment.user_id).then(() => setMessage('Viewer muted for this Live.')).catch((error) => setMessage(error?.message || 'Action failed.')) },
      { text: 'Block from this Live', style: 'destructive', onPress: () => moderateLiveUser(selected.id, 'block', comment.user_id).then(() => setMessage('Viewer blocked from this Live.')).catch((error) => setMessage(error?.message || 'Action failed.')) },
      { text: 'Pin comment', onPress: () => moderateLiveUser(selected.id, 'pin_comment', undefined, comment.id).then(() => setMessage('Comment pinned.')).catch((error) => setMessage(error?.message || 'Action failed.')) },
      { text: 'Delete comment', style: 'destructive', onPress: () => moderateLiveUser(selected.id, 'delete_comment', undefined, comment.id).then(() => setMessage('Comment deleted.')).catch((error) => setMessage(error?.message || 'Action failed.')) },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const reportCurrentLive = () => {
    if (!selected?.id) return;
    Alert.alert('Report Live', 'Choose a reason to report this broadcast.', [
      ...['spam', 'harassment', 'nudity', 'violence', 'other'].map((reason) => ({
        text: reason.charAt(0).toUpperCase() + reason.slice(1),
        onPress: () => submitPlatformReport({ content_type: 'live', content_id: selected.id, reason }).then(() => setMessage('Reported. Thank you.')).catch((error) => setMessage(error?.message || 'Could not send report.')),
      })),
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const startBroadcast = async (session, publishUrl) => {
    setBusy(true);
    setMessage('Connecting your camera and microphone…');
    try {
      const connection = await publishWhip(publishUrl, (stream) => {
        streamRef.current = stream;
        if (mounted.current) setPreview(stream);
      });
      peerRef.current = connection.pc;
      if (mounted.current) {
        setMicMuted(false);
        setCameraOff(false);
        setViewerCount(0);
        setLight(false);
        setIsBroadcasting(true);
        setSelected(session);
        setMessage('You are live. Keep Esogram open while you broadcast.');
      }
      await refresh();
    } catch (error) {
      peerRef.current?.close();
      streamRef.current?.getTracks?.().forEach((track) => track.stop());
      peerRef.current = null;
      streamRef.current = null;
      if (mounted.current) {
        setPreview(null);
        setMessage(error?.message || 'Could not start the live video.');
      }
      throw error;
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const createAndGoLive = async () => {
    if (!title.trim() || busy || !guardRestrictedAction('live')) return;
    if (Platform.OS === 'web') { setMessage('Broadcasting is available in the Esogram mobile app.'); return; }
    setBusy(true);
    try {
      const result = await createLiveSession(title.trim());
      setSelected(result.live);
      setTitle('');
      await startBroadcast(result.live, result.publish_url);
    } catch (error) {
      setMessage(error?.message || 'Could not create the live video.');
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const retryBroadcast = async () => {
    if (!selected || busy) return;
    setBusy(true);
    try {
      const result = await fetchLiveSession(selected.id);
      if (!result.publish_url) throw new Error('The broadcast link is unavailable. End this session and create a new live video.');
      await startBroadcast(result.live, result.publish_url);
    } catch (error) {
      setMessage(error?.message || 'Could not reconnect to the broadcast.');
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const stopMedia = () => {
    peerRef.current?.close();
    peerRef.current = null;
    streamRef.current?.getTracks?.().forEach((track) => track.stop());
    streamRef.current = null;
    setPreview(null);
    setRemote(null);
    setIsBroadcasting(false);
    setIsWatching(false);
  };

  const finishBroadcast = async () => {
    if (!selected || busy) return;
    setBusy(true);
    try {
      await endLiveSession(selected.id);
      stopMedia();
      setSelected(null);
      setMessage('Your live video has ended. The recording will be available after processing.');
      router.replace(`/live/${selected.id}/summary`);
    } catch (error) {
      setMessage(error?.message || 'Could not end the live video. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const joinLive = async (session) => {
    if (busy) return;
    if (Platform.OS === 'web') { setMessage('Watching live video is available in the Esogram mobile app.'); return; }
    setBusy(true);
    setMessage('Connecting to live video…');
    let joined = false;
    try {
      const result = await fetchLiveSession(session.id);
      if (!result.live.playback_whep) throw new Error('Playback is not ready yet.');
      const presence = await joinLiveSession(session.id);
      joined = true;
      setViewerCount(presence.viewer_count);
      setComments(await fetchLiveComments(session.id));
      const heartStats = await fetchLiveHeartStats(session.id);
      setHeartCount(heartStats.total_hearts);
      const pc = await watchWhep(result.live.playback_whep, (stream) => {
        if (mounted.current) setRemote(stream);
      });
      peerRef.current = pc;
      setSelected(result.live);
      setIsWatching(true);
      setMessage('Watching live');
    } catch (error) {
      if (joined) void leaveLiveSession(session.id).catch(() => {});
      setRemote(null);
      setMessage(error?.message || 'Could not join this live video.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (typeof params.watch !== 'string' || openedWatch.current === params.watch) return;
    openedWatch.current = params.watch;
    void joinLive({ id: params.watch });
    // Handle each incoming watch link once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.watch]);

  const toggleLight = async () => {
    const track = streamRef.current?.getVideoTracks?.()[0];
    try {
      if (!track?.getCapabilities?.()?.torch || !track.applyConstraints) {
        setMessage('This camera does not support a light switch.');
        return;
      }
      await track.applyConstraints({ advanced: [{ torch: !light }] });
      setLight(!light);
    } catch { setMessage('This camera does not support a light switch.'); }
  };

  const styles = makeStyles(theme, gutter);
  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.back} accessibilityRole="button">
          <Text style={styles.backText}>‹</Text>
        </Pressable>
        <Text style={styles.headerTitle}>Live</Text>
        <Pressable onPress={() => router.push('/live/history')} style={styles.back}><Text style={styles.refresh}>History</Text></Pressable>
      </View>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={[styles.content, { paddingBottom: Math.max(safeBottom, 20) }]} keyboardShouldPersistTaps="handled">
          {preview || remote ? (
            <View style={styles.videoFrame}>
              <RTCView streamURL={(preview || remote)?.toURL()} style={StyleSheet.absoluteFill} objectFit="cover" />
              {isBroadcasting ? <>
                <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: FILTERS[filter] }]} />
                <View style={styles.edgeTools}>
                  <Pressable style={styles.edgeButton} accessibilityRole="button" accessibilityLabel={light ? 'Turn camera light off' : 'Turn camera light on'} onPress={toggleLight}>
                    <Ionicons name={light ? 'flash' : 'flash-off-outline'} size={22} color={theme.overlayText} />
                  </Pressable>
                  <Pressable style={styles.edgeButton} accessibilityRole="button" accessibilityLabel="Preview filters" onPress={() => setFilterOpen(true)}>
                    <Ionicons name="color-filter-outline" size={22} color={theme.overlayText} />
                  </Pressable>
                </View>
              </> : null}
              {isWatching ? <Pressable style={StyleSheet.absoluteFill} onPress={() => {
                const current = Date.now();
                if (current - lastVideoTap.current < 320) handleHeart();
                lastVideoTap.current = current;
              }} accessibilityLabel="Double tap to send a heart" /> : null}
              {heartVisible ? <Animated.Text style={[styles.floatingHeart, {
                opacity: heartFloat.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 1, 0] }),
                transform: [
                  { translateY: heartFloat.interpolate({ inputRange: [0, 1], outputRange: [0, -180] }) },
                  { scale: heartFloat.interpolate({ inputRange: [0, 0.25, 1], outputRange: [0.5, 1.25, 1] }) },
                  { rotate: '-12deg' },
                ],
              }]}>❤️</Animated.Text> : null}
              <View style={styles.liveBadge}><View style={styles.liveDot} /><Text style={styles.liveBadgeText}>{isBroadcasting ? 'LIVE · YOU' : 'LIVE'}</Text></View>
              {(isWatching || isBroadcasting) ? <View style={styles.viewerPill}><Text style={styles.viewerText}>● {viewerCount} watching</Text></View> : null}
            </View>
          ) : null}
          {(isWatching || isBroadcasting) ? (
            <View style={styles.commentsCard}>
              <Text style={styles.commentsTitle}>Live comments</Text>
              <ScrollView style={styles.commentsList} nestedScrollEnabled>
                {comments.length ? comments.slice(-30).map((comment) => (
                  <Pressable key={comment.id} onLongPress={() => moderateComment(comment)} delayLongPress={350}>
                    <Text style={[styles.commentLine, comment.is_pinned && styles.pinnedComment]}>
                      <Text style={styles.commentUser}>{comment.is_pinned ? '📌 ' : ''}{comment.username || 'User'} </Text>{comment.text}
                    </Text>
                  </Pressable>
                )) : <Text style={styles.empty}>Be the first to comment.</Text>}
              </ScrollView>
              <View style={styles.commentComposer}>
                <TextInput value={commentText} onChangeText={setCommentText} placeholder="Add a comment…" placeholderTextColor={theme.textMuted} maxLength={500} style={styles.commentInput} returnKeyType="send" onSubmitEditing={submitComment} />
                <Pressable onPress={submitComment} disabled={!commentText.trim() || sendingComment} style={[styles.sendComment, (!commentText.trim() || sendingComment) && styles.disabled]}>
                  <Text style={styles.sendCommentText}>{sendingComment ? '…' : 'Send'}</Text>
                </Pressable>
              </View>
            </View>
          ) : null}
          {isWatching ? (
            <View style={styles.liveActions}>
              <Pressable onPress={handleHeart} style={styles.liveAction}><Text style={styles.liveActionText}>❤️ {heartCount}</Text></Pressable>
              <Pressable onPress={() => router.push(`/live/${selected.id}/gift`)} style={styles.liveAction}><Text style={styles.liveActionText}>🎁 Gift</Text></Pressable>
              <Pressable onPress={() => Share.share({ message: `Watch my Esogram Live: esogram://live/${selected.id}` })} style={styles.liveAction}><Text style={styles.liveActionText}>↗ Share</Text></Pressable>
              <Pressable onPress={reportCurrentLive} style={styles.liveAction}><Text style={styles.liveActionText}>•••</Text></Pressable>
            </View>
          ) : null}
          {(isBroadcasting || isWatching) && selected ? (
            <View style={styles.liveActions}>
              <Pressable accessibilityRole="button" onPress={() => setActivity('questions')} style={styles.liveAction}><Text style={styles.liveActionText}>Q&amp;A</Text></Pressable>
              <Pressable accessibilityRole="button" onPress={() => setActivity('games')} style={styles.liveAction}><Text style={styles.liveActionText}>Games</Text></Pressable>
            </View>
          ) : null}
          {isBroadcasting && selected ? (
            <>
            <View style={styles.liveActions}>
              <Pressable onPress={toggleMic} style={styles.liveAction}><Text style={styles.liveActionText}>{micMuted ? 'Unmute mic' : 'Mute mic'}</Text></Pressable>
              <Pressable onPress={toggleCamera} style={styles.liveAction}><Text style={styles.liveActionText}>{cameraOff ? 'Turn video on' : 'Turn video off'}</Text></Pressable>
              <Pressable onPress={flipCamera} style={styles.liveAction}><Text style={styles.liveActionText}>Flip camera</Text></Pressable>
            </View>
            <View style={styles.liveActions}>
              <Pressable onPress={() => router.push(`/live/${selected.id}/invite`)} style={styles.liveAction}><Text style={styles.liveActionText}>＋ Guest</Text></Pressable>
              <Pressable onPress={() => router.push(`/live/${selected.id}/moderation`)} style={styles.liveAction}><Text style={styles.liveActionText}>🛡 Moderation</Text></Pressable>
              <Pressable onPress={() => router.push('/settings/live')} style={styles.liveAction}><Text style={styles.liveActionText}>Settings</Text></Pressable>
              <Pressable onPress={() => router.push('/live/history')} style={styles.liveAction}><Text style={styles.liveActionText}>History</Text></Pressable>
            </View>
            </>
          ) : null}
          <Text style={styles.status}>{message}</Text>
          {isBroadcasting ? (
            <Pressable style={[styles.primary, styles.stopButton]} onPress={finishBroadcast} disabled={busy}>
              <Text style={styles.primaryText}>{busy ? 'Ending…' : 'End live video'}</Text>
            </Pressable>
          ) : isWatching ? (
            <Pressable style={styles.secondary} onPress={() => { stopMedia(); setSelected(null); setMessage('You left the live video.'); }}>
              <Text style={styles.secondaryText}>Leave live video</Text>
            </Pressable>
          ) : selected ? (
            <>
              <Pressable style={styles.primary} onPress={retryBroadcast} disabled={busy}>
                <Text style={styles.primaryText}>{busy ? 'Connecting…' : 'Retry broadcast'}</Text>
              </Pressable>
              <Pressable style={styles.secondary} onPress={finishBroadcast} disabled={busy}>
                <Text style={styles.secondaryText}>End live session</Text>
              </Pressable>
            </>
          ) : (
            <View style={styles.createCard}>
              <Text style={styles.sectionTitle}>Start a live video</Text>
              <Text style={styles.helper}>Broadcast from your phone camera and microphone. Your live video can be watched by people who can view your profile.</Text>
              <TextInput value={title} onChangeText={setTitle} placeholder="Add a title…" placeholderTextColor={theme.textMuted} maxLength={100} style={styles.input} />
              <Pressable style={[styles.primary, (!title.trim() || busy) && styles.disabled]} onPress={createAndGoLive} disabled={!title.trim() || busy}>
                {busy ? <ActivityIndicator color={theme.onAccent} /> : <Text style={styles.primaryText}>Go live</Text>}
              </Pressable>
            </View>
          )}
          {!selected ? (
            <View style={styles.listBlock}>
              <View style={styles.listHeading}>
                <Text style={styles.sectionTitle}>Live now</Text>
                <Pressable onPress={refresh} accessibilityRole="button"><Text style={styles.refresh}>Refresh</Text></Pressable>
              </View>
              {sessions.length ? sessions.map((item) => (
                <Pressable key={item.id} style={styles.session} onPress={() => joinLive(item)} disabled={busy}>
                  <View style={styles.sessionIcon}><Text style={styles.sessionIconText}>●</Text></View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.sessionTitle} numberOfLines={1}>{item.title}</Text>
                    <Text style={styles.sessionMeta}>@{item.creator?.username || 'Esogram creator'} · {item.status === 'live' ? 'Live now' : 'Starting'}</Text>
                  </View>
                  <Text style={styles.join}>Watch</Text>
                </Pressable>
              )) : <Text style={styles.empty}>No one is live right now.</Text>}
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
      {activity && selected && (isBroadcasting || isWatching) ? <LiveActivities key={`${selected.id}-${activity}`} liveId={selected.id} host={isBroadcasting} mode={activity} close={() => setActivity(null)} /> : null}
      <Sheet visible={filterOpen && isBroadcasting} title="Preview filters" onClose={() => setFilterOpen(false)}>
        <Text style={{ color: theme.textMuted }}>These filters change your preview only.</Text>
        {Object.keys(FILTERS).map(name => <ListRow key={name} title={name} subtitle={filter === name ? 'Selected' : undefined} onPress={() => { setFilter(name); setFilterOpen(false); }} />)}
      </Sheet>
    </SafeAreaView>
  );
}

function makeStyles(theme, gutter) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: theme.background },
    header: { minHeight: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: gutter, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border },
    back: { width: 48, minHeight: TOUCH_TARGET, justifyContent: 'center' },
    backText: { color: theme.text, fontSize: 34, lineHeight: 38 },
    headerTitle: { color: theme.text, fontSize: 18, fontWeight: '700' },
    content: { padding: gutter, gap: 16 },
    status: { color: theme.textMuted, fontSize: 14, lineHeight: 20 },
    edgeTools: { position: 'absolute', right: 10, top: 54, gap: 8 },
    edgeButton: { width: 48, height: 48, borderRadius: 24, backgroundColor: theme.scrim, alignItems: 'center', justifyContent: 'center' },
    viewerPill: { position: 'absolute', top: 14, right: 14, backgroundColor: '#00000099', borderRadius: 16, paddingHorizontal: 10, paddingVertical: 7 },
    viewerText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
    floatingHeart: { position: 'absolute', right: 24, bottom: 90, fontSize: 42, zIndex: 5 },
    liveActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between' },
    liveAction: { minHeight: 46, flexGrow: 1, flexBasis: '22%', borderRadius: 24, backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
    liveActionText: { color: theme.text, fontSize: 12, fontWeight: '800' },
    commentsCard: { backgroundColor: theme.surface, borderRadius: 16, borderWidth: 1, borderColor: theme.border, padding: 12, gap: 10 },
    commentsTitle: { color: theme.text, fontSize: 15, fontWeight: '700' },
    commentsList: { maxHeight: 190 },
    commentLine: { color: theme.text, fontSize: 13, lineHeight: 19, marginBottom: 7 },
    commentUser: { fontWeight: '800', color: theme.accent },
    pinnedComment: { backgroundColor: '#5B4A13', borderRadius: 6, overflow: 'hidden', padding: 4 },
    commentComposer: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    commentInput: { flex: 1, minHeight: 42, borderRadius: 21, backgroundColor: theme.input, color: theme.text, paddingHorizontal: 14, borderWidth: 1, borderColor: theme.border },
    sendComment: { minHeight: 42, paddingHorizontal: 15, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.accent },
    sendCommentText: { color: theme.onAccent, fontWeight: '700', fontSize: 13 },
    createCard: { backgroundColor: theme.surface, borderRadius: 18, borderWidth: 1, borderColor: theme.border, padding: 16, gap: 12 },
    sectionTitle: { color: theme.text, fontSize: 17, fontWeight: '700' },
    helper: { color: theme.textMuted, fontSize: 13, lineHeight: 19 },
    input: { minHeight: 50, borderRadius: 12, borderWidth: 1, borderColor: theme.border, color: theme.text, backgroundColor: theme.input, paddingHorizontal: 14, fontSize: 15 },
    primary: { minHeight: 50, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.accent, paddingHorizontal: 18 },
    primaryText: { color: theme.onAccent, fontSize: 15, fontWeight: '700' },
    disabled: { opacity: 0.5 },
    stopButton: { backgroundColor: theme.danger },
    secondary: { minHeight: 48, borderRadius: 14, borderWidth: 1, borderColor: theme.border, alignItems: 'center', justifyContent: 'center' },
    secondaryText: { color: theme.text, fontWeight: '700' },
    videoFrame: { width: '100%', aspectRatio: 9 / 16, maxHeight: 560, backgroundColor: theme.mediaBackground, borderRadius: 18, overflow: 'hidden' },
    liveBadge: { position: 'absolute', top: 14, left: 14, backgroundColor: theme.danger, borderRadius: 7, paddingHorizontal: 10, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 6 },
    liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#FFFFFF' },
    liveBadgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
    listBlock: { gap: 12, marginTop: 6 },
    listHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    refresh: { color: theme.accent, fontWeight: '600' },
    session: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surface, minHeight: 72 },
    sessionIcon: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.skeleton },
    sessionIconText: { color: theme.danger, fontSize: 15 },
    sessionTitle: { color: theme.text, fontSize: 15, fontWeight: '700' },
    sessionMeta: { color: theme.textMuted, fontSize: 12, marginTop: 4 },
    join: { color: theme.accent, fontWeight: '700' },
    empty: { color: theme.textMuted, fontSize: 13, paddingVertical: 12 },
  });
}
