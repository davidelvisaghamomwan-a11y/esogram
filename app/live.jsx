import { Ionicons } from '@expo/vector-icons';
import { LiveActivities } from '@/components/live/LiveActivities';
import { LiveFaceArOverlay } from '@/components/live/LiveFaceArOverlay';
import { FACE_EFFECT_OPTIONS } from '@/lib/media/faceLandmarker';
import { Sheet, ListRow } from '@/components/profile/ui';
import { guardRestrictedAction } from '@/lib/restrictedActions';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Animated, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { RTCView, mediaDevices, RTCPeerConnection } from '@/lib/webrtc';
import { useTheme } from '@/lib/theme';
import { Camera } from 'expo-camera';
import { requestRecordingPermissionsAsync } from 'expo-audio';
import { configureCallAudio } from '@/lib/backgroundAudio';
import { startBackgroundWork } from '@/lib/backgroundWork';
import { useLayout, TOUCH_TARGET } from '@/lib/layout';
import { useLiveUpgradeStore } from '@/store/liveUpgradeStore';
import { useProfileStore } from '@/store/profileStore';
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

async function publishWhip(url, onPreview, existingStream) {
  const stream = existingStream ?? await mediaDevices.getUserMedia({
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
      throw new Error('The live broadcast could not connect. Check your connection and try again.');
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
      throw new Error('This live video is not available yet. Try again in a moment.');
    }
    await pc.setRemoteDescription({ type: 'answer', sdp: await response.text() });
    return pc;
  } catch (error) {
    pc.close();
    throw error;
  }
}

const FILTERS = { Original: 'transparent', Warm: 'rgba(255,163,64,0.22)', Cool: 'rgba(80,155,255,0.22)', Soft: 'rgba(255,255,255,0.18)' };

function liveErrorMessage(error, fallback) {
  const message = error instanceof Error ? error.message.trim() : '';
  if (!message) return fallback;
  if (/cloudflare|stream_upstream|stream_invalid|\bwhip\b|\bsdp\b|\bICE\b|HTTP \d{3}/i.test(message)) {
    return 'Live video could not be started right now. Please try again in a moment.';
  }
  if (/NotAllowedError|Permission denied|camera access|microphone access|allow camera|allow microphone/i.test(message)) {
    return 'Allow camera and microphone access to go live. Check your device settings and try again.';
  }
  if (/network|failed to fetch|fetch failed|timeout|timed out|offline/i.test(message)) {
    return 'Check your internet connection and try again.';
  }
  return message;
}

async function ensureLivePermissions() {
  const camera = await Camera.requestCameraPermissionsAsync().catch(() => null);
  if (!camera?.granted) {
    throw new Error('Allow camera access to go live. Check your device settings and try again.');
  }
  const microphone = await requestRecordingPermissionsAsync().catch(() => null);
  if (!microphone?.granted) {
    throw new Error('Allow microphone access to go live. Check your device settings and try again.');
  }
}

export default function LiveScreen() {
  const params = useLocalSearchParams();
  const theme = useTheme();
  const { gutter } = useLayout();
  const me = useProfileStore((state) => state.me);
  const myAvatar = useProfileStore((state) => state.users[state.me]?.avatar ?? '');
  const [activity, setActivity] = useState(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [browseOpen, setBrowseOpen] = useState(false);
  const [filter, setFilter] = useState('Original');
  const [faceArOpen, setFaceArOpen] = useState(false);
  const [faceEffect, setFaceEffect] = useState('none');
  const [light, setLight] = useState(false);
  const openedWatch = useRef(null);
  const [title, setTitle] = useState(typeof params.title === 'string' ? params.title : '');
  const [sessions, setSessions] = useState([]);
  const [selected, setSelected] = useState(null);
  const [preview, setPreview] = useState(null);
  const [remote, setRemote] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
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

  // Keep the live broadcaster's mic, camera and network alive off-screen.
  useEffect(() => {
    if (!isBroadcasting) return;
    void configureCallAudio();
    const release = startBackgroundWork(
      'live',
      'You are live',
      'Your live broadcast keeps running while you use other apps.'
    );
    return () => release();
  }, [isBroadcasting]);
  const heartFloat = useRef(new Animated.Value(0)).current;
  const lastVideoTap = useRef(0);
  const peerRef = useRef(null);
  const streamRef = useRef(null);
  const previewStreamRef = useRef(null);
  const endingRef = useRef(false);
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
      previewStreamRef.current?.getTracks?.().forEach((track) => track.stop());
    };
  }, [refresh]);

  // Show the host camera full screen before the broadcast starts.
  useEffect(() => {
    if (selected?.id || isBroadcasting || isWatching || endingRef.current || Platform.OS === 'web') return undefined;
    let cancelled = false;
    mediaDevices.getUserMedia({
      audio: true,
      video: { facingMode: 'user', width: 1280, height: 720, frameRate: 30 },
    }).then((stream) => {
      if (cancelled) {
        stream.getTracks?.().forEach((track) => track.stop());
        return;
      }
      previewStreamRef.current = stream;
      if (mounted.current) setPreview(stream);
    }).catch(() => {
      if (!cancelled && mounted.current) setMessage('Allow camera access to preview before going LIVE.');
    });
    return () => {
      cancelled = true;
      const stream = previewStreamRef.current;
      previewStreamRef.current = null;
      if (stream) {
        stream.getTracks?.().forEach((track) => track.stop());
        if (mounted.current) setPreview((current) => (current === stream ? null : current));
      }
    };
  }, [selected?.id, isBroadcasting, isWatching]);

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

  const startBroadcast = async (session, publishUrl, existingStream) => {
    setBusy(true);
    setMessage('Connecting your camera and microphone…');
    try {
      const connection = await publishWhip(publishUrl, (stream) => {
        streamRef.current = stream;
        if (mounted.current) setPreview(stream);
      }, existingStream);
      peerRef.current = connection.pc;
      if (mounted.current) {
        setMicMuted(false);
        setCameraOff(false);
        setViewerCount(0);
        setLight(false);
        setIsBroadcasting(true);
        setSelected(session);
        setMessage('You are live.');
      }
      await refresh();
    } catch (error) {
      peerRef.current?.close();
      streamRef.current?.getTracks?.().forEach((track) => track.stop());
      peerRef.current = null;
      streamRef.current = null;
      if (mounted.current) {
        setPreview(null);
        setMessage(liveErrorMessage(error, 'Could not start the live video.'));
      }
      throw error;
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const createAndGoLive = async () => {
    if (busy || !guardRestrictedAction('live')) return;
    if (Platform.OS === 'web') { setMessage('Broadcasting is available in the Esogram mobile app.'); return; }
    setBusy(true);
    try {
      await ensureLivePermissions();
      const liveTitle = title.trim() || `${me || 'Esogram'} LIVE`;
      const result = await createLiveSession(liveTitle);
      const existingStream = previewStreamRef.current;
      previewStreamRef.current = null;
      setSelected(result.live);
      setTitle('');
      await startBroadcast(result.live, result.publish_url, existingStream);
    } catch (error) {
      setMessage(liveErrorMessage(error, 'Could not create the live video.'));
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const retryBroadcast = async () => {
    if (!selected || busy) return;
    setBusy(true);
    try {
      await ensureLivePermissions();
      const result = await fetchLiveSession(selected.id);
      if (!result.publish_url) throw new Error('The broadcast link is unavailable. End this session and create a new live video.');
      await startBroadcast(result.live, result.publish_url);
    } catch (error) {
      setMessage(liveErrorMessage(error, 'Could not reconnect to the broadcast.'));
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
      endingRef.current = true;
      stopMedia();
      setSelected(null);
      setMessage('Your live video has ended. The recording will be available after processing.');
      router.replace(`/live/${selected.id}/summary`);
    } catch (error) {
      setMessage(liveErrorMessage(error, 'Could not end the live video. Try again.'));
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
      setSelected({ ...result.live, creator: result.live.creator ?? session.creator });
      setIsWatching(true);
      setMessage('Watching live');
    } catch (error) {
      if (joined) void leaveLiveSession(session.id).catch(() => {});
      setRemote(null);
      setMessage(liveErrorMessage(error, 'Could not join this live video.'));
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

  const shareCurrentLive = () => {
    if (!selected?.id) return;
    void Share.share({ message: `${isBroadcasting ? 'Watch my' : 'Watch this'} Esogram Live: esogram://live/${selected.id}` }).catch(() => {});
  };

  const openGifts = () => {
    if (!selected?.id) return;
    router.push(isBroadcasting ? `/live/${selected.id}/gifts` : `/live/${selected.id}/gift`);
  };

  const closeLive = () => {
    if (isWatching) {
      stopMedia();
      setSelected(null);
      setMessage('You left the live video.');
    } else if (isBroadcasting) {
      void finishBroadcast();
    } else if (selected) {
      void finishBroadcast();
    } else {
      router.back();
    }
  };

  const styles = makeStyles(theme, gutter);
  const inLiveRoom = isBroadcasting || isWatching;
  const videoStream = preview || remote;
  const hostName = isWatching ? (selected?.creator?.username || 'Live host') : (me || 'You');
  const hostAvatar = isWatching ? (selected?.creator?.avatar_url || '') : myAvatar;
  const hostSubtitle = isBroadcasting ? 'You are LIVE' : isWatching ? (selected?.title || 'Watching LIVE') : 'Ready to go LIVE';

  const hostTools = isBroadcasting && selected ? [
    { key: 'mic', icon: micMuted ? 'mic-off' : 'mic', label: micMuted ? 'Unmute' : 'Mute', onPress: toggleMic },
    { key: 'camera', icon: cameraOff ? 'videocam-off' : 'videocam', label: cameraOff ? 'Video on' : 'Video off', onPress: toggleCamera },
    { key: 'flip', icon: 'camera-reverse-outline', label: 'Flip', onPress: flipCamera },
    { key: 'light', icon: light ? 'flash' : 'flash-off-outline', label: 'Light', onPress: toggleLight },
    { key: 'filter', icon: 'color-filter-outline', label: 'Filters', onPress: () => setFilterOpen(true) },
    { key: 'faceAr', icon: 'happy-outline', label: 'Face AR', onPress: () => setFaceArOpen(true) },
    { key: 'qa', icon: 'help-circle-outline', label: 'Q&A', onPress: () => setActivity('questions') },
    { key: 'games', icon: 'game-controller-outline', label: 'Games', onPress: () => setActivity('games') },
    { key: 'guest', icon: 'person-add-outline', label: 'Guest', onPress: () => router.push(`/live/${selected.id}/invite`) },
    { key: 'moderation', icon: 'shield-checkmark-outline', label: 'Moderation', onPress: () => router.push(`/live/${selected.id}/moderation`) },
    { key: 'settings', icon: 'settings-outline', label: 'Settings', onPress: () => router.push('/settings/live') },
    { key: 'history', icon: 'time-outline', label: 'History', onPress: () => router.push('/live/history') },
  ] : [];

  return (
    <View style={styles.screen}>
      {videoStream ? (
        <RTCView streamURL={videoStream?.toURL()} style={StyleSheet.absoluteFill} objectFit="cover" pointerEvents="none" />
      ) : (
        <View style={styles.emptyVideo}>
          {busy || isWatching ? <ActivityIndicator color="#FFFFFF" size="large" /> : <Ionicons name="videocam-outline" size={52} color="rgba(255,255,255,0.65)" />}
          <Text style={styles.emptyVideoText}>
            {isWatching ? 'Connecting to live video…' : isBroadcasting ? 'Starting camera…' : Platform.OS === 'web' ? 'Go LIVE is available in the Esogram mobile app.' : 'Camera preview'}
          </Text>
        </View>
      )}
      {isBroadcasting ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: FILTERS[filter] }]} /> : null}
      {isBroadcasting && Platform.OS === 'web' ? <LiveFaceArOverlay active={isBroadcasting} effect={faceEffect} strength={80} /> : null}
      {isWatching ? (
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => {
            const current = Date.now();
            if (current - lastVideoTap.current < 320) handleHeart();
            lastVideoTap.current = current;
          }}
          accessibilityLabel="Double tap to send a heart"
        />
      ) : null}

      <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined} pointerEvents="box-none">
        <SafeAreaView style={styles.safe} edges={['top', 'bottom']} pointerEvents="box-none">
          <View style={styles.topBar}>
            <Pressable onPress={closeLive} style={styles.closeButton} accessibilityRole="button" accessibilityLabel={isWatching ? 'Leave LIVE' : isBroadcasting ? 'End LIVE' : 'Close'}>
              <Ionicons name="close" size={26} color="#FFFFFF" />
            </Pressable>
            <View style={styles.hostPill}>
              {hostAvatar ? (
                <Image source={{ uri: hostAvatar }} style={styles.hostAvatarImage} />
              ) : (
                <View style={styles.hostAvatar}><Ionicons name="person" size={20} color="#FFFFFF" /></View>
              )}
              <View style={styles.hostInfo}>
                <View style={styles.hostNameRow}>
                  <Text style={styles.hostName} numberOfLines={1}>@{hostName}</Text>
                  {inLiveRoom ? <View style={styles.liveTag}><Text style={styles.liveTagText}>LIVE</Text></View> : null}
                </View>
                <Text style={styles.hostSub} numberOfLines={1}>{hostSubtitle}</Text>
              </View>
            </View>
            <View style={styles.topRight}>
              {inLiveRoom ? (
                <View style={styles.viewerPill} accessibilityLabel={`${viewerCount} watching`}>
                  <Ionicons name="eye" size={15} color="#FFFFFF" />
                  <Text style={styles.viewerText}>{viewerCount} watching</Text>
                </View>
              ) : !selected ? (
                <>
                  {sessions.length ? (
                    <Pressable style={styles.topPill} onPress={() => setBrowseOpen(true)} accessibilityRole="button" accessibilityLabel="Live now">
                      <View style={styles.liveDot} />
                      <Text style={styles.topPillText}>Live now {sessions.length}</Text>
                    </Pressable>
                  ) : null}
                  <Pressable style={styles.topIconButton} onPress={() => router.push('/live/history')} accessibilityRole="button" accessibilityLabel="Live history">
                    <Ionicons name="time-outline" size={22} color="#FFFFFF" />
                  </Pressable>
                </>
              ) : null}
            </View>
          </View>

          {message && !(selected && !inLiveRoom) ? (
            <View pointerEvents="none" style={styles.statusPill}><Text style={styles.statusText}>{message}</Text></View>
          ) : null}

          <View style={styles.spacer} pointerEvents="box-none" />

          <View style={styles.bottomArea} pointerEvents="box-none">
            {inLiveRoom && selected ? (
              <View style={styles.liveBottomRow} pointerEvents="box-none">
                <View style={styles.commentColumn} pointerEvents="box-none">
                  <ScrollView style={styles.commentsList} contentContainerStyle={styles.commentsContent} nestedScrollEnabled showsVerticalScrollIndicator={false}>
                    {comments.length ? comments.slice(-30).map((comment) => (
                      <Pressable key={comment.id} onLongPress={() => moderateComment(comment)} delayLongPress={350}>
                        <Text style={[styles.commentLine, comment.is_pinned && styles.pinnedComment]}>
                          <Text style={styles.commentUser}>{comment.is_pinned ? '📌 ' : ''}{comment.username || 'User'} </Text>{comment.text}
                        </Text>
                      </Pressable>
                    )) : <Text style={styles.emptyComment}>Be the first to comment.</Text>}
                  </ScrollView>

                  {isWatching ? (
                    <View style={styles.extraTools}>
                      <Pressable onPress={() => setActivity('questions')} style={styles.toolChip} accessibilityRole="button">
                        <Ionicons name="help-circle-outline" size={15} color="#FFFFFF" />
                        <Text style={styles.toolChipText}>Q&amp;A</Text>
                      </Pressable>
                      <Pressable onPress={() => setActivity('games')} style={styles.toolChip} accessibilityRole="button">
                        <Ionicons name="game-controller-outline" size={15} color="#FFFFFF" />
                        <Text style={styles.toolChipText}>Games</Text>
                      </Pressable>
                    </View>
                  ) : null}

                  {isBroadcasting ? (
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.hostTools} contentContainerStyle={styles.hostToolsContent}>
                      {hostTools.map((tool) => (
                        <Pressable key={tool.key} onPress={tool.onPress} style={styles.toolChip} accessibilityRole="button" accessibilityLabel={tool.label}>
                          <Ionicons name={tool.icon} size={15} color="#FFFFFF" />
                          <Text style={styles.toolChipText}>{tool.label}</Text>
                        </Pressable>
                      ))}
                    </ScrollView>
                  ) : null}

                  <View style={styles.composerRow}>
                    <View style={styles.composer}>
                      <TextInput
                        value={commentText}
                        onChangeText={setCommentText}
                        placeholder="Add a comment…"
                        placeholderTextColor="rgba(255,255,255,0.7)"
                        maxLength={500}
                        style={styles.commentInput}
                        returnKeyType="send"
                        onSubmitEditing={submitComment}
                      />
                    </View>
                    <Pressable
                      onPress={submitComment}
                      disabled={!commentText.trim() || sendingComment}
                      style={[styles.sendButton, (!commentText.trim() || sendingComment) && styles.disabled]}
                      accessibilityRole="button"
                      accessibilityLabel="Send comment">
                      {sendingComment ? <ActivityIndicator color="#FFFFFF" size="small" /> : <Ionicons name="arrow-up" size={20} color="#FFFFFF" />}
                    </Pressable>
                  </View>
                </View>

                <View style={styles.actionRail}>
                  {isWatching ? (
                    <Pressable onPress={handleHeart} style={styles.railButton} accessibilityRole="button" accessibilityLabel="Send a heart">
                      <View style={styles.railIcon}><Ionicons name="heart" size={27} color="#FE2C55" /></View>
                      <Text style={styles.railLabel}>{heartCount}</Text>
                    </Pressable>
                  ) : null}
                  <Pressable onPress={openGifts} style={styles.railButton} accessibilityRole="button" accessibilityLabel="Gift">
                    <View style={styles.railIcon}><Ionicons name="gift" size={25} color="#FFFFFF" /></View>
                    <Text style={styles.railLabel}>Gift</Text>
                  </Pressable>
                  <Pressable onPress={shareCurrentLive} style={styles.railButton} accessibilityRole="button" accessibilityLabel="Share">
                    <View style={styles.railIcon}><Ionicons name="arrow-redo" size={25} color="#FFFFFF" /></View>
                    <Text style={styles.railLabel}>Share</Text>
                  </Pressable>
                  {isWatching ? (
                    <Pressable onPress={reportCurrentLive} style={styles.railButton} accessibilityRole="button" accessibilityLabel="Report LIVE">
                      <View style={styles.railIcon}><Ionicons name="ellipsis-horizontal" size={24} color="#FFFFFF" /></View>
                    </Pressable>
                  ) : (
                    <>
                      <Pressable onPress={flipCamera} style={styles.railButton} accessibilityRole="button" accessibilityLabel="Flip camera">
                        <View style={styles.railIcon}><Ionicons name="camera-reverse" size={25} color="#FFFFFF" /></View>
                        <Text style={styles.railLabel}>Flip</Text>
                      </Pressable>
                      <Pressable onPress={() => void finishBroadcast()} disabled={busy} style={styles.railButton} accessibilityRole="button" accessibilityLabel="End live video">
                        <View style={[styles.railIcon, styles.endRailIcon]}><Ionicons name="power" size={24} color="#FFFFFF" /></View>
                        <Text style={styles.railLabel}>End LIVE</Text>
                      </Pressable>
                    </>
                  )}
                </View>
              </View>
            ) : selected ? (
              <View style={styles.retryCard}>
                <Text style={styles.retryTitle}>{selected.title || 'LIVE session'}</Text>
                <Text style={styles.retryText}>{message || 'Your camera could not start.'}</Text>
                <Pressable style={[styles.goLiveButton, busy && styles.disabled]} onPress={retryBroadcast} disabled={busy} accessibilityRole="button">
                  {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.goLiveText}>Retry broadcast</Text>}
                </Pressable>
                <Pressable style={[styles.secondaryButton, busy && styles.disabled]} onPress={() => void finishBroadcast()} disabled={busy} accessibilityRole="button">
                  <Text style={styles.secondaryText}>End live session</Text>
                </Pressable>
              </View>
            ) : (
              <View style={styles.setupArea}>
                <Text style={styles.setupHint}>
                  {Platform.OS === 'web' ? 'Use the Esogram mobile app to go LIVE.' : 'Your camera and microphone preview is ready.'}
                </Text>
                <TextInput
                  value={title}
                  onChangeText={setTitle}
                  placeholder="Add a title (optional)…"
                  placeholderTextColor="rgba(255,255,255,0.72)"
                  maxLength={100}
                  style={styles.titleInput}
                />
                <Pressable style={[styles.goLiveButton, busy && styles.disabled]} onPress={createAndGoLive} disabled={busy} accessibilityRole="button" accessibilityLabel="Go LIVE">
                  {busy ? <ActivityIndicator color="#FFFFFF" /> : <><Ionicons name="radio-button-on" size={19} color="#FFFFFF" /><Text style={styles.goLiveText}>Go LIVE</Text></>}
                </Pressable>
              </View>
            )}
          </View>
        </SafeAreaView>
      </KeyboardAvoidingView>

      {heartVisible ? (
        <Animated.Text
          pointerEvents="none"
          style={[styles.floatingHeart, {
            opacity: heartFloat.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 1, 0] }),
            transform: [
              { translateY: heartFloat.interpolate({ inputRange: [0, 1], outputRange: [0, -180] }) },
              { scale: heartFloat.interpolate({ inputRange: [0, 0.25, 1], outputRange: [0.5, 1.25, 1] }) },
              { rotate: '-12deg' },
            ],
          }]}>❤️</Animated.Text>
      ) : null}

      {activity && selected && inLiveRoom ? <LiveActivities key={`${selected.id}-${activity}`} liveId={selected.id} host={isBroadcasting} mode={activity} close={() => setActivity(null)} /> : null}
      <Sheet visible={browseOpen && !selected} title="Live now" onClose={() => setBrowseOpen(false)}>
        {sessions.length ? sessions.map((item) => (
          <ListRow
            key={item.id}
            title={item.title}
            subtitle={`@${item.creator?.username || 'Esogram creator'} · ${item.status === 'live' ? 'Live now' : 'Starting'}`}
            onPress={() => {
              setBrowseOpen(false);
              void joinLive(item);
            }}
          />
        )) : <Text style={{ color: theme.textMuted }}>No one is live right now.</Text>}
      </Sheet>
      <Sheet visible={filterOpen && isBroadcasting} title="Preview filters" onClose={() => setFilterOpen(false)}>
        <Text style={{ color: theme.textMuted }}>These filters change your preview only.</Text>
        {Object.keys(FILTERS).map(name => <ListRow key={name} title={name} subtitle={filter === name ? 'Selected' : undefined} onPress={() => { setFilter(name); setFilterOpen(false); }} />)}
      </Sheet>
      <Sheet visible={faceArOpen && isBroadcasting} title="Face AR" onClose={() => setFaceArOpen(false)}>
        <Text style={{ color: theme.textMuted }}>
          {Platform.OS === 'web'
            ? 'Real-time MediaPipe face effects on your live camera preview.'
            : 'Real-time face tracking runs on web; native Android/iOS camera tracking requires a native AR SDK build.'}
        </Text>
        {FACE_EFFECT_OPTIONS.map((item) => (
          <ListRow
            key={item.id}
            title={item.label}
            subtitle={faceEffect === item.id ? 'Selected' : undefined}
            onPress={() => { setFaceEffect(item.id); setFaceArOpen(false); }}
          />
        ))}
      </Sheet>
    </View>
  );
}

function makeStyles(theme, gutter) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: '#000000' },
    emptyVideo: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: '#000000', paddingHorizontal: 24 },
    emptyVideoText: { color: 'rgba(255,255,255,0.78)', fontSize: 14, textAlign: 'center' },
    overlay: { flex: 1 },
    safe: { flex: 1 },
    topBar: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: gutter, paddingTop: 8, paddingBottom: 8 },
    closeButton: { width: TOUCH_TARGET, height: TOUCH_TARGET, borderRadius: TOUCH_TARGET / 2, backgroundColor: 'rgba(0,0,0,0.4)', alignItems: 'center', justifyContent: 'center' },
    hostPill: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 9, backgroundColor: 'rgba(0,0,0,0.42)', borderRadius: 26, paddingVertical: 5, paddingLeft: 5, paddingRight: 12 },
    hostAvatar: { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(255,255,255,0.22)', alignItems: 'center', justifyContent: 'center' },
    hostAvatarImage: { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(255,255,255,0.22)' },
    hostInfo: { flex: 1, minWidth: 0 },
    hostNameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    hostName: { color: '#FFFFFF', fontWeight: '800', fontSize: 14, flexShrink: 1 },
    hostSub: { color: 'rgba(255,255,255,0.82)', fontSize: 11, marginTop: 1 },
    liveTag: { backgroundColor: '#FE2C55', borderRadius: 4, paddingHorizontal: 5, paddingVertical: 2 },
    liveTagText: { color: '#FFFFFF', fontSize: 9, fontWeight: '900', letterSpacing: 0.6 },
    topRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    viewerPill: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(0,0,0,0.46)', borderRadius: 16, paddingHorizontal: 10, paddingVertical: 7 },
    viewerText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
    topPill: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(0,0,0,0.46)', borderRadius: 16, paddingHorizontal: 10, paddingVertical: 8 },
    topPillText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
    topIconButton: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.46)', alignItems: 'center', justifyContent: 'center' },
    liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#FE2C55' },
    spacer: { flex: 1 },
    statusPill: { alignSelf: 'center', maxWidth: '86%', backgroundColor: 'rgba(0,0,0,0.66)', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 7, marginTop: 2 },
    statusText: { color: '#FFFFFF', fontSize: 12, textAlign: 'center' },
    bottomArea: { paddingHorizontal: gutter, paddingBottom: 10 },
    liveBottomRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
    commentColumn: { flex: 1, minWidth: 0, gap: 8 },
    commentsList: { maxHeight: 190 },
    commentsContent: { paddingBottom: 2, gap: 5 },
    commentLine: { color: '#FFFFFF', fontSize: 13, lineHeight: 19, backgroundColor: 'rgba(0,0,0,0.3)', borderRadius: 10, paddingHorizontal: 9, paddingVertical: 4, overflow: 'hidden', alignSelf: 'flex-start', textShadowColor: 'rgba(0,0,0,0.85)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 2 },
    commentUser: { fontWeight: '800', color: '#FFFFFF' },
    pinnedComment: { backgroundColor: 'rgba(255,214,10,0.28)' },
    emptyComment: { color: 'rgba(255,255,255,0.78)', fontSize: 12, backgroundColor: 'rgba(0,0,0,0.3)', alignSelf: 'flex-start', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 10 },
    composerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    composer: { flex: 1, minHeight: 44, borderRadius: 22, backgroundColor: 'rgba(0,0,0,0.46)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.24)', justifyContent: 'center', paddingHorizontal: 14 },
    commentInput: { color: '#FFFFFF', fontSize: 14, paddingVertical: 8, minHeight: 42 },
    sendButton: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#FE2C55', alignItems: 'center', justifyContent: 'center' },
    disabled: { opacity: 0.5 },
    actionRail: { width: 60, alignItems: 'center', gap: 13, paddingBottom: 2 },
    railButton: { alignItems: 'center', gap: 4 },
    railIcon: { width: 46, height: 46, borderRadius: 23, backgroundColor: 'rgba(0,0,0,0.42)', alignItems: 'center', justifyContent: 'center' },
    endRailIcon: { backgroundColor: '#FE2C55' },
    railLabel: { color: '#FFFFFF', fontSize: 10, fontWeight: '700', textShadowColor: 'rgba(0,0,0,0.85)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 2 },
    hostTools: { maxHeight: 42 },
    hostToolsContent: { gap: 8, paddingVertical: 2, paddingRight: 4 },
    toolChip: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 38, paddingHorizontal: 11, borderRadius: 19, backgroundColor: 'rgba(0,0,0,0.48)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.16)' },
    toolChipText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
    extraTools: { flexDirection: 'row', gap: 8 },
    setupArea: { gap: 12, paddingBottom: 4 },
    setupHint: { color: 'rgba(255,255,255,0.82)', fontSize: 12, textAlign: 'center', textShadowColor: 'rgba(0,0,0,0.8)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 2 },
    titleInput: { minHeight: 50, borderRadius: 25, backgroundColor: 'rgba(0,0,0,0.48)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.22)', paddingHorizontal: 18, color: '#FFFFFF', fontSize: 15 },
    goLiveButton: { minHeight: 56, borderRadius: 16, backgroundColor: '#FE2C55', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18, flexDirection: 'row', gap: 8 },
    goLiveText: { color: '#FFFFFF', fontSize: 17, fontWeight: '800', letterSpacing: 0.4 },
    secondaryButton: { minHeight: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.45)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)' },
    secondaryText: { color: '#FFFFFF', fontWeight: '700' },
    retryCard: { backgroundColor: 'rgba(0,0,0,0.62)', borderRadius: 18, padding: 16, gap: 12 },
    retryTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
    retryText: { color: 'rgba(255,255,255,0.82)', fontSize: 13, lineHeight: 19 },
    floatingHeart: { position: 'absolute', right: 24, bottom: 150, fontSize: 42, zIndex: 20 },
  });
}
