import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { ResizeMode, Video, type AVPlaybackStatus } from 'expo-av';
import { useCallback, useEffect, useReducer, useRef, useState, type ReactNode } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useEffectFavorites } from '@/lib/hooks/useEffectFavorites';
import { CustomSlider } from '@/components/create/editor/CustomSlider';
import { FaceEffectsSheet } from '@/components/create/editor/FaceEffectsSheet';
import { TOUCH_TARGET as TOUCH } from '@/lib/layout';
import { findReelEffect, FOUR_EFFECT, REEL_EFFECT_CATEGORIES, REEL_EFFECTS, type ReelEffectCategory } from '@/lib/reelEffects';
import { supportsFourEffect } from '@esogram/audio-mixer';
import { editorChromeColors as chrome } from '@/lib/theme';
import EffectOverlay from '@/src/components/reel/EffectOverlay';
import { EffectRangeHandles } from './EffectRangeHandles';
import { FourVideoPreview } from './FourVideoPreview';
import { createEffectHistory, effectHistoryReducer } from './effectEditHistory';
import type { EditorClip, TimedClipEffect } from '@/src/types/create';

export function EditorEffectPicker({ selected, strength, clip, clipSpeed, thumbnail, disabled, active, previewVolume, initialRange, initialPosition, existingEffects, selectedIndex, onSelectEffect, onSave, onCancel, renderPhoto, renderOverlay, videoStyle }: {
  selected: string;
  strength: number;
  clip: EditorClip;
  clipSpeed: number;
  thumbnail?: string;
  disabled: boolean;
  active: boolean;
  previewVolume: number;
  initialRange: { start: number; end: number } | null;
  initialPosition: number;
  existingEffects: TimedClipEffect[];
  selectedIndex: number;
  onSelectEffect: (index: number) => void;
  onSave: (id: string, strength: number, range: { start: number; end: number } | null, adding: boolean) => void;
  onCancel: () => void;
  renderPhoto: (effect: string, strength: number, width: number, height: number) => ReactNode;
  renderOverlay: (effect: string, strength: number, width: number, height: number) => ReactNode;
  videoStyle?: (width: number, height: number) => object;
}) {
  const [history, dispatch] = useReducer(effectHistoryReducer, {
    choice: selected, strength, range: initialRange ?? { start: clip.start, end: clip.end },
  }, createEffectHistory);
  const [adding, setAdding] = useState(false);
  const { choice, strength: localStrength, range } = history.present;
  const chooseEffect = (id: string) => dispatch({
    type: 'select', choice: id,
    range: id !== choice && clip.type === 'video' && !adding && selectedIndex >= 0 && existingEffects.length <= 1
      ? { start: clip.start, end: clip.end } : range,
  });
  const changeStrength = (value: number) => dispatch({ type: 'strength', strength: value });
  const changeGesture = (value: boolean) => dispatch({ type: value ? 'begin' : 'end' });
  const [trackWidth, setTrackWidth] = useState(1);
  const [strengthOpen, setStrengthOpen] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [faceArOpen, setFaceArOpen] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [fourError, setFourError] = useState(false);
  const onFourError = useCallback(() => setFourError(true), []);
  const [tab, setTab] = useState<'visual' | 'favorites'>('visual');
  const [category, setCategory] = useState<ReelEffectCategory>('forYou');
  const [playing, setPlaying] = useState(false);
  const [holdingId, setHoldingId] = useState<string | null>(null);
  const holdRef = useRef<{ id: string; start: number; startedAt: number; minEnd: number; maxEnd: number; speed: number; timer: ReturnType<typeof setInterval> } | null>(null);
  const [position, setPosition] = useState(() => Math.max(clip.start, Math.min(clip.end - 0.05, initialPosition)));
  const [previewThumbnail, setPreviewThumbnail] = useState<string | undefined>();
  const player = useRef<Video>(null);
  const frame = useRef<View>(null);
  const captured = useRef(false);
  const captureTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seeking = useRef(false);
  const looping = useRef(false);
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { favorites, busy, error, toggle } = useEffectFavorites();
  const chosenEffect = choice === 'normal' ? null : findReelEffect(choice);
  const saved = favorites.includes(choice);
  useEffect(() => {
    if (!active) { setPlaying(false); void player.current?.pauseAsync().catch(() => {}); }
  }, [active]);
  const availableEffects = clip.type === 'video' && !clip.motionBlur && (Platform.OS === 'web' || supportsFourEffect())
    ? [REEL_EFFECTS[0], FOUR_EFFECT, ...REEL_EFFECTS.slice(1)] : REEL_EFFECTS;
  const visible = tab === 'favorites'
    ? availableEffects.filter((item) => favorites.includes(item.id))
    : availableEffects.filter((item) => item.id === 'normal' || category === 'forYou' || item.category === category);
  const span = Math.max(0, clip.end - clip.start);
  const frameHeight = Math.min(height * 0.38, Math.max(140, height - insets.top - insets.bottom - 310));
  const sourceRatio = clip.width && clip.height ? clip.width / clip.height : 9 / 16;
  const frameWidth = Math.min(width - 64, frameHeight * Math.max(0.35, Math.min(1.5, sourceRatio)));
  const thumbSize = Math.min(72, Math.max(48, (width - 80) / 4));
  const thumbnailUri = clip.type === 'photo' ? clip.uri : thumbnail || previewThumbnail;
  const activeDraft = choice !== 'normal' && position >= range.start && position < range.end
    ? { id: choice, strength: localStrength } : null;
  const otherEffect = existingEffects.find((effect, index) => (adding || index !== selectedIndex) && position >= effect.start && position < effect.end);
  const previewEffect = activeDraft ?? otherEffect;
  const rangeChanged = clip.type === 'video' && choice !== 'normal' &&
    (range.start !== (initialRange?.start ?? clip.start) || range.end !== (initialRange?.end ?? clip.end));
  const dirty = choice !== selected || localStrength !== strength || rangeChanged;
  const pendingEffect = Boolean(history.gestureStart) || (adding ? choice !== 'normal' : dirty);
  const addEffect = () => {
    const start = Math.min(Math.max(clip.start, position), Math.max(clip.start, clip.end - 0.1));
    setAdding(true);
    dispatch({ type: 'load', value: { choice: 'normal', strength: 100, range: { start, end: Math.min(clip.end, start + 2) } } });
  };

  useEffect(() => () => {
    if (captureTimer.current) clearTimeout(captureTimer.current);
    if (holdRef.current) clearInterval(holdRef.current.timer);
    holdRef.current = null;
    void player.current?.pauseAsync().catch(() => {});
  }, []);

  const finishHold = () => {
    const hold = holdRef.current;
    if (!hold) return;
    clearInterval(hold.timer);
    holdRef.current = null;
    setHoldingId(null);
    setPlaying(false);
    void player.current?.pauseAsync().catch(() => {});
    const elapsed = Math.max(0, (Date.now() - hold.startedAt) / 1000) * hold.speed;
    const end = Math.min(hold.maxEnd, Math.max(hold.minEnd, hold.start + elapsed));
    dispatch({ type: 'range', range: { start: hold.start, end: Math.round(end * 100) / 100 } });
  };

  const startHold = (id: string) => {
    if (disabled || id === 'normal') return;
    if (holdRef.current) {
      clearInterval(holdRef.current.timer);
      holdRef.current = null;
    }
    const startAt = Math.min(Math.max(clip.start, position), Math.max(clip.start, clip.end - 0.1));
    const minEnd = Math.min(clip.end, startAt + 0.2);
    const replacing = existingEffects.length > 0;
    if (replacing) setAdding(true);
    dispatch({ type: 'load', value: { choice: id, strength: replacing ? 100 : localStrength, range: { start: startAt, end: minEnd } } });
    setStrengthOpen(false);
    setPlaying(true);
    void player.current?.setStatusAsync({ positionMillis: Math.round(startAt * 1000), shouldPlay: true }).catch(() => {});
    const hold = {
      id, start: startAt, startedAt: Date.now(), minEnd, maxEnd: clip.end,
      speed: Math.max(0.25, clipSpeed), timer: 0 as unknown as ReturnType<typeof setInterval>,
    };
    hold.timer = setInterval(() => {
      const current = holdRef.current;
      if (!current || current !== hold) return;
      const elapsed = Math.max(0, (Date.now() - hold.startedAt) / 1000) * hold.speed;
      const end = Math.min(hold.maxEnd, Math.max(hold.minEnd, hold.start + elapsed));
      dispatch({ type: 'range', range: { start: hold.start, end: Math.round(end * 100) / 100 } });
      if (end >= hold.maxEnd - 0.005) finishHold();
    }, 50);
    holdRef.current = hold;
    setHoldingId(id);
  };

  const seek = (fraction: number) => {
    if (!span) return;
    const target = clip.start + Math.max(0, Math.min(1, fraction)) * Math.max(0, span - 0.05);
    setPosition(target);
    setPlaying(false);
    void player.current?.setStatusAsync({ positionMillis: Math.round(target * 1000), shouldPlay: false }).catch(() => {});
  };

  const onStatus = (status: AVPlaybackStatus) => {
    if (!status.isLoaded) return;
    if (Platform.OS === 'web' && !thumbnail && !captured.current) {
      const video = (frame.current as unknown as HTMLElement | null)?.querySelector('video');
      if (video && video.readyState >= 2 && video.videoWidth > 0) {
        captured.current = true;
        // Expo can report loaded before Chromium paints its first frame.
        captureTimer.current = setTimeout(() => {
          try {
            const canvas = document.createElement('canvas');
            const scale = Math.min(1, 320 / video.videoWidth, 320 / video.videoHeight);
            canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
            canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
            const context = canvas.getContext('2d');
            if (context) { context.drawImage(video, 0, 0, canvas.width, canvas.height); setPreviewThumbnail(canvas.toDataURL('image/jpeg', 0.75)); }
          } catch { /* Cross-origin video can still be previewed without a thumbnail. */ }
        }, 300);
      }
    }
    if (seeking.current) return;
    if (status.positionMillis / 1000 >= clip.end && !looping.current) {
      looping.current = true;
      void player.current?.setStatusAsync({ positionMillis: Math.round(clip.start * 1000), shouldPlay: playing })
        .catch(() => {}).finally(() => { looping.current = false; });
    } else {
      setPosition(Math.max(clip.start, Math.min(clip.end, status.positionMillis / 1000)));
    }
  };

  const requestCancel = () => {
    if (confirmDiscard) { setConfirmDiscard(false); return; }
    if ((adding && choice !== 'normal') || (!adding && dirty)) setConfirmDiscard(true);
    else onCancel();
  };

  return (
    <Modal visible animationType="slide" statusBarTranslucent onRequestClose={requestCancel}>
      <View style={[styles.screen, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <View style={styles.content} accessibilityElementsHidden={confirmDiscard}
          importantForAccessibility={confirmDiscard ? 'no-hide-descendants' : 'auto'} aria-hidden={confirmDiscard}>
        <View style={styles.header}>
          <Pressable accessibilityRole="button" accessibilityLabel="Cancel effects" onPress={requestCancel} style={styles.headerButton}>
            <Text style={styles.headerText}>Cancel</Text>
          </Pressable>
          {Platform.OS === 'web' && thumbnailUri ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Open Face AR" onPress={() => setFaceArOpen(true)} style={styles.headerButton}>
              <Text style={styles.headerText}>Face AR</Text>
            </Pressable>
          ) : null}
          <Pressable accessibilityRole="button" accessibilityLabel="Save effects" disabled={disabled || (choice === 'four' && fourError)}
            onPress={() => onSave(choice, localStrength, choice === 'normal' ? null : range, adding)} style={styles.headerButton}>
            <Text style={styles.headerText}>Save</Text>
          </Pressable>
        </View>
        <View style={styles.previewArea}>
          <View ref={frame} style={[styles.frame, { width: frameWidth, height: frameHeight }]}>
            {clip.type === 'video' ? (
              <>
                <Video ref={player} source={{ uri: clip.uri }} style={[StyleSheet.absoluteFill, videoStyle?.(frameWidth, frameHeight)]}
                  resizeMode={ResizeMode.COVER} rate={clipSpeed} volume={previewVolume} shouldPlay={playing && active}
                  progressUpdateIntervalMillis={100}
                  onLoad={() => { void player.current?.setStatusAsync({ positionMillis: Math.round(Math.max(clip.start, Math.min(clip.end - 0.05, initialPosition)) * 1000), rate: clipSpeed, volume: previewVolume, shouldPlay: false }).catch(() => {}); }}
                  onPlaybackStatusUpdate={onStatus} onError={() => setLoadError(true)} />
                {previewEffect?.id === 'four' ?
                  <FourVideoPreview uri={clip.uri} position={position} playing={playing && active} rate={clipSpeed}
                    strength={previewEffect.strength}
                    style={videoStyle?.(frameWidth, frameHeight)} onError={onFourError} /> : null}
                {renderOverlay(previewEffect?.id ?? 'normal', previewEffect?.strength ?? 100, frameWidth, frameHeight)}
                <Pressable accessibilityRole="button" accessibilityLabel={playing ? 'Pause effect preview' : 'Play effect preview'}
                  onPress={() => { setPlaying(!playing); void player.current?.setStatusAsync({ shouldPlay: !playing }).catch(() => {}); }}
                  style={StyleSheet.absoluteFill}>
                  {loadError ? <Text accessibilityRole="alert" style={styles.message}>Could not load this video preview.</Text> : null}
                  {choice === 'four' && fourError ? <Text accessibilityRole="alert" style={styles.message}>Could not preview this effect.</Text> : null}
                  {!playing && !loadError ? <View style={styles.play}><Ionicons name="play" size={38} color={chrome.text} /></View> : null}
                </Pressable>
              </>
            ) : renderPhoto(choice, localStrength, frameWidth, frameHeight)}
          </View>
          <View style={styles.effectActions}>
            <Pressable accessibilityRole="button" accessibilityLabel="Adjust effect strength" accessibilityState={{ expanded: strengthOpen }}
              disabled={disabled || !chosenEffect || Boolean(history.gestureStart)} onPress={() => setStrengthOpen((open) => !open)}
              style={[styles.effectAction, (!chosenEffect || disabled) && styles.actionDisabled]}>
              <Ionicons name="options-outline" size={20} color={chrome.text} />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Delete effect" disabled={disabled || !chosenEffect || Boolean(history.gestureStart)}
              onPress={() => chooseEffect('normal')} style={[styles.effectAction, (!chosenEffect || disabled) && styles.actionDisabled]}>
              <Ionicons name="trash-outline" size={20} color={chrome.text} />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Redo effect edit"
              disabled={disabled || !history.future.length || Boolean(history.gestureStart)}
              onPress={() => dispatch({ type: 'redo' })} style={[styles.effectAction, (!history.future.length || disabled) && styles.actionDisabled]}>
              <Ionicons name="arrow-redo-outline" size={20} color={chrome.text} />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Undo effect edit"
              disabled={disabled || !history.past.length || Boolean(history.gestureStart)}
              onPress={() => dispatch({ type: 'undo' })} style={[styles.effectAction, (!history.past.length || disabled) && styles.actionDisabled]}>
              <Ionicons name="arrow-undo-outline" size={20} color={chrome.text} />
            </Pressable>
          </View>
        </View>
        {clip.type === 'video' ? (
          <View style={styles.timelineArea}>
            {existingEffects.length > 0 && !adding ? <Pressable accessibilityRole="button" accessibilityLabel="Add another effect"
              accessibilityState={{ disabled: disabled || dirty }} disabled={disabled || dirty} onPress={addEffect} style={styles.addEffect}>
              <Ionicons name="add-circle-outline" size={20} color={chrome.text} />
              <Text style={styles.headerText}>Add effect</Text>
            </Pressable> : null}
            {holdingId ? <Text style={styles.holdNote}>Hold to apply · release to set the end</Text>
              : adding || existingEffects.length > 1 || (existingEffects.length > 0 && selectedIndex < 0) ? <Text style={styles.addNote}>Effects in the selected range are replaced.</Text> : null}
            <View style={styles.timeline} onLayout={event => setTrackWidth(Math.max(1, event.nativeEvent.layout.width))}>
              {thumbnailUri ? <Image source={{ uri: thumbnailUri }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
              <CustomSlider label="Effect preview playhead" value={Math.round((position - clip.start) * 1000)}
                min={0} max={Math.max(1, Math.round(span * 1000))} step={50}
                trackColor="transparent" fillColor={chrome.filterBlue} thumbColor={chrome.text}
                onInteractionChange={(active) => {
                  seeking.current = active;
                  if (active) { setPlaying(false); void player.current?.pauseAsync().catch(() => {}); }
                }}
                onChange={(value) => setPosition(clip.start + value / 1000)}
                onChangeEnd={(value) => seek(span ? value / (span * 1000) : 0)} />
              {chosenEffect && span > 0 ? <EffectRangeHandles min={clip.start} max={clip.end}
                start={range.start} end={range.end} width={trackWidth}
                onChange={(start, end) => dispatch({ type: 'range', range: { start, end } })}
                onInteractionChange={changeGesture} /> : null}
            </View>
            {existingEffects.length > 1 ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.effectRanges}>
              {existingEffects.map((effect, index) => {
                const start = Math.max(clip.start, effect.start), end = Math.min(clip.end, effect.end);
                if (end <= start) return null;
                const name = findReelEffect(effect.id)?.name ?? effect.id;
                const activeRange = !adding && index === selectedIndex;
                return <Pressable key={`${index}-${effect.id}`} accessibilityRole="button"
                  accessibilityLabel={`Edit ${name} effect from ${start.toFixed(1)} to ${end.toFixed(1)} seconds`}
                  accessibilityState={{ selected: activeRange, disabled: disabled || pendingEffect }}
                  disabled={disabled || pendingEffect} onPress={() => onSelectEffect(index)}
                  style={[styles.effectRange, activeRange && styles.effectRangeSelected, (disabled || pendingEffect) && styles.effectRangeDisabled]}>
                  <Text style={styles.effectRangeText}>{name} · {start.toFixed(1)}–{end.toFixed(1)}s</Text>
                </Pressable>;
              })}
            </ScrollView> : null}
            {existingEffects.length > 1 && pendingEffect ? <Text style={styles.addNote}>Save or undo changes to select another effect.</Text> : null}
          </View>
        ) : null}
        <View style={styles.tabs}>
          {([{ id: 'visual', label: 'Visual' }, { id: 'favorites', label: 'Favorites' }] as const).map(item => (
            <Pressable key={item.id} accessibilityRole="tab" accessibilityState={{ selected: tab === item.id }}
              onPress={() => setTab(item.id)} style={[styles.tab, tab === item.id && styles.tabSelected]}>
              <Text style={[styles.tabText, tab === item.id && styles.tabTextSelected]}>{item.label}</Text>
            </Pressable>
          ))}
          {chosenEffect ? <Pressable accessibilityRole="button"
            accessibilityLabel={saved ? `Remove ${chosenEffect.name} from favorites` : `Save ${chosenEffect.name} to favorites`}
            disabled={busy} onPress={() => void toggle(chosenEffect.id)} style={styles.favorite}>
            <Ionicons name={saved ? 'bookmark' : 'bookmark-outline'} size={21} color={chrome.text} />
          </Pressable> : null}
        </View>
        {tab === 'visual' ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.categories} contentContainerStyle={styles.categoryRow}>
            {REEL_EFFECT_CATEGORIES.map(item => (
              <Pressable key={item.id} accessibilityRole="tab" accessibilityLabel={`Effect category ${item.label}`}
                accessibilityState={{ selected: category === item.id }}
                onPress={() => { setCategory(item.id); setStrengthOpen(false); }}
                style={[styles.categoryChip, category === item.id && styles.categoryChipSelected]}>
                <Text style={[styles.categoryText, category === item.id && styles.categoryTextSelected]}>{item.label}</Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
        {clip.motionBlur ? <Text style={styles.addNote}>Remove motion blur to use the Four effect.</Text> : null}
        {strengthOpen && chosenEffect ? <View style={styles.strengthRow}>
          <Text style={styles.message}>Strength</Text>
          <View style={styles.strengthSlider}><CustomSlider label="Effect strength" value={localStrength}
            onChange={changeStrength} onChangeEnd={changeStrength} onInteractionChange={changeGesture} /></View>
          <Text style={styles.message}>{localStrength}%</Text>
        </View> : null}
        {error ? <Text accessibilityRole="alert" style={styles.message}>{error}</Text> : null}
        <ScrollView style={styles.list} contentContainerStyle={styles.grid}>
          {visible.map(item => (
            <View key={item.id} style={styles.cell}>
              <Pressable accessibilityRole="button" accessibilityLabel={`Effect ${item.id === 'normal' ? 'None' : item.name}`}
                accessibilityState={{ selected: choice === item.id, disabled }} disabled={disabled}
                onPress={() => { chooseEffect(item.id); setStrengthOpen(false); }}
                onLongPress={() => startHold(item.id)} delayLongPress={350}
                onPressOut={() => { if (holdRef.current?.id === item.id) finishHold(); }}
                accessibilityHint={item.id === 'normal' ? undefined : 'Press and hold to apply for part of the clip'}
                style={[styles.effectButton, holdingId === item.id && styles.effectButtonHolding]}>
                <View pointerEvents="none" style={[styles.thumbnail, { width: thumbSize, height: thumbSize },
                  choice === item.id && styles.thumbnailSelected]}>
                  {item.id === 'normal' ? <Ionicons name="ban" size={30} color={chrome.text} /> : (
                    <>
                      {thumbnailUri && item.id === 'four' ? <View style={[StyleSheet.absoluteFill, { flexDirection: 'row', flexWrap: 'wrap' }]}>
                        {[0, 1, 2, 3].map((index) => <Image key={index} source={{ uri: thumbnailUri }}
                          style={{ width: '50%', height: '50%' }} contentFit="cover" />)}
                      </View> : thumbnailUri ? <Image source={{ uri: thumbnailUri }} style={StyleSheet.absoluteFill} contentFit="cover" />
                        : <Ionicons name={clip.type === 'video' ? 'videocam-outline' : 'image-outline'} size={26} color={chrome.text} />}
                      <EffectOverlay effect={item} frameWidth={thumbSize} />
                    </>
                  )}
                </View>
                <Text style={styles.effectName} numberOfLines={1}>{item.id === 'normal' ? 'None' : item.name}</Text>
              </Pressable>
            </View>
          ))}
          {!visible.length && !busy ? <Text style={styles.message}>{tab === 'favorites' ? 'Saved effects appear here.' : 'No effects in this category.'}</Text> : null}
        </ScrollView>
        </View>
        {confirmDiscard ? <View style={styles.confirmBackdrop} accessibilityViewIsModal>
          <View style={styles.confirmCard}>
            <Text style={styles.confirmTitle}>Discard the effects you added?</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Discard effects" onPress={onCancel} style={styles.confirmAction}>
              <Text style={styles.confirmText}>Discard effects</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Keep editing effects"
              onPress={() => setConfirmDiscard(false)} style={styles.confirmAction}>
              <Text style={styles.confirmText}>Cancel</Text>
            </Pressable>
          </View>
        </View> : null}
      </View>
      <FaceEffectsSheet visible={faceArOpen} sourceUri={thumbnailUri} onClose={() => setFaceArOpen(false)} />
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: chrome.canvas },
  content: { flex: 1 },
  confirmBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: chrome.iconShadow, alignItems: 'center', justifyContent: 'center', padding: 24 },
  confirmCard: { width: '80%', maxWidth: 320, borderRadius: 12, overflow: 'hidden', backgroundColor: chrome.surfaceRaised },
  confirmTitle: { color: chrome.text, fontSize: 16, fontWeight: '700', textAlign: 'center', padding: 20 },
  confirmAction: { minHeight: TOUCH, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: chrome.hairline, justifyContent: 'center', alignItems: 'center' },
  confirmText: { color: chrome.text, fontWeight: '600' },
  header: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 12 },
  headerButton: { minWidth: TOUCH, minHeight: TOUCH, justifyContent: 'center', paddingHorizontal: 4 },
  headerText: { color: chrome.text, fontSize: 16, fontWeight: '600' },
  previewArea: { alignItems: 'center', justifyContent: 'center', paddingBottom: 8 },
  frame: { overflow: 'hidden', backgroundColor: chrome.surfaceRaised },
  effectActions: { position: 'absolute', right: 12, bottom: 12, borderRadius: 14, backgroundColor: chrome.sheet, overflow: 'hidden' },
  effectAction: { minWidth: TOUCH, minHeight: TOUCH, alignItems: 'center', justifyContent: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: chrome.hairline },
  actionDisabled: { opacity: 0.35 },
  play: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  timelineArea: { paddingHorizontal: 24, paddingVertical: 8 },
  addEffect: { minHeight: TOUCH, flexDirection: 'row', alignItems: 'center', gap: 6 },
  addNote: { color: chrome.muted, fontSize: 12 },
  holdNote: { color: chrome.effectRange, fontSize: 12, fontWeight: '700' },
  effectRanges: { flexDirection: 'row', gap: 8, paddingTop: 6 },
  effectRange: { minHeight: TOUCH, paddingHorizontal: 12, justifyContent: 'center', borderRadius: 8, backgroundColor: chrome.surfaceRaised },
  effectRangeSelected: { borderWidth: 1, borderColor: chrome.text },
  effectRangeDisabled: { opacity: 0.55 },
  effectRangeText: { color: chrome.text, fontSize: 12 },
  timeline: { minHeight: TOUCH, backgroundColor: chrome.surfaceRaised, overflow: 'hidden', justifyContent: 'center' },
  tabs: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: chrome.hairline, paddingHorizontal: 16 },
  tab: { minHeight: TOUCH, paddingHorizontal: 12, justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabSelected: { borderBottomColor: chrome.text },
  tabText: { color: chrome.subtle, fontWeight: '600' },
  tabTextSelected: { color: chrome.text },
  favorite: { marginLeft: 'auto', minWidth: TOUCH, minHeight: TOUCH, alignItems: 'center', justifyContent: 'center' },
  categories: { flexGrow: 0 },
  categoryRow: { paddingHorizontal: 16, paddingVertical: 6, gap: 8 },
  categoryChip: { minHeight: TOUCH, paddingHorizontal: 16, borderRadius: 24, backgroundColor: chrome.surfaceRaised, justifyContent: 'center', alignItems: 'center' },
  categoryChipSelected: { backgroundColor: chrome.text },
  categoryText: { color: chrome.subtle, fontSize: 13, fontWeight: '600' },
  categoryTextSelected: { color: chrome.canvas },
  strengthRow: { flexDirection: 'row', alignItems: 'center' },
  strengthSlider: { flex: 1 },
  list: { flex: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 16, paddingTop: 12, paddingBottom: 20 },
  cell: { width: '25%', alignItems: 'center' },
  effectButton: { alignItems: 'center', gap: 6, minHeight: TOUCH, paddingBottom: 16, maxWidth: '100%' },
  effectButtonHolding: { transform: [{ scale: 0.94 }] },
  thumbnail: { borderRadius: 10, borderWidth: 2, borderColor: chrome.canvas, backgroundColor: chrome.surfaceRaised, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  thumbnailSelected: { borderColor: chrome.text },
  effectName: { color: chrome.text, fontSize: 12, textAlign: 'center', maxWidth: 78 },
  message: { color: chrome.muted, padding: 16 },
});
