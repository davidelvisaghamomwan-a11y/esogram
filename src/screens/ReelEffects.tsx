/**
 * Esogram REEL — EFFECTS Page (new design, MAIN; overrides the old placeholder).
 *
 *   ┌──────────────────────────────────┐
 *   │ <            Effects          ✕  │  black #000000, white title/icons
 *   ├──────────────────────────────────┤
 *   │   ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐   │
 *   │   │      (camera) / video    │   │  EMPTY user video placeholder:
 *   │   │ USER VIDEO WILL GO HERE  │   │  #2A2A2A + dashed border + purple
 *   │   │        - EMPTY           │   │  sparkles preview overlay.
 *   │   └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘   │  <Video source={{ uri:
 *   │ [ 🔍 Search effects          ]   │  userSelectedVideo }} /> +
 *   │ (Normal)(Sparkle)(Glow)(Vintage) │  <EffectOverlay effect={selectedEffect}/>
 *   │          ( Blur )( Neon ) ...    │
 *   │ [        Use Effect          ]   │  BLUE #2196F3, white text
 *   └──────────────────────────────────┘
 *
 * Normal = gray circle #6B7280 + white no-effect icon.
 * Sparkle = #9333EA→#A855F7 + white stars; Glow = #EC4899→#F472B6 + white glow;
 * Vintage = #F97316→#FBBF24 + white camera; Blur = #2196F3→#60A5FA + white blur.
 * Selected circle gets the BLUE #2196F3 ring.
 *
 * Back keeps the attached effect. X cancels it (effect = null / Normal).
 * Tap effect = instant preview (no reload); a different effect replaces the
 * attached one after the "Replace effect?" confirm. Use Effect attaches
 * { id, name } to the reel draft and returns to ReelUpload.
 */
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import EffectOverlay from '../components/reel/EffectOverlay';
import {
  fetchReelEffects,
  findReelEffect,
  type ReelEffectItem,
  type ReelEffectKind,
} from '@/lib/reelEffects';
import { useNotificationStore } from '@/store/notificationStore';
import { editorEffectColors } from '@/lib/theme';
import {
  peekReelDraft,
  setReelEffect,
  updateReelDraft,
  type ReelEffect,
} from '../navigation/reelDraft';
import { fonts2026 } from '../theme/fonts2026';

const BLACK = '#000000';
const WHITE = '#FFFFFF';
const GRAY = '#9CA3AF';
const BOX_BG = '#2A2A2A';
const BOX_BORDER = '#6B7280';
const SEARCH_BG = '#3A3A3A';
const NORMAL_GRAY = '#6B7280';
const BLUE = '#2196F3';
const DISABLED = '#4B5563';

const GRADIENTS: Record<ReelEffectKind, [string, string]> = {
  normal: [NORMAL_GRAY, NORMAL_GRAY],
  sparkle: ['#9333EA', '#A855F7'],
  glow: ['#EC4899', '#F472B6'],
  vintage: ['#F97316', '#FBBF24'],
  blur: ['#2196F3', '#60A5FA'],
  neon: ['#7C3AED', '#22D3EE'],
  dreamy: ['#F472B6', '#C084FC'],
  film: ['#B45309', '#F59E0B'],
  sunset: [...editorEffectColors.sunsetPreviewGradient],
  confetti: [...editorEffectColors.confettiPreviewGradient],
  prism: [...editorEffectColors.prismPreviewGradient],
  aurora: [...editorEffectColors.auroraPreviewGradient],
};

const ICONS: Record<ReelEffectKind, keyof typeof MaterialCommunityIcons.glyphMap> = {
  normal: 'cancel',
  sparkle: 'star-four-points',
  glow: 'white-balance-sunny',
  vintage: 'camera',
  blur: 'blur',
  neon: 'lightning-bolt',
  dreamy: 'moon-waning-crescent',
  film: 'filmstrip',
  sunset: 'weather-sunset',
  confetti: 'party-popper',
  prism: 'diamond-stone',
  aurora: 'weather-night',
};

function flash(message: string) {
  useNotificationStore.getState().flash(message);
}

export default function ReelEffects() {
  const insets = useSafeAreaInsets();
  const draft = peekReelDraft();

  const [selectedVideo, setSelectedVideo] = useState<string | null>(draft.video);
  const [attached, setAttached] = useState<ReelEffect | null>(draft.effect);
  const [selectedEffect, setSelectedEffect] = useState<ReelEffectItem>(
    () => findReelEffect(draft.effect?.id) ?? { id: 'normal', name: 'Normal', kind: 'normal' },
  );

  const [catalog, setCatalog] = useState<ReelEffectItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [replaceOpen, setReplaceOpen] = useState(false);
  const [pendingEffect, setPendingEffect] = useState<ReelEffectItem | null>(null);

  const preview = useMemo<ReelEffect>(() => ({ id: selectedEffect.id, name: selectedEffect.name }), [selectedEffect]);

  // Refresh the draft when this page gains focus (video picked earlier).
  useFocusEffect(
    useCallback(() => {
      const next = peekReelDraft();
      setSelectedVideo(next.video);
      setAttached(next.effect);
    }, []),
  );

  /* ---------------- Effects list (trending) + live search ---------------- */
  useEffect(() => {
    let active = true;
    setLoading(true);
    void fetchReelEffects('')
      .then((items) => {
        if (active) setCatalog(items);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return catalog;
    return catalog.filter(
      (item) => item.id !== 'normal' && (item.name.toLowerCase().includes(needle) || item.kind.includes(needle)),
    );
  }, [catalog, query]);

  // Live filter with a tiny debounce mirrors the API search timing.
  const [debouncedQuery, setDebouncedQuery] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query), 180);
    return () => clearTimeout(timer);
  }, [query]);
  const looksSearching = query !== debouncedQuery;

  /* ---------------- User video preview (muted, looping) ---------------- */
  const player = useVideoPlayer(selectedVideo ? { uri: selectedVideo } : null, (instance) => {
    instance.loop = true;
    instance.muted = true;
  });

  useEffect(() => {
    if (selectedVideo) player.play();
    else player.pause();
  }, [selectedVideo, player]);

  const pickVideo = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        flash('Allow photo access to pick a video.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['videos'],
        quality: 1,
      });
      if (result.canceled || !result.assets[0]) return;
      const asset = result.assets[0];
      const duration = Math.max(1, Math.round((asset.duration ?? 15_000) / 1000));
      setSelectedVideo(asset.uri);
      updateReelDraft({ video: asset.uri, duration });
    } catch {
      flash('Could not open the gallery.');
    }
  };

  /* ---------------- Selection / replace / attach ---------------- */
  const backToUpload = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/reel/upload' as never);
  };

  const applyEffectToDraft = (item: ReelEffectItem): ReelEffect | null => {
    const next: ReelEffect | null = item.id === 'normal' ? null : { id: item.id, name: item.name };
    setReelEffect(next);
    setAttached(next);
    return next;
  };

  const onSelect = (item: ReelEffectItem) => {
    // Instant preview update: no reload.
    setSelectedEffect(item);
    // Replacing a different attached effect asks for confirmation first.
    if (attached && attached.id !== item.id && item.id !== 'normal') {
      setPendingEffect(item);
      setReplaceOpen(true);
    }
  };

  const confirmReplace = () => {
    if (!pendingEffect) return;
    applyEffectToDraft(pendingEffect);
    setSelectedEffect(pendingEffect);
    setPendingEffect(null);
    setReplaceOpen(false);
  };

  const cancelReplace = () => {
    // Restore preview of the attached effect.
    const current = findReelEffect(attached?.id);
    if (current) setSelectedEffect(current);
    setPendingEffect(null);
    setReplaceOpen(false);
  };

  const onUseEffect = () => {
    // Selecting a new effect while another is attached asks Replace effect?
    if (attached && selectedEffect.id !== 'normal' && attached.id !== selectedEffect.id) {
      setPendingEffect(selectedEffect);
      setReplaceOpen(true);
      return;
    }
    applyEffectToDraft(selectedEffect);
    if (selectedEffect.id === 'normal') flash('Effect removed (Normal)');
    else flash(`${selectedEffect.name} effect applied`);
    backToUpload();
  };

  const onBack = () => {
    // Back keeps the attached effect.
    backToUpload();
  };

  const onCancel = () => {
    // X cancels the effect selection (effect = null / Normal).
    setReelEffect(null);
    setAttached(null);
    setSelectedEffect({ id: 'normal', name: 'Normal', kind: 'normal' });
    backToUpload();
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {/* Top bar: back <, Effects, X */}
      <View style={styles.topBar}>
        <Pressable style={styles.topIcon} onPress={onBack} accessibilityRole="button" accessibilityLabel="Back, keep effect">
          <Ionicons name="chevron-back" size={30} color={WHITE} />
        </Pressable>
        <Text style={styles.topTitle}>Effects</Text>
        <Pressable style={styles.topIcon} onPress={onCancel} accessibilityRole="button" accessibilityLabel="Cancel effect selection">
          <Ionicons name="close" size={30} color={WHITE} />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        {/* Empty user video box + instant effect preview overlay */}
        <Pressable
          style={styles.videoBox}
          onPress={() => void pickVideo()}
          accessibilityRole="button"
          accessibilityLabel="Pick a video from your gallery">
          {selectedVideo ? (
            <VideoView
              player={player}
              style={styles.userVideo}
              nativeControls={false}
              contentFit="cover"
              pointerEvents="none"
            />
          ) : (
            <View style={styles.emptyVideo} pointerEvents="none">
              <Ionicons name="camera-outline" size={70} color={BOX_BORDER} />
              <Text style={styles.emptyText}>{'USER VIDEO WILL GO HERE -\nEMPTY'}</Text>
            </View>
          )}
          <EffectOverlay effect={preview} rounded={20} />
        </Pressable>

        {/* Search bar: live filter; X clears back to the full list */}
        <View style={styles.searchBar}>
          <Ionicons name="search" size={21} color={GRAY} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search effects"
            placeholderTextColor={GRAY}
            style={styles.searchInput}
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="Search effects"
          />
          {query.length > 0 ? (
            <Pressable
              onPress={() => setQuery('')}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Clear search">
              <Ionicons name="close-circle" size={21} color={GRAY} />
            </Pressable>
          ) : null}
        </View>

        {/* Effect circles: horizontal scroll with more rows */}
        {loading || looksSearching ? (
          <View style={styles.stateBox}>
            <ActivityIndicator color={BLUE} />
          </View>
        ) : visible.length === 0 ? (
          <Text style={styles.stateText}>No effects match that search.</Text>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.circleRow}
            keyboardShouldPersistTaps="handled">
            {visible.map((item) => {
              const active = selectedEffect.id === item.id;
              const [from, to] = GRADIENTS[item.kind];
              return (
                <Pressable
                  key={item.id}
                  style={styles.effectCell}
                  onPress={() => onSelect(item)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={`${item.name} effect`}>
                  <View style={[styles.ring, active ? styles.ringActive : null]}>
                    <LinearGradient
                      colors={[from, to]}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={styles.circle}>
                      {item.kind === 'sparkle' ? (
                        <View style={styles.sparkleIconWrap}>
                          <Ionicons name="sparkles" size={26} color={WHITE} />
                          <Ionicons name="star" size={14} color={WHITE} style={styles.sparkleSmall} />
                        </View>
                      ) : item.kind === 'glow' ? (
                        <View style={styles.glowIcon}>
                          <View style={styles.glowIconCore} />
                        </View>
                      ) : (
                        <MaterialCommunityIcons name={ICONS[item.kind]} size={30} color={WHITE} />
                      )}
                    </LinearGradient>
                  </View>
                  <Text style={styles.effectLabel} numberOfLines={1}>
                    {item.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        )}
      </ScrollView>

      {/* Bottom: Use Effect (BLUE #2196F3, white text) */}
      <View style={[styles.bottomBar, { paddingBottom: insets.bottom + 12 }]}>
        <Pressable
          style={[styles.useBtn, !selectedEffect ? styles.useBtnOff : null]}
          onPress={onUseEffect}
          disabled={!selectedEffect}
          accessibilityRole="button"
          accessibilityLabel="Use Effect"
          accessibilityState={{ disabled: !selectedEffect }}>
          <Text style={styles.useText}>Use Effect</Text>
        </Pressable>
      </View>

      {/* Replace effect? when a different effect is picked while one is attached */}
      <Modal visible={replaceOpen} transparent animationType="fade" onRequestClose={cancelReplace}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Replace effect?</Text>
            <Text style={styles.modalText}>
              {attached?.name ?? 'Current effect'} will be replaced with {pendingEffect?.name ?? 'the new effect'}.
            </Text>
            <View style={styles.modalBtns}>
              <Pressable
                style={styles.modalCancel}
                onPress={cancelReplace}
                accessibilityRole="button"
                accessibilityLabel="Cancel">
                <Text style={styles.modalCancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={styles.modalReplace}
                onPress={confirmReplace}
                accessibilityRole="button"
                accessibilityLabel="Replace effect">
                <Text style={styles.modalReplaceText}>Replace</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: BLACK,
  },
  topBar: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  topIcon: {
    width: 44,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topTitle: {
    flex: 1,
    textAlign: 'center',
    color: WHITE,
    fontSize: 24,
    fontFamily: fonts2026.sansBold,
  },
  content: {
    paddingBottom: 12,
  },
  videoBox: {
    marginTop: 8,
    marginHorizontal: 22,
    height: 350,
    borderRadius: 22,
    backgroundColor: BOX_BG,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: BOX_BORDER,
    overflow: 'hidden',
  },
  userVideo: {
    width: '100%',
    height: '100%',
  },
  emptyVideo: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    paddingHorizontal: 20,
  },
  emptyText: {
    color: GRAY,
    fontSize: 17,
    lineHeight: 24,
    letterSpacing: 0.5,
    textAlign: 'center',
    fontFamily: fonts2026.sansMedium,
  },
  searchBar: {
    marginTop: 14,
    marginHorizontal: 18,
    height: 48,
    borderRadius: 12,
    backgroundColor: SEARCH_BG,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
  },
  searchInput: {
    flex: 1,
    color: WHITE,
    fontSize: 17,
    fontFamily: fonts2026.sans,
    paddingVertical: 0,
  },
  stateBox: {
    paddingVertical: 36,
    alignItems: 'center',
  },
  stateText: {
    color: GRAY,
    fontSize: 15,
    textAlign: 'center',
    paddingVertical: 36,
    fontFamily: fonts2026.sans,
  },
  circleRow: {
    gap: 14,
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 8,
    alignItems: 'flex-start',
  },
  effectCell: {
    width: 72,
    alignItems: 'center',
  },
  ring: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: 'transparent',
  },
  ringActive: {
    borderColor: BLUE,
  },
  circle: {
    width: 62,
    height: 62,
    borderRadius: 31,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  sparkleIconWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  sparkleSmall: {
    position: 'absolute',
    top: -2,
    right: -8,
  },
  glowIcon: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.85)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  glowIconCore: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: WHITE,
  },
  effectLabel: {
    color: WHITE,
    fontSize: 13,
    marginTop: 4,
    textAlign: 'center',
    fontFamily: fonts2026.sansMedium,
  },
  bottomBar: {
    paddingHorizontal: 18,
    paddingTop: 8,
    backgroundColor: BLACK,
  },
  useBtn: {
    height: 54,
    borderRadius: 16,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  useBtnOff: {
    backgroundColor: DISABLED,
  },
  useText: {
    color: WHITE,
    fontSize: 19,
    fontFamily: fonts2026.sansSemiBold,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  modalCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#1A1A1A',
    borderRadius: 18,
    paddingHorizontal: 22,
    paddingTop: 22,
    paddingBottom: 16,
  },
  modalTitle: {
    color: WHITE,
    fontSize: 20,
    fontFamily: fonts2026.sansBold,
    textAlign: 'center',
  },
  modalText: {
    color: GRAY,
    fontSize: 15,
    lineHeight: 21,
    fontFamily: fonts2026.sans,
    textAlign: 'center',
    marginTop: 6,
  },
  modalBtns: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 20,
  },
  modalCancel: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    backgroundColor: '#2A2A2A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelText: {
    color: WHITE,
    fontSize: 16,
    fontFamily: fonts2026.sansSemiBold,
  },
  modalReplace: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalReplaceText: {
    color: WHITE,
    fontSize: 16,
    fontFamily: fonts2026.sansBold,
  },
});
