/**
 * Esogram STORY — YOUR STORY Page (new design, MAIN; replaces the old inline
 * Your Story publish in the Story Editor).
 *
 *   ┌──────────────────────────────────┐
 *   │ X           Your Story           │  black #000000, X and title white
 *   ├──────────────────────────────────┤
 *   │   ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐   │
 *   │   │        (camera)          │   │  EMPTY user photo placeholder:
 *   │   │ USER PHOTO WILL GO HERE  │   │  dark gray #2A2A2A, dashed #6B7280,
 *   │   │          - EMPTY         │   │  gray #9CA3AF icon + text
 *   │   └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘   │
 *   │ Your Story                       │  white #FFFFFF
 *   │ 🌐 Shared with everyone for      │  blue #2196F3 globe, gray #9CA3AF
 *   │    24 hours                      │
 *   │ [       Share to Your Story     ]│  BLUE #2196F3, white text
 *   │      Everyone can view and reply │  gray #9CA3AF
 *   └──────────────────────────────────┘
 *
 * No photo is hardcoded. The box is empty unless the user's own chosen media
 * URI is passed from the Editor; then that photo or video shows in the box.
 * Share publishes story = { audience: 'everyone', expiresIn: '24h',
 * viewers: [], photo: userSelectedPhoto } through the story store.
 * With no photo picked the Share button is disabled and shows
 * "Pick a photo first." X cancels back to the Editor and keeps the draft.
 */
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useCallback, useState } from 'react';
import { Image, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { STORY_DURATION } from '@/lib/storyTheme';
import { useNotificationStore } from '@/store/notificationStore';
import { useStoryStore, type NewStoryInput } from '@/store/storyStore';
import {
  clearStoryYourStoryDraft,
  peekStoryYourStoryDraft,
} from '../navigation/storyYourStoryDraft';
import { peekStoryAudienceDraft } from '../navigation/storyAudienceDraft';
import { fonts2026 } from '../theme/fonts2026';

const BLACK = '#000000';
const WHITE = '#FFFFFF';
const BOX_BG = '#2A2A2A';
const BOX_BORDER = '#6B7280';
const GRAY = '#9CA3AF';
const BLUE = '#2196F3';
const ERROR = '#F87171';

function flash(message: string) {
  useNotificationStore.getState().flash(message);
}

export default function StoryYourStory() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ photoUri?: string }>();
  const userSelectedPhoto =
    typeof params.photoUri === 'string' && params.photoUri ? params.photoUri : null;
  const draft = peekStoryYourStoryDraft();
  const draftVideo = typeof draft?.video === 'string' && draft.video ? draft.video : null;
  const draftPhoto =
    draft?.kind === 'photo'
      ? draft.photo ?? (typeof draft.image === 'string' ? draft.image : undefined)
      : draft?.kind === 'text'
        ? draft.image
        : undefined;
  const previewPhoto = userSelectedPhoto ?? draftPhoto;

  const [busy, setBusy] = useState(false);
  const videoPlayer = useVideoPlayer(draftVideo ? { uri: draftVideo } : null, (instance) => {
    instance.loop = true;
    instance.muted = Platform.OS === 'web';
  });
  useFocusEffect(useCallback(() => {
    if (!draftVideo) return;
    try { videoPlayer.play(); } catch { /* Player may still be loading. */ }
    return () => { try { videoPlayer.pause(); } catch { /* Player was released. */ } };
  }, [draftVideo, videoPlayer]));

  // The user's own photo or video is the only media shown here.
  const hasPhoto = Boolean(
    previewPhoto || draftVideo || draft?.kind === 'text',
  );

  const onCancel = () => {
    // Draft stays in the shared module: the Editor still has the work in progress.
    if (router.canGoBack()) router.back();
    else router.replace('/story/editor' as never);
  };

  const onShare = async () => {
    if (busy) return;
    if (!hasPhoto) return;
    setBusy(true);
    const photo = userSelectedPhoto ?? draft?.photo ?? (typeof draft?.image === 'string' ? draft.image : undefined);
    // Audience picked on the Who Can See Your Story page; everyone by default.
    const audience: 'everyone' | 'close_friends' =
      peekStoryAudienceDraft()?.type === 'close_friends' ? 'close_friends' : 'everyone';
    const input: NewStoryInput = draft
      ? {
          ...draft,
          audience,
          expiresIn: '24h',
          viewers: [],
          photo: photo ?? draft.photo,
          image: draft.image ?? photo,
        }
      : {
          kind: 'photo',
          image: photo,
          photo,
          durationMs: STORY_DURATION.photo,
          audience,
          expiresIn: '24h',
          viewers: [],
          stickers: [],
          texts: [],
          drawings: [],
          filter: 'original',
          filterIntensity: 0,
        };
    try {
      const result = await useStoryStore.getState().addStory(input);
      if (result.status === 'failed') {
        setBusy(false);
        flash(result.message);
        return;
      }
      clearStoryYourStoryDraft();
      setBusy(false);
      // The audience page opens after Share, so the poster can edit it anytime.
      router.replace({
        pathname: '/story/audience',
        params: { from: 'share', ...(photo ? { photoUri: photo } : {}) },
      } as never);
      setTimeout(
        () =>
          flash(
            result.status === 'review'
              ? 'Your story is under review'
              : 'Your story was shared',
          ),
        300,
      );
    } catch (problem) {
      setBusy(false);
      flash(problem instanceof Error ? problem.message : 'Could not share your story. Try again.');
    }
  };

  return (
    <View
      style={[
        styles.root,
        { paddingTop: insets.top, paddingBottom: insets.bottom + 16 },
      ]}>
      {/* Top bar: X left, Your Story center */}
      <View style={styles.topBar}>
        <Pressable
          style={styles.closeBtn}
          onPress={onCancel}
          accessibilityRole="button"
          accessibilityLabel="Cancel and go back to the editor">
          <Ionicons name="close" size={32} color={WHITE} />
        </Pressable>
        <Text style={styles.topTitle} pointerEvents="none">
          Your Story
        </Text>
      </View>

      {/* Middle: empty placeholder, or the user's own chosen photo / video */}
      <View style={styles.photoArea}>
        <View style={[styles.photoBox, previewPhoto || draftVideo ? styles.photoBoxFilled : null]}>
          {draftVideo ? (
            <VideoView
              player={videoPlayer}
              style={styles.userPhoto}
              nativeControls={false}
              surfaceType="textureView"
              contentFit="cover"
              pointerEvents="none"
            />
          ) : previewPhoto ? (
            <Image source={{ uri: previewPhoto }} style={styles.userPhoto} resizeMode="cover" />
          ) : (
            <View style={styles.emptyPhoto} pointerEvents="none">
              <Ionicons name="camera-outline" size={62} color={GRAY} />
              <Text
                style={styles.emptyPhotoText}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.7}>
                USER PHOTO WILL GO HERE - EMPTY
              </Text>
            </View>
          )}
        </View>
      </View>

      {/* Below: Your Story + globe + shared line */}
      <View style={styles.info}>
        <Text style={styles.label}>Your Story</Text>
        <View style={styles.sharedRow}>
          <Ionicons name="globe-outline" size={24} color={BLUE} />
          <Text style={styles.subtext}>Shared with everyone for 24 hours</Text>
        </View>
      </View>

      {/* Step 5: no photo picked = disabled button + error */}
      {!hasPhoto ? <Text style={styles.errorText}>Pick a photo first.</Text> : null}

      {/* Share button: exact BLUE #2196F3, white text */}
      <Pressable
        style={[styles.shareBtn, busy ? styles.busy : null]}
        onPress={() => void onShare()}
        disabled={!hasPhoto || busy}
        accessibilityRole="button"
        accessibilityLabel="Share to Your Story"
        accessibilityState={{ disabled: !hasPhoto || busy }}>
        <Text style={styles.shareText}>Share to Your Story</Text>
      </Pressable>

      {/* Bottom note */}
      <Text style={styles.note}>Everyone can view and reply</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: BLACK,
    paddingHorizontal: 20,
  },
  topBar: {
    height: 56,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtn: {
    position: 'absolute',
    left: -4,
    width: 44,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topTitle: {
    color: WHITE,
    fontSize: 22,
    fontFamily: fonts2026.sansBold,
  },
  photoArea: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
  },
  photoBox: {
    width: '70%',
    maxWidth: 340,
    aspectRatio: 0.82,
    borderRadius: 22,
    backgroundColor: BOX_BG,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: BOX_BORDER,
    overflow: 'hidden',
  },
  photoBoxFilled: {
    backgroundColor: BLACK,
    borderStyle: 'solid',
    borderColor: '#333333',
  },
  userPhoto: {
    width: '100%',
    height: '100%',
  },
  emptyPhoto: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    gap: 14,
  },
  emptyPhotoText: {
    color: GRAY,
    fontSize: 12,
    letterSpacing: 0.8,
    fontFamily: fonts2026.sansMedium,
    textAlign: 'center',
  },
  info: {
    marginTop: 8,
  },
  label: {
    color: WHITE,
    fontSize: 26,
    fontFamily: fonts2026.sansBold,
  },
  sharedRow: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  subtext: {
    color: GRAY,
    fontSize: 16,
    fontFamily: fonts2026.sans,
    flexShrink: 1,
  },
  errorText: {
    marginTop: 12,
    color: ERROR,
    fontSize: 14,
    fontFamily: fonts2026.sansMedium,
    textAlign: 'center',
  },
  shareBtn: {
    marginTop: 20,
    height: 58,
    borderRadius: 29,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shareText: {
    color: WHITE,
    fontSize: 19,
    fontFamily: fonts2026.sansBold,
  },
  busy: {
    opacity: 0.7,
  },
  note: {
    marginTop: 16,
    color: GRAY,
    fontSize: 15,
    fontFamily: fonts2026.sans,
    textAlign: 'center',
  },
});
