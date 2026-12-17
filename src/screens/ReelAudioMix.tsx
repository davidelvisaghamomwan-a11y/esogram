/**
 * Esogram REEL — AUDIO MIX Page.
 *
 * Flow: Camera > Editor > Audio icon > Audio page > Audio Mix > HERE.
 * Original Video Audio starts at 20% (left), Music Audio starts at 90% (right).
 * Both sliders are draggable. Done saves the mix in the reel draft and returns
 * to the Editor, so the volumes export with the video.
 */
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { ResizeMode, Video } from 'expo-av';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import {
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLayout } from '@/lib/layout';
import { peekReelDraft, setReelMix } from '../navigation/reelDraft';
import { fonts2026 } from '../theme/fonts2026';

const WHITE = '#FFFFFF';
const BLACK = '#111111';
const MUTED = '#8E8E8E';
const LINE = '#E5E5E5';
const BLUE = '#0095F6';
const BOX_BG = '#F3F4F6';
const BOX_BORDER = '#D1D5DB';
const TRACK = '#E5E5E5';
const PINK = '#EC4899';
const PINK_BG = '#FCE7F3';
const ICON_BG = '#F3F4F6';

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** White-page slider: gray track, colored fill, white thumb with shadow. */
function MixSlider({
  value,
  accent,
  onChange,
  label,
}: {
  value: number;
  accent: string;
  onChange: (value: number) => void;
  label: string;
}) {
  const [width, setWidth] = useState(0);
  const startValue = useRef(value);
  const latest = useRef({ width, onChange });
  latest.current = { width, onChange };

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (event) => {
          const current = latest.current;
          if (current.width <= 0) return;
          const next = clamp((event.nativeEvent.locationX / current.width) * 100, 0, 100);
          startValue.current = next;
          current.onChange(next);
        },
        onPanResponderMove: (_event, gesture) => {
          const current = latest.current;
          if (current.width <= 0) return;
          const next = clamp(startValue.current + (gesture.dx / current.width) * 100, 0, 100);
          current.onChange(next);
        },
      }),
    [],
  );

  const pct = clamp(value, 0, 100);

  return (
    <View
      style={styles.sliderHit}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      {...pan.panHandlers}
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(pct) }}>
      <View style={styles.sliderTrack}>
        <View style={[styles.sliderFill, { width: `${pct}%`, backgroundColor: accent }]} />
      </View>
      <View pointerEvents="none" style={[styles.sliderThumb, { left: `${pct}%` }]} />
    </View>
  );
}

export default function ReelAudioMix() {
  const insets = useSafeAreaInsets();
  const { height: winH, gutter, contentMax, tablet, touchTarget, landscape } = useLayout();
  const videoHeight = tablet
    ? Math.min(460, Math.max(260, winH * 0.48))
    : Math.min(260, Math.max(170, winH * 0.28));
  const { from } = useLocalSearchParams<{ from?: string }>();
  const draft = peekReelDraft();
  const video = draft.video;
  const [originalVolume, setOriginalVolume] = useState(draft.mix.originalVolume);
  const [musicVolume, setMusicVolume] = useState(draft.mix.musicVolume);
  const pageMax = tablet ? Math.min(contentMax, landscape ? 760 : 680) : contentMax;

  const changeOriginal = (value: number) => {
    const next = Math.round(clamp(value, 0, 100));
    setOriginalVolume(next);
    setReelMix({ originalVolume: next });
  };

  const changeMusic = (value: number) => {
    const next = Math.round(clamp(value, 0, 100));
    setMusicVolume(next);
    setReelMix({ musicVolume: next });
  };

  const onDone = () => {
    setReelMix({ originalVolume, musicVolume });
    // Done returns to the Share Reel page when opened from there, else the Editor.
    const target = from === 'share' ? '/reel/share' : '/create/reel/edit';
    if (router.canDismiss()) router.dismissTo(target as never);
    else router.replace(target as never);
  };

  const onBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/create/reel/edit' as never);
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={[styles.topBar, { paddingHorizontal: gutter }]}>
        <Pressable
          style={[styles.topIcon, { minHeight: touchTarget }]}
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={30} color={BLACK} />
        </Pressable>
        <Text style={[styles.topTitle, { fontSize: tablet ? 24 : 22 }]}>Audio Mix</Text>
        <Pressable
          style={[styles.topDone, { minHeight: touchTarget }]}
          onPress={onDone}
          accessibilityRole="button"
          accessibilityLabel="Done, save audio mix">
          <Text style={styles.topDoneText}>Done</Text>
        </Pressable>
      </View>

      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.content,
          {
            paddingHorizontal: gutter,
            paddingBottom: insets.bottom + 24,
            maxWidth: pageMax,
            width: '100%',
            alignSelf: 'center',
          },
        ]}
        showsVerticalScrollIndicator={false}>
        {/* User video box: empty dashed placeholder, or the user's own video */}
        <View style={[styles.videoBox, { height: videoHeight }]}>
          {video ? (
            <Video
              key={video}
              source={{ uri: video }}
              style={styles.userVideo}
              resizeMode={ResizeMode.CONTAIN}
              isMuted
              isLooping
              shouldPlay
              useNativeControls={false}
            />
          ) : (
            <View style={styles.emptyVideo} pointerEvents="none">
              <Ionicons name="camera-outline" size={tablet ? 68 : 56} color={BOX_BORDER} />
              <Text style={styles.emptyText}>{'USER VIDEO HERE\nEMPTY'}</Text>
            </View>
          )}
        </View>

        {/* Original Video Audio: default 20%, low, slider left */}
        <View style={styles.mixBlock}>
          <View style={styles.labelRow}>
            <View style={[styles.iconCircle, { backgroundColor: ICON_BG }]}>
              <Ionicons name="volume-high" size={26} color={BLACK} />
            </View>
            <View style={styles.labelText}>
              <Text style={styles.label}>Original Video Audio</Text>
              <Text style={styles.percent}>{Math.round(originalVolume)}%</Text>
            </View>
          </View>
          <MixSlider
            value={originalVolume}
            accent={BLACK}
            onChange={changeOriginal}
            label="Original Video Audio volume"
          />
        </View>

        {/* Music Audio: default 90%, high, slider right */}
        <View style={styles.mixBlock}>
          <View style={styles.labelRow}>
            <View style={[styles.iconCircle, { backgroundColor: PINK_BG }]}>
              <MaterialCommunityIcons name="music-note" size={26} color={PINK} />
            </View>
            <View style={styles.labelText}>
              <Text style={styles.label}>Music Audio</Text>
              <Text style={styles.percent}>{Math.round(musicVolume)}%</Text>
            </View>
          </View>
          <MixSlider
            value={musicVolume}
            accent={PINK}
            onChange={changeMusic}
            label="Music Audio volume"
          />
        </View>

        {/* Add music row */}
        <Pressable
          style={styles.addMusicRow}
          onPress={() => router.push('/reel/audio' as never)}
          accessibilityRole="button"
          accessibilityLabel="Add music">
          <View style={styles.addMusicIcon}>
            <MaterialCommunityIcons name="music-note" size={22} color={PINK} />
          </View>
          <Text style={styles.addMusicText}>Add music</Text>
          <Ionicons name="chevron-forward" size={22} color={MUTED} />
        </Pressable>

        <Pressable
          style={[styles.doneBtn, { minHeight: touchTarget === 48 ? 58 : 54 }]}
          onPress={onDone}
          accessibilityRole="button"
          accessibilityLabel="Done, save audio mix">
          <Text style={styles.doneText}>Done</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: WHITE },
  flex: { flex: 1 },
  topBar: {
    height: 58,
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: LINE,
  },
  topIcon: { width: 48, alignItems: 'center', justifyContent: 'center' },
  topTitle: {
    flex: 1,
    textAlign: 'center',
    color: BLACK,
    fontFamily: fonts2026.sansBold,
  },
  topDone: { minWidth: 64, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  topDoneText: { color: BLUE, fontSize: 19, fontFamily: fonts2026.sansSemiBold },
  content: { paddingTop: 14 },
  videoBox: {
    width: '100%',
    borderRadius: 18,
    backgroundColor: BOX_BG,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: BOX_BORDER,
    overflow: 'hidden',
  },
  userVideo: { width: '100%', height: '100%' },
  emptyVideo: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 16 },
  emptyText: {
    color: MUTED,
    fontSize: 16,
    lineHeight: 22,
    letterSpacing: 0.4,
    textAlign: 'center',
    fontFamily: fonts2026.sansMedium,
  },
  mixBlock: { marginTop: 24 },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  iconCircle: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  labelText: { flex: 1 },
  label: { color: BLACK, fontSize: 19, fontFamily: fonts2026.sansMedium },
  percent: { color: MUTED, fontSize: 16, marginTop: 2, fontFamily: fonts2026.sans },
  sliderHit: { height: 44, justifyContent: 'center', marginTop: 6 },
  sliderTrack: { height: 5, borderRadius: 3, backgroundColor: TRACK, overflow: 'hidden' },
  sliderFill: { height: 5, borderRadius: 3 },
  sliderThumb: {
    position: 'absolute',
    width: 28,
    height: 28,
    borderRadius: 14,
    marginLeft: -14,
    backgroundColor: WHITE,
    shadowColor: '#000',
    shadowOpacity: 0.22,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  addMusicRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 64,
    marginTop: 18,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: LINE,
  },
  addMusicIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 2,
    borderColor: PINK,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: WHITE,
  },
  addMusicText: { flex: 1, color: BLACK, fontSize: 19, fontFamily: fonts2026.sans },
  doneBtn: {
    marginTop: 22,
    borderRadius: 14,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneText: { color: WHITE, fontSize: 19, fontFamily: fonts2026.sansSemiBold },
});
