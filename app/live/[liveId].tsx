/**
 * Watch or host a live — /live/:liveId
 *
 * Deep links:
 *   esogram://live/123            open the stream as a viewer
 *   https://esogram.app/live/123  same screen on the web
 *   /live/123?host=1                 the host's own view (after Go Live)
 *
 * HOST VIEW
 *   Camera preview full-screen, End Live, viewers list, Add Guest (split-screen
 *   invite), mute, flip camera. End opens the summary with Watch Replay, Share
 *   as Reel, Save to Archive and Delete.
 *
 * VIEWER VIEW
 *   Video (or the host's picture when there is no stream), LIVE badge, viewer
 *   count, host avatar and Follow, X to close. Comments sit bottom-left, hearts
 *   float up on the right, and the bar has comment, heart, share and gifts.
 *
 * Double tap anywhere on the video sends a big heart. A gift plays a
 * full-screen animation and posts POST /live/:id/gift.
 *
 * A link to a stream that is over shows "This live has ended" and Go to
 * Profile, never a blank screen.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useLocalSearchParams } from 'expo-router';
import { useVideoPlayer, VideoView, type VideoSource } from 'expo-video';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { FloatingHearts, useFloatingHearts } from '@/components/live/FloatingHearts';
import { GiphyPickerSheet } from '@/components/giphy/GiphyPickerSheet';
import { gifPreview, isGifUrl } from '@/lib/giphy';
import { GiftPicker } from '@/components/live/GiftPicker';
import { LiveGiftSheet } from '@/components/live/LiveGiftSheet';
import { TranslatedText } from '@/components/live/TranslatedText';
import { Notice, Sheet, useNotice } from '@/components/profile/ui';
import {
  LIVE,
  LIVE_CHATTER,
  formatLiveDuration,
  formatViewers,
  type Gift,
  type LiveComment,
} from '@/lib/mockLive';
import { guardRestrictedAction } from '@/lib/restrictedActions';
import { useTheme } from '@/lib/theme';
import { COIN_VALUE_USD } from '@/data/mockGifts';
import { useGiftStore } from '@/store/giftStore';
import { useLiveStore } from '@/store/liveStore';
import { useProfileStore } from '@/store/profileStore';
import { go, goBack, goReplace } from '@/utils/navigation';
import { shareLiveLink } from '@/utils/liveDeepLink';

export default function LiveRoomScreen() {
  const params = useLocalSearchParams<{ liveId?: string; host?: string }>();
  const rawId = typeof params.liveId === 'string' ? params.liveId : '';
  // `?host=1` is the link Go Live replaces itself with. The store already
  // knows who started the stream, so the flag is documentation for the link.

  const session = useLiveStore((state) => state.session);
  const joinLive = useLiveStore((state) => state.joinLive);
  const isHost = useLiveStore((state) => state.isHost);
  const viewers = useLiveStore((state) => state.viewers);
  const comments = useLiveStore((state) => state.comments);
  const lastGift = useLiveStore((state) => state.lastGift);
  const ended = useLiveStore((state) => state.ended);
  const addComment = useLiveStore((state) => state.addComment);
  const addIncoming = useLiveStore((state) => state.addIncoming);
  const syncComments = useLiveStore((state) => state.syncComments);
  const sendGift = useLiveStore((state) => state.sendGift);
  const clearGift = useLiveStore((state) => state.clearGift);
  const endLive = useLiveStore((state) => state.endLive);
  const setViewers = useLiveStore((state) => state.setViewers);
  const deleteArchive = useLiveStore((state) => state.deleteArchive);
  const attachReel = useLiveStore((state) => state.attachReel);
  const toggleSaved = useLiveStore((state) => state.toggleSaved);

  const users = useProfileStore((state) => state.users);
  const me = useProfileStore((state) => state.me);
  const following = useProfileStore((state) => state.following);
  const toggleFollow = useProfileStore((state) => state.toggleFollow);
  const addReel = useProfileStore((state) => state.addReel);

  const theme = useTheme();
  const { notice, show } = useNotice();
  const { hearts, push, remove } = useFloatingHearts();
  const [gifOpen, setGifOpen] = useState(false);
  // The gold gift icon and the small one in the bar open this one sheet.
  const [liveGiftOpen, setLiveGiftOpen] = useState(false);
  const [heartsSent, setHeartsSent] = useState(0);
  const liveGifts = useGiftStore((state) => state.gifts);
  const [cameraPermission, requestCamera] = useCameraPermissions();

  const [draft, setDraft] = useState('');
  const [facing, setFacing] = useState<'back' | 'front'>('front');
  const [muted, setMuted] = useState(true);
  const [giftsOpen, setGiftsOpen] = useState(false);
  const [viewersOpen, setViewersOpen] = useState(false);
  const [guestOpen, setGuestOpen] = useState(false);
  const [guest, setGuest] = useState<LiveComment | null>(null);
  const [giftBurst, setGiftBurst] = useState<Gift | null>(null);
  const [seconds, setSeconds] = useState(0);
  const lastTap = useRef(0);

  // Play the stream when the live has a URL; otherwise show the poster.
  const streamSource = (session?.streamUrl ?? null) as VideoSource;
  const player = useVideoPlayer(streamSource, (instance) => {
    instance.loop = true;
    instance.muted = true;
  });

  /* Open the session once per id: the store keeps it for a warm link. */
  useEffect(() => {
    if (!rawId) return;
    if (session?.id === rawId) return;
    joinLive(rawId);
  }, [rawId, joinLive, session?.id]);

  /* Shared chat: the Worker stores every comment, so poll while the live is open. */
  useEffect(() => {
    if (!session?.id) return;
    void syncComments(session.id);
    const timer = setInterval(() => {
      void syncComments(session.id);
    }, 4000);
    return () => clearInterval(timer);
  }, [session?.id, syncComments]);

  useEffect(() => {
    if (isHost && cameraPermission && !cameraPermission.granted && cameraPermission.canAskAgain) {
      void requestCamera();
    }
  }, [cameraPermission, isHost, requestCamera]);

  useEffect(() => {
    if (!session?.streamUrl) return;
    player.muted = muted;
    player.play();
    return () => {
      player.pause();
    };
    // Only the stream URL and the mute switch matter: a comment must not
    // restart the player.
  }, [player, session?.streamUrl, muted]);

  /* The clock in the host bar and the duration the archive row keeps. */
  useEffect(() => {
    if (!session || !isHost) return;
    const started = new Date(session.startedAt).getTime();
    const timer = setInterval(() => {
      setSeconds(Math.max(0, Math.round((Date.now() - started) / 1000)));
    }, 1000);
    return () => clearInterval(timer);
  }, [isHost, session]);

  /* Viewers join over time. This is the demo of a real socket count. */
  const sessionId = session?.id;
  useEffect(() => {
    if (!sessionId) return;
    // Read the starting count once, so a comment does not reset the timer.
    const base = useLiveStore.getState().session?.viewers || 12;
    let current = base;
    const timer = setInterval(() => {
      current = Math.max(0, current + Math.round((Math.random() - 0.35) * Math.max(2, base * 0.03)));
      setViewers(current);
    }, 5000);
    return () => clearInterval(timer);
  }, [sessionId, setViewers]);

  /* Demo chat: other people type while the stream runs. */
  useEffect(() => {
    if (!sessionId || isHost) return;
    const timer = setInterval(() => {
      const handle = sampleViewer();
      const user = useProfileStore.getState().users[handle];
      addIncoming({
        username: handle,
        avatar: user?.avatar ?? `https://picsum.photos/seed/${handle}/100/100`,
        text: LIVE_CHATTER[Math.floor(Math.random() * LIVE_CHATTER.length)],
      });
    }, 4200);
    return () => clearInterval(timer);
  }, [addIncoming, isHost, sessionId]);

  /* The gift animation clears itself. */
  useEffect(() => {
    if (!lastGift) return;
    const gift = { id: lastGift.giftId, name: lastGift.giftName, emoji: lastGift.emoji, price: lastGift.price, big: lastGift.price >= 10 };
    setGiftBurst(gift);
    const timer = setTimeout(() => {
      setGiftBurst(null);
      clearGift();
    }, 2200);
    return () => clearTimeout(timer);
  }, [lastGift, clearGift]);

  const host = session ? users[session.hostUsername] : undefined;
  const hostFollowed = Boolean(following[me]?.includes(session?.hostUsername ?? ''));
  const recentComments = useMemo(() => comments.slice(-5), [comments]);

  const doubleTap = () => {
    if (!guardRestrictedAction('like')) return;
    const now = Date.now();
    if (now - lastTap.current < 300) {
      lastTap.current = 0;
      setHeartsSent((count) => count + 1);
      push('❤️', true);
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      return;
    }
    lastTap.current = now;
  };

  const send = () => {
    if (!guardRestrictedAction('comment')) return;
    const comment = addComment(draft);
    if (comment) setDraft('');
    push('❤️');
  };

  const sendHeart = () => {
    if (!guardRestrictedAction('like')) return;
    void Haptics.selectionAsync().catch(() => {});
    setHeartsSent((count) => count + 1);
    push(Math.random() > 0.7 ? '💖' : '❤️');
  };

  const share = async () => {
    if (!session) return;
    const url = shareLiveLink(session.id);
    try {
      await Share.share({ message: `Watch @${session.hostUsername} live on Instagram · ${url}`, url });
    } catch {
      show('Could not open the share sheet.');
    }
  };

  /**
   * A Live gift is instant: the coins leave the wallet, the chat gets the gift
   * row and the animation plays. With too few coins Buy Coins opens over the
   * live, and the sheet is still there on the way back.
   */
  const sendLiveGift = (gift: Gift) => {
    if (!session || isHost) return;
    if (useGiftStore.getState().balance < gift.price) {
      go('/gift/shop');
      return;
    }
    const paid = useGiftStore.getState().sendGift({
      item: {
        id: `live-${gift.id}`,
        name: gift.name,
        emoji: gift.emoji,
        priceCoins: gift.price,
        priceUSD: gift.price * COIN_VALUE_USD,
        category: 'hearts',
        isPremium: false,
      },
      senderId: me,
      receiverId: session.hostUsername,
      message: '',
      liveId: session.id,
      postType: 'live',
    });
    if (!paid) {
      show('Could not send this gift');
      return;
    }
    const item = sendGift(gift.id);
    if (item) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }
  };

  /* The top three gifters of this live, by coins sent. */
  const topGifters = useMemo(() => {
    const totals = new Map<string, number>();
    for (const gift of liveGifts) {
      if (gift.liveId !== session?.id) continue;
      const name = gift.senderUsername || gift.senderId;
      totals.set(name, (totals.get(name) ?? 0) + gift.priceCoins);
    }
    return [...totals.entries()]
      .sort((left, right) => right[1] - left[1])
      .slice(0, 3)
      .map(([name]) => name);
  }, [liveGifts, session?.id]);

  const rankColor = (username: string) => {
    const index = topGifters.indexOf(username);
    if (index === 0) return theme.rankGold;
    if (index === 1) return theme.rankSilver;
    if (index === 2) return theme.rankBronze;
    return null;
  };

  const finish = () => {
    const item = endLive();
    if (item) {
      show('You ended the live');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    }
  };

  const shareAsReel = () => {
    if (!session || !ended) return;
    if (!guardRestrictedAction('post')) return;
    const reelId = addReel(
      session.poster || `https://picsum.photos/seed/${session.id}/900/1600`,
      `${session.title} · Live replay`,
      { video: session.streamUrl ?? undefined, location: '', tagged: [] }
    );
    attachReel(ended.id, reelId);
    show('Saved as a reel');
    goReplace(`/reel/${reelId}`);
  };

  const deleteLive = () => {
    if (!ended) return;
    deleteArchive(ended.id);
    show('Live deleted');
    goReplace('/live/archive');
  };

  /* ------------------------------------------------------------------------ */
  /* Missing live                                                             */
  /* ------------------------------------------------------------------------ */

  if (!session) {
    return (
      <View style={styles.screen}>
        <StatusBar style="light" />
        <SafeAreaView style={styles.endedSafe} edges={['top', 'bottom']}>
          <View style={styles.endedCenter}>
            <View style={styles.endedIcon}>
              <Ionicons name="videocam-off-outline" size={30} color={LIVE.text} />
            </View>
            <Text style={styles.endedTitle}>This live has ended</Text>
            <Text style={styles.endedBody}>
              The host stopped streaming, or the link is old. Follow them to catch the next one.
            </Text>
          </View>
          <View style={styles.endedActions}>
            <Pressable
              onPress={() => go('/live/archive')}
              style={styles.primaryButton}
              accessibilityRole="button"
              accessibilityLabel="Open live archive">
              <Text style={styles.primaryText}>Live archive</Text>
            </Pressable>
            <Pressable
              onPress={() => go('/live/go')}
              style={styles.secondaryButton}
              accessibilityRole="button"
              accessibilityLabel="Go live">
              <Text style={styles.secondaryText}>Go live</Text>
            </Pressable>
            <Pressable
              onPress={() => goBack('/home')}
              style={styles.ghostButton}
              accessibilityRole="button"
              accessibilityLabel="Close">
              <Text style={styles.ghostText}>Close</Text>
            </Pressable>
          </View>
        </SafeAreaView>
      </View>
    );
  }

  /* ------------------------------------------------------------------------ */
  /* Host: ended summary                                                      */
  /* ------------------------------------------------------------------------ */

  if (ended) {
    return (
      <View style={styles.screen}>
        <StatusBar style="light" />
        <SafeAreaView style={styles.endedSafe} edges={['top', 'bottom']}>
          <ScrollView contentContainerStyle={styles.endedScroll}>
            <Text style={styles.eyebrow}>LIVE ENDED</Text>
            <Text style={styles.endedTitle}>{ended.title}</Text>
            <Text style={styles.endedBody}>{formatLiveDuration(ended.durationSec)} · @{session.hostUsername}</Text>

            <View style={styles.statsGrid}>
              <Stat label="Views" value={formatViewers(ended.views)} />
              <Stat label="Peak" value={formatViewers(ended.peakViewers)} />
              <Stat label="Comments" value={`${ended.comments}`} />
              <Stat label="Gifts" value={`${ended.giftsEarned} coins`} />
            </View>

            <View style={styles.endedActions}>
              <Pressable
                onPress={() =>
                  ended.reelId ? go(`/reel/${ended.reelId}`) : go(`/live/${ended.id}`)
                }
                style={styles.primaryButton}
                accessibilityRole="button"
                accessibilityLabel="Watch replay">
                <Ionicons name="play" size={16} color={LIVE.text} />
                <Text style={styles.primaryText}>Watch Replay</Text>
              </Pressable>
              <Pressable
                onPress={shareAsReel}
                style={styles.secondaryButton}
                accessibilityRole="button"
                accessibilityLabel="Share as Reel">
                <Ionicons name="film-outline" size={16} color={LIVE.text} />
                <Text style={styles.secondaryText}>
                  {ended.reelId ? 'Open the reel' : 'Share as Reel'}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  toggleSaved(ended.id);
                  show(ended.saved ? 'Removed from the archive' : 'Saved to the archive');
                }}
                style={styles.secondaryButton}
                accessibilityRole="button"
                accessibilityLabel="Save to archive">
                <Ionicons name="archive-outline" size={16} color={LIVE.text} />
                <Text style={styles.secondaryText}>{ended.saved ? 'In the archive' : 'Save to Archive'}</Text>
              </Pressable>
              <Pressable
                onPress={deleteLive}
                style={styles.dangerButton}
                accessibilityRole="button"
                accessibilityLabel="Delete this live">
                <Ionicons name="trash-outline" size={16} color={LIVE.text} />
                <Text style={styles.secondaryText}>Delete</Text>
              </Pressable>
            </View>
          </ScrollView>
        </SafeAreaView>
        <Notice message={notice} />
      </View>
    );
  }

  /* ------------------------------------------------------------------------ */
  /* Live room                                                                */
  /* ------------------------------------------------------------------------ */

  return (
    <View style={styles.screen}>
      <StatusBar style="light" />

      <Pressable onPress={doubleTap} style={StyleSheet.absoluteFill} accessibilityLabel="Live video">
        {isHost ? (
          guest ? (
            /* Split screen: the host keeps the top half, the guest takes the
               bottom half. */
            <>
              <View style={styles.splitTop}>
                {cameraPermission?.granted ? (
                  <CameraView
                    style={StyleSheet.absoluteFill}
                    facing={facing}
                    mode="video"
                    mirror={facing === 'front'}
                    mute={muted}
                  />
                ) : (
                  <Image source={{ uri: session.poster }} style={StyleSheet.absoluteFill} />
                )}
              </View>
              <View style={styles.splitBottom}>
                <Image source={{ uri: guest.avatar }} style={StyleSheet.absoluteFill} blurRadius={6} />
                <View style={styles.guestLabel}>
                  <Text style={styles.guestName}>@{guest.username}</Text>
                  <Text style={styles.guestTag}>Guest</Text>
                </View>
              </View>
            </>
          ) : cameraPermission?.granted ? (
            <CameraView
              style={StyleSheet.absoluteFill}
              facing={facing}
              mode="video"
              mirror={facing === 'front'}
              mute={muted}
            />
          ) : (
            <Image source={{ uri: session.poster }} style={StyleSheet.absoluteFill} />
          )
        ) : session.streamUrl ? (
          <>
            {/* Poster under the player: a slow stream shows the host's picture,
                never a black rectangle. */}
            <Image
              source={{ uri: session.poster || session.hostAvatar }}
              style={StyleSheet.absoluteFill}
              resizeMode="cover"
            />
            <VideoView
              player={player}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              nativeControls={false}
              allowsFullscreen={false}
            />
          </>
        ) : (
          <Image source={{ uri: session.poster || session.hostAvatar }} style={StyleSheet.absoluteFill} />
        )}
      </Pressable>

      <View pointerEvents="none" style={styles.topScrim} />
      <View pointerEvents="none" style={styles.bottomScrim} />
      <FloatingHearts hearts={hearts} onDone={remove} />

      {/* GIF picker for the chat: one tap sends it as a comment. */}
      <GiphyPickerSheet
        visible={gifOpen}
        mode="live"
        onClose={() => setGifOpen(false)}
        onPick={(gif) => {
          setGifOpen(false);
          addComment(gifPreview(gif));
        }}
      />

      {/* Gift animation: full-screen, above the video, below the controls. */}
      {giftBurst ? (
        <View pointerEvents="none" style={styles.giftBurst}>
          <Text style={styles.giftBurstEmoji}>{giftBurst.emoji}</Text>
          <Text style={styles.giftBurstText}>
            {(users[me]?.displayName ?? me)} sent {giftBurst.name}
          </Text>
        </View>
      ) : null}

      <SafeAreaView style={styles.safe} edges={['top', 'bottom']} pointerEvents="box-none">
        {/* Top bar */}
        <View style={styles.topBar}>
          <View style={styles.liveBadge}>
            <View style={styles.liveDot} />
            <Text style={styles.liveBadgeText}>LIVE</Text>
          </View>
          <Pressable
            onPress={() => setViewersOpen(true)}
            style={styles.viewerChip}
            accessibilityRole="button"
            accessibilityLabel={`${viewers} viewers`}>
            <Ionicons name="eye-outline" size={14} color={LIVE.text} />
            <Text style={styles.viewerText}>{formatViewers(viewers)}</Text>
          </Pressable>

          {isHost ? (
            <View style={styles.hostTopRow}>
              <Text style={styles.hostTimer}>{formatLiveDuration(seconds)}</Text>
              <Pressable
                onPress={finish}
                style={styles.endButton}
                accessibilityRole="button"
                accessibilityLabel="End live">
                <Text style={styles.endText}>End Live</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.hostTopRow}>
              <Image source={{ uri: host?.avatar ?? session.hostAvatar }} style={styles.hostAvatar} />
              <Text style={styles.hostName} numberOfLines={1}>
                @{session.hostUsername}
              </Text>
              <Pressable
                onPress={() => toggleFollow(session.hostUsername)}
                style={[styles.followButton, hostFollowed ? styles.followingButton : null]}
                accessibilityRole="button"
                accessibilityLabel={hostFollowed ? 'Following' : `Follow ${session.hostUsername}`}>
                <Text style={[styles.followText, hostFollowed ? styles.followingText : null]}>
                  {hostFollowed ? 'Following' : 'Follow'}
                </Text>
              </Pressable>
            </View>
          )}

          <Pressable
            onPress={() => {
              useLiveStore.getState().leaveLive();
              goBack('/home');
            }}
            style={styles.roundButton}
            accessibilityRole="button"
            accessibilityLabel="Close live">
            <Ionicons name="close" size={20} color={LIVE.text} />
          </Pressable>
        </View>

        {/* Right rail: the gold gift at the very top, then heart, comment and
            share, as the reference shows. */}
        {!isHost ? (
          <View style={styles.rail}>
            <Pressable
              onPress={() => setLiveGiftOpen(true)}
              style={styles.railItem}
              accessibilityRole="button"
              accessibilityLabel="Gifts">
              <Ionicons name="gift" size={30} color={theme.giftAccent} />
              <Text style={styles.railGoldLabel}>Gifts</Text>
            </Pressable>
            <Pressable
              onPress={sendHeart}
              style={styles.railItem}
              accessibilityRole="button"
              accessibilityLabel="Send a heart">
              <Ionicons name="heart" size={28} color={LIVE.text} />
              <Text style={styles.railCount}>{formatViewers((session.hearts ?? 0) + heartsSent)}</Text>
            </Pressable>
            <Pressable
              onPress={() => go(`/live/${session.id}/comments`)}
              style={styles.railItem}
              accessibilityRole="button"
              accessibilityLabel="Open the comments">
              <Ionicons name="chatbubble-outline" size={27} color={LIVE.text} />
              <Text style={styles.railCount}>{comments.length}</Text>
            </Pressable>
            <Pressable
              onPress={() => void share()}
              style={styles.railItem}
              accessibilityRole="button"
              accessibilityLabel="Share this live">
              <Ionicons name="paper-plane-outline" size={26} color={LIVE.text} />
              <Text style={styles.railCount}>Share</Text>
            </Pressable>
          </View>
        ) : null}

        <View style={styles.spacer} />

        {/* Host tools */}
        {isHost ? (
          <View style={styles.hostTools}>
            <Pressable
              onPress={() => {
                if (cameraPermission?.granted) setFacing((value) => (value === 'back' ? 'front' : 'back'));
                else void requestCamera();
              }}
              style={styles.roundButton}
              accessibilityRole="button"
              accessibilityLabel="Flip camera">
              <Ionicons name="camera-reverse-outline" size={20} color={LIVE.text} />
            </Pressable>
            <Pressable
              onPress={() => setMuted((value) => !value)}
              style={styles.roundButton}
              accessibilityRole="button"
              accessibilityLabel={muted ? 'Unmute microphone' : 'Mute microphone'}>
              <Ionicons name={muted ? 'mic-off-outline' : 'mic-outline'} size={20} color={LIVE.text} />
            </Pressable>
            <Pressable
              onPress={() => setGuestOpen(true)}
              style={styles.roundButton}
              accessibilityRole="button"
              accessibilityLabel={guest ? 'Change guest' : 'Add a guest'}>
              <Ionicons name="person-add-outline" size={20} color={LIVE.text} />
            </Pressable>
            {guest ? (
              <Pressable
                onPress={() => {
                  setGuest(null);
                  show('Guest removed');
                }}
                style={styles.roundButton}
                accessibilityRole="button"
                accessibilityLabel="Remove guest">
                <Ionicons name="person-remove-outline" size={20} color={LIVE.red} />
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {/* Comments, bottom-left */}
        <View style={styles.commentOverlay} pointerEvents="box-none">
          {recentComments.map((comment, index) => (
            <Pressable
              key={comment.id}
              onPress={() => go(`/profile/${comment.username}`)}
              style={styles.commentRow}
              accessibilityRole="button"
              accessibilityLabel={`Open ${comment.username}`}>
              {comment.kind === 'gift' ? (
                <View style={[styles.giftCommentIcon, { backgroundColor: theme.giftAccent }]}>
                  <Ionicons name="gift" size={11} color={LIVE.text} />
                </View>
              ) : (
                <Image source={{ uri: comment.avatar }} style={styles.commentAvatar} />
              )}
              <View style={styles.commentBody}>
                {comment.kind === 'gift' ? (
                  <View style={styles.userRow}>
                    {rankColor(comment.username) ? (
                      <View
                        style={[
                          styles.rankBadge,
                          { backgroundColor: rankColor(comment.username) ?? theme.rankGold },
                        ]}>
                        <Text style={styles.rankBadgeText}>
                          {topGifters.indexOf(comment.username) + 1}
                        </Text>
                      </View>
                    ) : null}
                    <Text
                      style={[styles.giftCommentText, { color: theme.giftAccent }]}
                      numberOfLines={2}>
                      {comment.text}
                    </Text>
                  </View>
                ) : (
                  <>
                    <View style={styles.userRow}>
                      <Text style={styles.commentUser}>
                        {comment.username}
                        {comment.fromHost ? <Text style={styles.hostTag}> HOST</Text> : null}
                      </Text>
                      {rankColor(comment.username) ? (
                        <View
                          style={[
                            styles.rankBadge,
                            { backgroundColor: rankColor(comment.username) ?? theme.rankGold },
                          ]}>
                          <Text style={styles.rankBadgeText}>
                            {topGifters.indexOf(comment.username) + 1}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    {isGifUrl(comment.text) ? (
                      <LiveCommentGif url={comment.text} />
                    ) : (
                      <TranslatedText
                        liveId={session.id}
                        commentId={comment.id}
                        text={comment.text}
                        style={styles.commentText}
                        numberOfLines={2}
                        translate={index >= recentComments.length - 3}
                      />
                    )}
                  </>
                )}
              </View>
            </Pressable>
          ))}
          <Pressable
            onPress={() => go(`/live/${session.id}/comments`)}
            accessibilityRole="button"
            accessibilityLabel="See all comments"
            style={styles.allComments}>
            <Text style={styles.allCommentsText}>
              {comments.length > 0 ? `View all ${comments.length} comments` : 'No comments yet'}
            </Text>
          </Pressable>
        </View>

        {/* Bottom bar */}
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.bottomBar}>
            <View style={styles.inputWrap}>
              <TextInput
                value={draft}
                onChangeText={setDraft}
                placeholder="Add a comment…"
                placeholderTextColor="rgba(255,255,255,0.6)"
                maxLength={200}
                onSubmitEditing={send}
                returnKeyType="send"
                accessibilityLabel="Comment"
                style={styles.input}
              />
            </View>
            <Pressable
              onPress={() => setGifOpen(true)}
              style={styles.roundButton}
              accessibilityRole="button"
              accessibilityLabel="Send a GIF">
              <Ionicons name="happy-outline" size={24} color={LIVE.text} />
            </Pressable>
            {/* The second way to send a gift: the gold gift in the bar. */}
            {isHost ? (
              <Pressable
                onPress={() => setGiftsOpen(true)}
                style={styles.roundButton}
                accessibilityRole="button"
                accessibilityLabel="Gifts received">
                <Ionicons name="gift" size={22} color={theme.giftAccent} />
              </Pressable>
            ) : (
              <Pressable
                onPress={() => setLiveGiftOpen(true)}
                style={styles.roundButton}
                accessibilityRole="button"
                accessibilityLabel="Send a gift">
                <Ionicons name="gift" size={22} color={theme.giftAccent} />
              </Pressable>
            )}
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>

      {/* The gold Gifts: one sheet, reached from the rail and from the bar. */}
      <LiveGiftSheet
        visible={liveGiftOpen}
        onClose={() => setLiveGiftOpen(false)}
        onSend={sendLiveGift}
        disabled={isHost}
      />

      {/* Gifts received by the host */}
      <Sheet visible={giftsOpen} onClose={() => setGiftsOpen(false)} title="Gifts received">
        <GiftPicker
          balance={liveGifts
            .filter((gift) => gift.liveId === session.id)
            .reduce((sum, gift) => sum + gift.priceCoins, 0)}
          onSelect={() => setGiftsOpen(false)}
          disabled
        />
        {isHost ? (
          <Text style={styles.sheetNote}>You are the host. Gifts from viewers arrive here.</Text>
        ) : (
          <Text style={styles.sheetNote}>The gift animation plays for everyone in the live.</Text>
        )}
      </Sheet>

      {/* Viewers */}
      <Sheet visible={viewersOpen} onClose={() => setViewersOpen(false)} title={`${formatViewers(viewers)} viewers`}>
        <ScrollView style={{ maxHeight: 320 }}>
          {Array.from(new Set(comments.map((comment) => comment.username)))
            .slice(-20)
            .reverse()
            .map((username) => (
              <Pressable
                key={username}
                onPress={() => {
                  setViewersOpen(false);
                  go(`/profile/${username}`);
                }}
                style={styles.viewerRow}
                accessibilityRole="button"
                accessibilityLabel={`Open ${username}`}>
                <Image
                  source={{ uri: users[username]?.avatar ?? `https://picsum.photos/seed/${username}/80/80` }}
                  style={styles.viewerAvatar}
                />
                <Text style={styles.viewerName}>@{username}</Text>
                {username === session.hostUsername ? <Text style={styles.hostTag}>HOST</Text> : null}
              </Pressable>
            ))}
          {comments.length === 0 ? (
            <Text style={styles.sheetNote}>No one has commented yet. The viewer list fills when the chat starts.</Text>
          ) : null}
        </ScrollView>
      </Sheet>

      {/* Guest invite */}
      <Sheet visible={guestOpen} onClose={() => setGuestOpen(false)} title="Add a guest">
        <Text style={styles.sheetNote}>
          A guest joins the stream in split-screen. Only people who are watching can be invited.
        </Text>
        {Array.from(new Set(comments.map((comment) => comment.username)))
          .filter((username) => username !== session.hostUsername)
          .slice(-8)
          .map((username) => (
            <Pressable
              key={username}
              onPress={() => {
                const last = comments.filter((comment) => comment.username === username).pop() ?? null;
                setGuest(
                  last ?? {
                    id: username,
                    username,
                    avatar: users[username]?.avatar ?? `https://picsum.photos/seed/${username}/100/100`,
                    text: '',
                    createdAt: new Date().toISOString(),
                  }
                );
                setGuestOpen(false);
                show(`@${username} joined as a guest`);
              }}
              style={styles.viewerRow}
              accessibilityRole="button"
              accessibilityLabel={`Invite ${username}`}>
              <Image
                source={{ uri: users[username]?.avatar ?? `https://picsum.photos/seed/${username}/80/80` }}
                style={styles.viewerAvatar}
              />
              <Text style={styles.viewerName}>@{username}</Text>
              <Text style={styles.inviteText}>Invite</Text>
            </Pressable>
          ))}
        {comments.length === 0 ? (
          <Text style={styles.sheetNote}>Wait for a viewer to comment, then invite them.</Text>
        ) : null}
      </Sheet>

      <Notice message={notice} />
    </View>
  );
}

/** A GIF comment: 80×80, floats up for one second, then sits with the chat. */
function LiveCommentGif({ url }: { url: string }) {
  const rise = useRef(new Animated.Value(16)).current;
  useEffect(() => {
    Animated.timing(rise, { toValue: 0, duration: 1000, useNativeDriver: true }).start();
  }, [rise]);
  return (
    <Animated.View style={[styles.commentGif, { transform: [{ translateY: rise }] }]}>
      <Image source={{ uri: url }} style={styles.commentGifImage} />
      <Text style={styles.commentGifBadge}>GIPHY</Text>
    </Animated.View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

/** A handle for the demo chat: never the signed-in account. */
function sampleViewer(): string {
  const pool = ['lina_bakes', 'jordan_hikes', 'theo_wanders', 'sam_surfs', 'maya.films'];
  return pool[Math.floor(Math.random() * pool.length)];
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: LIVE.background },
  safe: { flex: 1 },
  spacer: { flex: 1 },
  topScrim: { position: 'absolute', top: 0, left: 0, right: 0, height: 170, backgroundColor: 'rgba(0,0,0,0.5)' },
  bottomScrim: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 340, backgroundColor: 'rgba(0,0,0,0.6)' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingTop: 6,
  },
  liveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: LIVE.red,
    borderRadius: 4,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: LIVE.text },
  liveBadgeText: { color: LIVE.text, fontSize: 10, fontWeight: '800', letterSpacing: 0.7 },
  viewerChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 30,
    paddingHorizontal: 9,
    borderRadius: 15,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  viewerText: { color: LIVE.text, fontSize: 12, fontWeight: '700' },
  hostTopRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, minWidth: 0 },
  hostAvatar: { width: 28, height: 28, borderRadius: 14, borderWidth: 1, borderColor: LIVE.text },
  hostName: { color: LIVE.text, fontSize: 13, fontWeight: '700', maxWidth: 120 },
  hostTimer: { color: LIVE.text, fontSize: 12, fontWeight: '700', marginLeft: 'auto' },
  followButton: {
    minHeight: 28,
    paddingHorizontal: 10,
    borderRadius: 6,
    backgroundColor: LIVE.blue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  followingButton: { backgroundColor: 'rgba(0,0,0,0.45)', borderWidth: StyleSheet.hairlineWidth, borderColor: LIVE.border },
  followText: { color: LIVE.text, fontSize: 12, fontWeight: '700' },
  followingText: { color: LIVE.text },
  roundButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rail: {
    position: 'absolute',
    right: 8,
    top: 104,
    alignItems: 'center',
    gap: 20,
    zIndex: 3,
  },
  railItem: { alignItems: 'center', gap: 3, minWidth: 48, minHeight: 44, justifyContent: 'center' },
  railGoldLabel: { color: LIVE.text, fontSize: 17, fontWeight: '700' },
  railCount: { color: LIVE.text, fontSize: 14, fontWeight: '700' },
  userRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  rankBadge: {
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankBadgeText: { color: '#000000', fontSize: 10, fontWeight: '800' },
  giftCommentIcon: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  giftCommentText: { fontSize: 14, fontWeight: '700', lineHeight: 19 },
  endButton: {
    minHeight: 34,
    paddingHorizontal: 14,
    borderRadius: 6,
    backgroundColor: LIVE.red,
    alignItems: 'center',
    justifyContent: 'center',
  },
  endText: { color: LIVE.text, fontSize: 13, fontWeight: '800' },
  hostTools: { position: 'absolute', right: 12, bottom: 150, gap: 8 },
  commentGif: { width: 80, height: 80, borderRadius: 10, overflow: 'hidden', marginTop: 3, backgroundColor: '#111111' },
  commentGifImage: { width: '100%', height: '100%' },
  commentGifBadge: {
    position: 'absolute',
    left: 4,
    bottom: 4,
    color: '#FFFFFF',
    fontSize: 7,
    fontWeight: '800',
    backgroundColor: 'rgba(0,0,0,0.65)',
    paddingHorizontal: 3,
    paddingVertical: 1,
    borderRadius: 2,
  },
  commentOverlay: { paddingHorizontal: 12, paddingBottom: 8, gap: 8, maxWidth: '82%' },
  commentBody: { flex: 1, minWidth: 0 },
  commentRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  commentAvatar: { width: 24, height: 24, borderRadius: 12 },
  commentText: { color: LIVE.text, fontSize: 13, lineHeight: 18, flex: 1 },
  commentUser: { fontWeight: '700' },
  hostTag: { color: LIVE.blue, fontSize: 10, fontWeight: '800' },
  allComments: { paddingVertical: 2 },
  allCommentsText: { color: 'rgba(255,255,255,0.65)', fontSize: 12 },
  bottomBar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingTop: 6 },
  inputWrap: {
    flex: 1,
    minHeight: 40,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: LIVE.border,
    backgroundColor: 'rgba(0,0,0,0.45)',
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  input: { color: LIVE.text, fontSize: 14, paddingVertical: 8 },
  giftBurst: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  giftBurstEmoji: { fontSize: 120 },
  giftBurstText: { color: LIVE.text, fontSize: 15, fontWeight: '700' },
  splitTop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: '50%' },
  splitBottom: { position: 'absolute', top: '50%', left: 0, right: 0, bottom: 0 },
  guestLabel: {
    position: 'absolute',
    left: 12,
    bottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(0,0,0,0.5)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  guestName: { color: LIVE.text, fontSize: 13, fontWeight: '700' },
  guestTag: { color: LIVE.blue, fontSize: 10, fontWeight: '800' },
  viewerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, minHeight: 48 },
  viewerAvatar: { width: 34, height: 34, borderRadius: 17 },
  viewerName: { color: LIVE.text, fontSize: 14, flex: 1 },
  inviteText: { color: LIVE.blue, fontSize: 13, fontWeight: '700' },
  sheetNote: { color: LIVE.muted, fontSize: 12, lineHeight: 18, paddingVertical: 8 },
  endedSafe: { flex: 1, justifyContent: 'space-between' },
  endedScroll: { paddingHorizontal: 20, paddingTop: 28, gap: 8 },
  endedCenter: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, gap: 10 },
  endedIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  eyebrow: { color: LIVE.red, fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  endedTitle: { color: LIVE.text, fontSize: 24, fontWeight: '800', textAlign: 'center' },
  endedBody: { color: LIVE.muted, fontSize: 14, lineHeight: 20, textAlign: 'center' },
  endedActions: { gap: 10, paddingHorizontal: 0, paddingBottom: 12 },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingVertical: 16 },
  stat: {
    width: '47%',
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: LIVE.border,
    padding: 14,
    gap: 4,
  },
  statValue: { color: LIVE.text, fontSize: 20, fontWeight: '800' },
  statLabel: { color: LIVE.muted, fontSize: 12 },
  primaryButton: {
    flexDirection: 'row',
    gap: 8,
    minHeight: 48,
    borderRadius: 8,
    backgroundColor: LIVE.blue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: { color: LIVE.text, fontSize: 15, fontWeight: '700' },
  secondaryButton: {
    flexDirection: 'row',
    gap: 8,
    minHeight: 48,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: LIVE.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: { color: LIVE.text, fontSize: 15, fontWeight: '600' },
  dangerButton: {
    flexDirection: 'row',
    gap: 8,
    minHeight: 48,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: LIVE.red,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ghostButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  ghostText: { color: LIVE.muted, fontSize: 14 },
});
