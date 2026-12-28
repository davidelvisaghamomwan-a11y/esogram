import { Platform, type StyleProp, type ViewStyle } from 'react-native';
import type { VideoPlayer } from 'expo-video';
import { requireNativeViewManager, requireOptionalNativeModule } from 'expo-modules-core';
import type { ComponentType } from 'react';

export type AudioMixOptions = {
  /** Offset into the selected music file, in milliseconds. */
  musicStartMs: number;
  musicDucking?: { startMs: number; endMs: number; gain: number };
  musicDelayMs?: number;
  /** Music clip length, in milliseconds. */
  musicDurationMs: number;
  /** Repeat the selected audio range to fill the visual track. */
  loopMusic?: boolean;
  /** Duration of the already-edited video, in milliseconds. */
  videoDurationMs: number;
  /** Render a still image as the visual track (Android). */
  sourceIsPhoto?: boolean;
  /** Original video audio level, normalized to 0..1. */
  videoVolume: number;
  /** Added soundtrack level, normalized to 0..1. */
  musicVolume: number;
  /** Added soundtrack fade in and fade out, in milliseconds. */
  musicFadeInMs?: number;
  musicFadeOutMs?: number;
};

export type AudioMixResult = {
  uri: string;
  durationMs: number;
};

export type VideoDetailOptions = {
  sharpen: number;
  vignette: number;
  grain?: number;
};

export type VideoVoiceFilter = 'robot' | 'megaphone' | 'echo' | 'vibrato';

export type VideoExportSegment = {
  startMs: number;
  endMs: number;
  still?: boolean;
  sourceUri?: string;
  /** Speed changes at offsets from the start of this clipped source. */
  speedCurve?: { offsetMs: number; speed: number }[];
  /** Original-audio level for this clip only, from zero to one. */
  volume?: number;
  /** Pitch multiplier for this video's original audio; native capability gated. */
  voicePitch?: number;
  /** Original-audio filter; native capability gated. */
  voiceFilter?: VideoVoiceFilter;
  /** Per-clip motion blur strength, gated until Android playback and export are verified. */
  motionBlur?: number;
  /** Play this segment backward. Original audio is muted while reversed. */
  reverse?: boolean;
  /** Mirror this segment left to right or top to bottom. */
  flipHorizontal?: boolean;
  flipVertical?: boolean;
  /** Local photo used behind the person; supported only by updated Android builds. */
  backgroundImageUri?: string;
  /** Local video used behind the person. */
  backgroundVideoUri?: string;
  /** Person position and size over that photo; native capability gated. */
  backgroundScale?: number;
  backgroundX?: number;
  backgroundY?: number;
  /** Original-audio noise reduction strength from zero to one. */
  noiseReduction?: number;
  /** Column-major RGBA matrix for this segment. */
  colorMatrix?: number[];
  detail?: VideoDetailOptions;
};

export type VideoExportOverlayFrame = {
  imageUri: string;
  startMs: number;
  endMs: number;
};

export type VideoExportOverlay = {
  imageUri: string;
  startMs: number;
  endMs: number;
  /** Swap between these images inside one overlay instead of drawing many overlays. */
  frames?: VideoExportOverlayFrame[];
  opacity?: number;
  /** Fade the overlay in over this many ms from its start. */
  fadeInMs?: number;
  /** Fade the overlay out over this many ms before its end. */
  fadeOutMs?: number;
  pulsePeriodMs?: number;
};

/** A muted video layer in output-timeline milliseconds. */
export type VideoExportLayer = {
  uri: string;
  /** True when the layer is a still photo. */
  isPhoto?: boolean;
  sourceStartMs: number;
  startMs: number;
  endMs: number;
  width: number;
  height: number;
  x: number;
  y: number;
  scale: number;
  rotation: number;
};

export type VideoExportOptions = {
  segments: VideoExportSegment[];
  overlays?: VideoExportOverlay[];
};

export type ClipAnimationType = 'Zoom in' | 'Zoom out' | 'Pulse' | 'Bounce' | 'Shake';
export type ClipAnimationWindow = { startMs: number; endMs: number; type: ClipAnimationType };

export type TimelineExportOptions = {
  /** Column-major RGBA matrix applied before timeline overlays. */
  colorMatrix?: number[];
  detail?: { sharpen: number; vignette: number };
  segments: (VideoExportSegment & { sourceUri: string; playbackSpeed?: number })[];
  overlays: VideoExportOverlay[];
  videoLayers?: VideoExportLayer[];
  /** Optional placement for the base sequence inside the output frame. */
  baseLayer?: Pick<VideoExportLayer, 'width' | 'height' | 'x' | 'y' | 'scale' | 'rotation'>;
  speed: number;
  width: number;
  height: number;
  maxFrameRate: number;
  cameraVolume: number;
  /** Zoom inside the output frame, 1 or more. The frame is always cropped, never stretched. */
  videoScale?: number;
  /** Video offset inside the frame, as a share of the frame size. */
  videoOffsetX?: number;
  videoOffsetY?: number;
  /** Output timeline times (ms) where a punch-zoom transition peaks. */
  punchZoomCentersMs?: number[];
  /** Full width of each punch-zoom window in ms. */
  punchZoomDurationMs?: number;
  magicZoomCentersMs?: number[];
  magicZoomStrength?: number;
  magicDriftStrength?: number;
  /** Four effect windows in output time. Strength is between zero and one. */
  fourEffectWindows?: { startMs: number; endMs: number; strength: number }[];
  /** Output-time windows that animate the base video with a clip animation. */
  clipAnimations?: ClipAnimationWindow[];
};

type NativeAudioMixer = {
  reserveReelHeadPrefetch?(): string;
  cancelReelHeadPrefetch?(id: string): void;
  cacheReelHead?(id: string, url: string, headBytes: number, headers: Record<string, string>): Promise<void>;
  hasAudioTrack?(videoUri: string): Promise<boolean>;
  readAudioEnvelope?(source: string, startMs: number, durationMs: number): Promise<{ intervalMs: number; levels: number[] }>;
  supportsMusicDucking?(): boolean;
  supportsMusicFade?(): boolean;
  mix(videoUri: string, musicUri: string, options: AudioMixOptions): Promise<AudioMixResult>;
  exportVideo(videoUri: string, options: VideoExportOptions): Promise<AudioMixResult>;
  supportsVideoAdjustments?(): boolean;
  supportsVideoDetailAdjustments?(): boolean;
  supportsSegmentPlaybackSpeed?(): boolean;
  supportsSpeedCurve?(): boolean;
  supportsVoicePitch?(): boolean;
  supportsVoiceFilter?(): boolean;
  supportsVoiceFilterPreview?(): boolean;
  supportsFourEffect?(): boolean;
  supportsVideoLayers?(): boolean;
  setFourEffectPreview?(player: VideoPlayer, strength: number): Promise<void>;
  supportsMotionBlur?(): boolean;
  setMotionBlurPreview?(player: VideoPlayer, strength: number): Promise<void>;
  supportsClipReverse?(): boolean;
  supportsClipAnimation?(): boolean;
  supportsVideoBackground?(): boolean;
  supportsNoiseReduction?(): boolean;
  supportsVideoBackgroundVideo?(): boolean;
  supportsVideoBackgroundTransform?(): boolean;
  supportsTextToSpeech?(): boolean;
  speakText?(text: string, rate: number): Promise<boolean>;
  stopSpeaking?(): void;
  setVideoBackgroundPreview?(player: VideoPlayer, backgroundUri: string | null): Promise<void>;
  setVideoBackgroundPreviewTransform?(player: VideoPlayer, backgroundUri: string, scale: number, x: number, y: number): Promise<void>;
  setVideoBackgroundPreviewVideo?(player: VideoPlayer, backgroundVideoUri: string, scale: number, x: number, y: number, startMs: number): Promise<void>;
  createPersonMask?(imageUri: string): Promise<PersonMaskResult>;
  compositePersonPhoto?(foreground: string, background: string, mask: string): Promise<PersonMaskResult>;
  compositePersonPhotoWithTransform?(foreground: string, background: string, mask: string, scale: number, x: number, y: number): Promise<PersonMaskResult>;
  exportTimeline?(options: TimelineExportOptions): Promise<AudioMixResult>;
};

/** An alpha PNG in app cache. The caller owns and must delete the file. */
export type PersonMaskResult = { uri: string; width: number; height: number };
export type PersonTransform = { scale: number; x: number; y: number };

function isValidPersonTransform(transform: PersonTransform): boolean {
  return Number.isFinite(transform.scale) && transform.scale >= 0.5 && transform.scale <= 1.5 &&
    Number.isFinite(transform.x) && Math.abs(transform.x) <= 0.5 &&
    Number.isFinite(transform.y) && Math.abs(transform.y) <= 0.5;
}

function isDefaultPersonTransform(transform: PersonTransform): boolean {
  return transform.scale === 1 && transform.x === 0 && transform.y === 0;
}

/** Decode bounded RMS windows for song timing analysis. */
export async function readAudioEnvelope(source: string, startMs: number, durationMs: number): Promise<{ intervalMs: number; levels: number[] }> {
  if (Platform.OS !== 'android' || !NativeMixer?.readAudioEnvelope) throw new Error('Song analysis needs an updated Android app.');
  if (!/^(file|content|https?):\/\//.test(source) || !Number.isFinite(startMs) || startMs < 0 || startMs > 86_400_000 ||
      !Number.isFinite(durationMs) || durationMs < 500 || durationMs > 30_000) {
    throw new Error('Invalid audio analysis range.');
  }
  const result = await NativeMixer.readAudioEnvelope(source, startMs, durationMs);
  if (!result || result.intervalMs !== 20 || !Array.isArray(result.levels) || result.levels.length !== Math.ceil(durationMs / 20) ||
      result.levels.some((level) => !Number.isFinite(level) || level < 0)) throw new Error('Could not analyze the selected audio.');
  return result;
}

/** True when the Android build can replace a video background during preview and export. */
export function supportsVideoBackground(): boolean {
  return NativeMixer?.supportsVideoBackground?.() === true;
}

/** True when the Android build can replace a video background with a looping video. */
export function supportsVideoBackgroundVideo(): boolean {
  return Platform.OS === 'android' && supportsVideoBackground() &&
    NativeMixer?.supportsVideoBackgroundVideo?.() === true && typeof NativeMixer?.setVideoBackgroundPreviewVideo === 'function';
}

/** True when the Android build can size and move the person over a green-screen background. */
export function supportsVideoBackgroundTransform(): boolean {
  return supportsVideoBackground() && NativeMixer?.supportsVideoBackgroundTransform?.() === true &&
    typeof NativeMixer?.setVideoBackgroundPreviewTransform === 'function';
}

/** Apply or clear the green-screen background on a preview player. */
export async function setVideoBackgroundPreview(player: VideoPlayer, backgroundUri: string | null, transform: PersonTransform = { scale: 1, x: 0, y: 0 }): Promise<void> {
  if (!supportsVideoBackground() || !NativeMixer?.setVideoBackgroundPreview) {
    throw new Error('Video background preview is not available in this build.');
  }
  if (backgroundUri !== null && !/^(file|content):\/\//.test(backgroundUri)) {
    throw new Error('Choose a local photo as the video background.');
  }
  if (backgroundUri === null) {
    await NativeMixer.setVideoBackgroundPreview(player, null);
    return;
  }
  if (!isValidPersonTransform(transform)) throw new Error('Invalid green-screen position.');
  if (!isDefaultPersonTransform(transform)) {
    if (!supportsVideoBackgroundTransform() || !NativeMixer?.setVideoBackgroundPreviewTransform) {
      throw new Error('Green-screen position is not available in this build.');
    }
    await NativeMixer.setVideoBackgroundPreviewTransform(player, backgroundUri, transform.scale, transform.x, transform.y);
    return;
  }
  await NativeMixer.setVideoBackgroundPreview(player, backgroundUri);
}

/** Apply a looping local video behind the person on a preview player. */
export async function setVideoBackgroundVideoPreview(
  player: VideoPlayer,
  backgroundVideoUri: string,
  transform: PersonTransform = { scale: 1, x: 0, y: 0 },
  startMs = 0,
): Promise<void> {
  if (!supportsVideoBackgroundVideo() || !NativeMixer?.setVideoBackgroundPreviewVideo) {
    throw new Error('Video green-screen backgrounds are not available in this build.');
  }
  if (!/^(file|content):\/\//.test(backgroundVideoUri)) throw new Error('Choose a local video as the video background.');
  if (!isValidPersonTransform(transform) || !Number.isFinite(startMs) || startMs < 0) {
    throw new Error('Invalid green-screen position.');
  }
  if (!isDefaultPersonTransform(transform) && !supportsVideoBackgroundTransform()) {
    throw new Error('Green-screen position is not available in this build.');
  }
  await NativeMixer.setVideoBackgroundPreviewVideo(player, backgroundVideoUri, transform.scale, transform.x, transform.y, startMs);
}

/** True when the current build can read text aloud while editing. */
export function supportsTextToSpeech(): boolean {
  if (Platform.OS === 'web') return typeof window !== 'undefined' && 'speechSynthesis' in window;
  return Platform.OS === 'android' && NativeMixer?.supportsTextToSpeech?.() === true &&
    typeof NativeMixer?.speakText === 'function' && typeof NativeMixer?.stopSpeaking === 'function';
}

/** Read text aloud for preview. Exported video audio is not changed. */
export async function speakText(text: string, rate = 1): Promise<void> {
  const spoken = text.trim();
  if (!spoken) throw new Error('Type some text to read aloud.');
  if (spoken.length > 600) throw new Error('Text to speech supports up to 600 characters.');
  if (!supportsTextToSpeech()) throw new Error('Text to speech needs an updated Android app build.');
  const safeRate = Number.isFinite(rate) ? Math.min(2, Math.max(0.5, rate)) : 1;
  if (Platform.OS === 'web') {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(spoken);
    utterance.rate = safeRate;
    utterance.lang = 'en-US';
    window.speechSynthesis.speak(utterance);
    return;
  }
  await NativeMixer!.speakText!(spoken, safeRate);
}

export function stopSpeaking(): void {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined') window.speechSynthesis?.cancel();
    return;
  }
  if (Platform.OS === 'android') NativeMixer?.stopSpeaking?.();
}

export function supportsNoiseReduction(): boolean {
  return NativeMixer?.supportsNoiseReduction?.() === true;
}

export function supportsPersonPhotoTransform(): boolean {
  return Platform.OS === 'android' && typeof NativeMixer?.compositePersonPhotoWithTransform === 'function';
}

/** Native building block for background replacement; the source file is never modified. */
export async function createPersonMask(imageUri: string): Promise<PersonMaskResult> {
  if (Platform.OS !== 'android' || !NativeMixer?.createPersonMask) {
    throw new Error('Person masking requires an updated Android app.');
  }
  if (!/^(file|content):\/\//.test(imageUri)) {
    throw new Error('Choose an image from your device.');
  }
  return NativeMixer.createPersonMask(imageUri);
}

/** Compose a local photo and mask into a new cached image. */
export async function compositePersonPhoto(foreground: string, background: string, mask: string): Promise<PersonMaskResult> {
  if (Platform.OS !== 'android' || !NativeMixer?.compositePersonPhoto) {
    throw new Error('Photo backgrounds require an updated Android app.');
  }
  if (![foreground, background, mask].every((uri) => /^(file|content):\/\//.test(uri))) {
    throw new Error('Choose images from your device.');
  }
  return NativeMixer.compositePersonPhoto(foreground, background, mask);
}

/** Reposition the person while leaving the source and background untouched. */
export async function compositePersonPhotoWithTransform(foreground: string, background: string, mask: string, transform: PersonTransform): Promise<PersonMaskResult> {
  if (!supportsPersonPhotoTransform() || !NativeMixer?.compositePersonPhotoWithTransform) {
    throw new Error('Adjusting a photo background requires an updated Android app.');
  }
  if (![foreground, background, mask].every((uri) => /^(file|content):\/\//.test(uri))) throw new Error('Choose images from your device.');
  if (!Number.isFinite(transform.scale) || transform.scale < 0.5 || transform.scale > 1.5 ||
      !Number.isFinite(transform.x) || Math.abs(transform.x) > 0.5 || !Number.isFinite(transform.y) || Math.abs(transform.y) > 0.5) {
    throw new Error('Invalid person position.');
  }
  return NativeMixer.compositePersonPhotoWithTransform(foreground, background, mask, transform.scale, transform.x, transform.y);
}

/**
 * Optional on purpose: an app build that does not include this native module
 * (Expo Go, web, or an older installed build) must still open. Only mixing a
 * soundtrack or exporting an edited video needs the native module, and that
 * throws a clear error below.
 */
const NativeMixer = requireOptionalNativeModule<NativeAudioMixer>('EsogramAudioMixer');

export function supportsVideoLayers(): boolean {
  return Platform.OS === 'android' && NativeMixer?.supportsVideoLayers?.() === true;
}

export type VoicePreviewStatus = {
  revision: number; positionMs: number; playing: boolean; ended: boolean; error: boolean; suspended: boolean;
};
export type VoicePreviewViewProps = {
  sourceUri: string; effect: VideoVoiceFilter | 'original'; startMs: number; endMs: number;
  seekMs: number; seekToken: number; revision: number; playing: boolean;
  style?: StyleProp<ViewStyle>;
  onStatus: (event: { nativeEvent: VoicePreviewStatus }) => void;
};

let voicePreviewView: ComponentType<VoicePreviewViewProps> | null | undefined;
/** Older builds and builds without verified preview support remain on the existing player. */
export function getVoiceFilterPreviewView(): ComponentType<VoicePreviewViewProps> | null {
  if (Platform.OS !== 'android') return null;
  try {
    if (!NativeMixer?.supportsVoiceFilterPreview?.()) return null;
    if (voicePreviewView === undefined) voicePreviewView = requireNativeViewManager<VoicePreviewViewProps>('EsogramAudioMixer');
    return voicePreviewView;
  } catch {
    voicePreviewView = null;
    return null;
  }
}

/** Android only: warm expo-video's own cache without creating a player. */
export async function prefetchNativeReelHead(
  url: string, bytes: number, headers: Record<string, string>, signal: AbortSignal,
): Promise<boolean> {
  if (Platform.OS !== 'android' || !NativeMixer?.reserveReelHeadPrefetch ||
      !NativeMixer.cacheReelHead || !NativeMixer.cancelReelHeadPrefetch) return false;
  if (signal.aborted) return true;
  const id = NativeMixer.reserveReelHeadPrefetch();
  const cancel = () => NativeMixer.cancelReelHeadPrefetch?.(id);
  signal.addEventListener('abort', cancel, { once: true });
  try {
    if (signal.aborted) cancel();
    else await NativeMixer.cacheReelHead(id, url, bytes, headers);
    return true;
  } finally {
    signal.removeEventListener('abort', cancel);
    cancel();
  }
}

/** null means the platform could not inspect the clip. */
export async function probeVideoAudio(uri: string): Promise<boolean | null> {
  if (Platform.OS !== 'web') {
    try { return await NativeMixer?.hasAudioTrack?.(uri) ?? null; } catch { return null; }
  }
  if (typeof document === 'undefined') return null;
  return new Promise((resolve) => {
    const video = document.createElement('video') as HTMLVideoElement & {
      audioTracks?: { length: number };
      mozHasAudio?: boolean;
      captureStream?: () => MediaStream;
    };
    const finish = (result: boolean | null) => {
      clearTimeout(timer);
      video.onloadedmetadata = null;
      video.onerror = null;
      video.removeAttribute('src');
      video.load();
      resolve(result);
    };
    const timer = setTimeout(() => finish(null), 5000);
    video.onerror = () => finish(null);
    video.onloadedmetadata = () => {
      try {
        if (video.audioTracks) return finish(video.audioTracks.length > 0);
        if (typeof video.mozHasAudio === 'boolean') return finish(video.mozHasAudio);
        const stream = video.captureStream?.();
        if (!stream) return finish(null);
        const hasAudio = stream.getAudioTracks().length > 0;
        for (const track of stream.getTracks()) track.stop();
        finish(hasAudio);
      } catch { finish(null); }
    };
    video.preload = 'metadata';
    video.src = uri;
  });
}

export function isTimelineExportAvailable(): boolean {
  return typeof NativeMixer?.exportTimeline === 'function';
}

export function supportsVideoAdjustments(): boolean {
  return NativeMixer?.supportsVideoAdjustments?.() === true;
}

export function supportsFourEffect(): boolean {
  return NativeMixer?.supportsFourEffect?.() === true && typeof NativeMixer?.setFourEffectPreview === 'function';
}

export function supportsSpeedCurve(): boolean {
  return NativeMixer?.supportsSpeedCurve?.() === true;
}

export function supportsVoicePitch(): boolean {
  return NativeMixer?.supportsVoicePitch?.() === true;
}

export function supportsVoiceFilter(): boolean {
  return NativeMixer?.supportsVoiceFilter?.() === true;
}

export function supportsMotionBlur(): boolean {
  return NativeMixer?.supportsMotionBlur?.() === true && typeof NativeMixer?.setMotionBlurPreview === 'function';
}

/** Reverse timeline export is gated until the native reverse pass is verified on device. */
export function supportsClipReverse(): boolean {
  return NativeMixer?.supportsClipReverse?.() === true;
}

function validateClipAnimations(windows: readonly ClipAnimationWindow[] | undefined): void {
  if (!windows?.length) return;
  if (!supportsClipAnimation()) throw new Error('Clip animations need the latest Esogram Android app.');
  const types = ['Zoom in', 'Zoom out', 'Pulse', 'Bounce', 'Shake'];
  if (windows.some((window) => !window || !types.includes(window.type) || !Number.isFinite(window.startMs) ||
      !Number.isFinite(window.endMs) || window.startMs < 0 || window.endMs <= window.startMs)) {
    throw new Error('Invalid clip animation.');
  }
}

function validateFlip(segments: readonly { flipHorizontal?: unknown; flipVertical?: unknown }[]): void {
  if (segments.some((segment) =>
    (segment.flipHorizontal !== undefined && typeof segment.flipHorizontal !== 'boolean') ||
    (segment.flipVertical !== undefined && typeof segment.flipVertical !== 'boolean'))) {
    throw new Error('Invalid flip setting.');
  }
}

function validateReverse(segments: readonly { reverse?: unknown }[]): void {
  const reversed = segments.filter((segment) => segment.reverse !== undefined);
  if (reversed.some((segment) => typeof segment.reverse !== 'boolean')) {
    throw new Error('Invalid reverse setting.');
  }
  if (reversed.some((segment) => segment.reverse) && !NativeMixer?.supportsClipReverse?.()) {
    throw new Error('Update Esogram to save or post reversed clips.');
  }
}

export async function setMotionBlurPreview(player: VideoPlayer, strength: number): Promise<void> {
  if (!Number.isFinite(strength) || strength < 0 || strength > 1) throw new Error('Invalid motion blur strength.');
  if (!supportsMotionBlur() || !NativeMixer?.setMotionBlurPreview) throw new Error('Motion blur preview is not available in this build.');
  await NativeMixer.setMotionBlurPreview(player, strength);
}

/** Apply to a dedicated preview player; the capability is gated until device verification. */
export async function setFourEffectPreview(player: VideoPlayer, strength: number): Promise<void> {
  if (!Number.isFinite(strength) || strength < 0 || strength > 1) throw new Error('Invalid Four effect strength.');
  if (!supportsFourEffect() || !NativeMixer?.setFourEffectPreview) throw new Error('Four effect preview is not available in this build.');
  await NativeMixer.setFourEffectPreview(player, strength);
}

export function supportsVideoDetailAdjustments(): boolean {
  return NativeMixer?.supportsVideoDetailAdjustments?.() === true;
}

export function supportsClipAnimation(): boolean {
  return NativeMixer?.supportsClipAnimation?.() === true;
}

export function isAudioMixerAvailable(): boolean {
  return NativeMixer != null;
}

function validateSpeedCurves(segments: VideoExportSegment[]): void {
  const withCurves = segments.filter((segment) => segment.speedCurve !== undefined);
  if (!withCurves.length) return;
  if (!supportsSpeedCurve()) throw new Error('Speed curve export is not available in this app build.');
  if (withCurves.some((segment) => {
    const curve = segment.speedCurve!;
    const playbackSpeed = (segment as VideoExportSegment & { playbackSpeed?: number }).playbackSpeed;
    const duration = segment.endMs - segment.startMs;
    return segment.still || playbackSpeed !== undefined || !Number.isFinite(duration) || duration <= 0 ||
      !Array.isArray(curve) || !curve.length || curve.length > 20000 || curve[0]?.offsetMs !== 0 ||
      curve.some((point, index) => !point || !Number.isSafeInteger(point.offsetMs) || point.offsetMs < 0 || point.offsetMs >= duration ||
        !Number.isFinite(point.speed) || point.speed < 0.25 || point.speed > 4 || (index > 0 && point.offsetMs <= curve[index - 1].offsetMs));
  })) throw new Error('Invalid speed curve.');
}


function validateClipVolumes(segments: VideoExportSegment[]): void {
  const altered = segments.filter((segment) => segment.volume !== undefined);
  if (altered.some((segment) => segment.still || typeof segment.volume !== 'number' ||
      !Number.isFinite(segment.volume) || segment.volume < 0 || segment.volume > 1)) {
    throw new Error('Invalid clip volume.');
  }
}

function validateVideoBackground(segments: VideoExportSegment[]): void {
  const withTransform = segments.filter((segment) =>
    segment.backgroundScale !== undefined || segment.backgroundX !== undefined || segment.backgroundY !== undefined);
  const hasImage = segments.some((segment) => segment.backgroundImageUri !== undefined);
  const hasVideo = segments.some((segment) => segment.backgroundVideoUri !== undefined);
  if (!hasImage && !hasVideo && !withTransform.length) return;
  if (!supportsVideoBackground()) {
    throw new Error('Video backgrounds are not available in this build yet.');
  }
  if (hasVideo && !supportsVideoBackgroundVideo()) {
    throw new Error('Video green-screen backgrounds are not available in this build yet.');
  }
  if (segments.some((segment) => segment.backgroundImageUri !== undefined &&
      (segment.still || !/^(file|content):\/\//.test(segment.backgroundImageUri)))) {
    throw new Error('Choose a local photo as the video background.');
  }
  if (segments.some((segment) => segment.backgroundVideoUri !== undefined &&
      (segment.still || !/^(file|content):\/\//.test(segment.backgroundVideoUri)))) {
    throw new Error('Choose a local video as the video background.');
  }
  if (segments.some((segment) => segment.backgroundImageUri !== undefined && segment.backgroundVideoUri !== undefined)) {
    throw new Error('Choose one green-screen background for each clip.');
  }
  if (!withTransform.length) return;
  if (!supportsVideoBackgroundTransform()) {
    throw new Error('Green-screen position is not available in this build.');
  }
  if (withTransform.some((segment) => segment.still || (segment.backgroundImageUri === undefined && segment.backgroundVideoUri === undefined) ||
      typeof segment.backgroundScale !== 'number' || typeof segment.backgroundX !== 'number' || typeof segment.backgroundY !== 'number' ||
      !isValidPersonTransform({ scale: segment.backgroundScale, x: segment.backgroundX, y: segment.backgroundY }))) {
    throw new Error('Invalid green-screen position.');
  }
}

function validateNoiseReduction(segments: VideoExportSegment[]): void {
  const altered = segments.filter((segment) => segment.noiseReduction !== undefined);
  if (!altered.length) return;
  if (!NativeMixer?.supportsNoiseReduction?.()) {
    throw new Error('Noise reduction export is not available in this app build.');
  }
  if (altered.some((segment) => segment.still || typeof segment.noiseReduction !== 'number' ||
      !Number.isFinite(segment.noiseReduction) || segment.noiseReduction < 0 || segment.noiseReduction > 1)) {
    throw new Error('Invalid noise reduction strength.');
  }
}

function validateVoicePitch(segments: VideoExportSegment[]): void {
  const altered = segments.filter((segment) => segment.voicePitch !== undefined);
  if (!altered.length) return;
  if (!supportsVoicePitch()) throw new Error('Voice effect export is not available in this app build.');
  if (altered.some((segment) => segment.still || typeof segment.voicePitch !== 'number' ||
      !Number.isFinite(segment.voicePitch) || segment.voicePitch < 0.5 || segment.voicePitch > 2)) {
    throw new Error('Invalid voice effect pitch.');
  }
}

function validateVoiceFilter(segments: VideoExportSegment[]): void {
  const altered = segments.filter((segment) => segment.voiceFilter !== undefined);
  if (!altered.length) return;
  if (!supportsVoiceFilter()) throw new Error('Voice effect export is not available in this app build.');
  if (altered.some((segment) => segment.still || segment.voicePitch !== undefined ||
      !['robot', 'megaphone', 'echo', 'vibrato'].includes(segment.voiceFilter as string))) {
    throw new Error('Invalid voice effect filter.');
  }
}

function validateMotionBlur(segments: VideoExportSegment[]): void {
  const altered = segments.filter((segment) => segment.motionBlur !== undefined);
  if (!altered.length) return;
  if (!supportsMotionBlur()) throw new Error('Motion blur export is not available in this app build.');
  if (altered.some((segment) => segment.still || typeof segment.motionBlur !== 'number' ||
      !Number.isFinite(segment.motionBlur) || segment.motionBlur < 0 || segment.motionBlur > 1)) {
    throw new Error('Invalid motion blur strength.');
  }
}

export default {
  async mix(
    videoUri: string,
    musicUri: string,
    options: AudioMixOptions,
  ): Promise<AudioMixResult> {
    if (!NativeMixer) {
      throw new Error(
        'Soundtrack mixing needs the latest Esogram app build. Update the app and try again.',
      );
    }
    if (options.sourceIsPhoto && Platform.OS !== 'android') {
      throw new Error('Saving a photo with music as a video is available in the Android app.');
    }
    if (options.musicDucking && !NativeMixer.supportsMusicDucking?.()) {
      throw new Error('Update the native app to export music ducking.');
    }
    const fadeIn = options.musicFadeInMs ?? 0;
    const fadeOut = options.musicFadeOutMs ?? 0;
    if ([fadeIn, fadeOut].some((value) => typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 10000)) {
      throw new Error('Invalid music fade.');
    }
    if ((fadeIn > 0 || fadeOut > 0) && !NativeMixer.supportsMusicFade?.()) {
      throw new Error('Update the native app to export music fades.');
    }
    return NativeMixer.mix(videoUri, musicUri, options);
  },
  async exportTimeline(options: TimelineExportOptions): Promise<AudioMixResult> {
    if (!NativeMixer?.exportTimeline) {
      throw new Error('Timeline export needs a new Esogram Android app build.');
    }
    validateSpeedCurves(options.segments);
    validateClipVolumes(options.segments);
    validateVoicePitch(options.segments);
    validateVoiceFilter(options.segments);
    validateVideoBackground(options.segments);
    validateNoiseReduction(options.segments);
    validateMotionBlur(options.segments);
    validateReverse(options.segments);
    validateFlip(options.segments);
    validateClipAnimations(options.clipAnimations);
    if (options.videoLayers?.length && !NativeMixer.supportsVideoLayers?.()) {
      throw new Error('Video overlays require an updated Esogram app.');
    }
    if (options.fourEffectWindows?.length && !NativeMixer.supportsFourEffect?.()) {
      throw new Error('Update Esogram to export the Four effect.');
    }
    if (options.fourEffectWindows?.some(({ startMs, endMs, strength }) =>
      !Number.isFinite(startMs) || !Number.isFinite(endMs) || !Number.isFinite(strength) ||
      startMs < 0 || endMs <= startMs || strength < 0 || strength > 1)) {
      throw new Error('Invalid Four effect timing.');
    }
    if (options.segments.some((segment) => segment.playbackSpeed !== undefined && segment.playbackSpeed !== options.speed) &&
        !NativeMixer.supportsSegmentPlaybackSpeed?.()) {
      throw new Error('Update Esogram to save or post a video with individual clip speeds.');
    }
    if ((options.colorMatrix || options.segments.some((segment) => segment.colorMatrix)) && !supportsVideoAdjustments()) {
      throw new Error('Exporting video adjustments needs a new Esogram Android app build.');
    }
    if ((options.detail || options.segments.some((segment) => segment.detail)) && !supportsVideoDetailAdjustments()) {
      throw new Error('Exporting Sharpen, Vignette or Grain needs the latest Esogram Android app.');
    }
    return NativeMixer.exportTimeline(options);
  },
  async exportVideo(
    videoUri: string,
    options: VideoExportOptions,
  ): Promise<AudioMixResult> {
    if (!NativeMixer || typeof NativeMixer.exportVideo !== 'function') {
      throw new Error(
        'Video export needs the latest Esogram app build. Update the app and try again.',
      );
    }
    validateSpeedCurves(options.segments);
    validateClipVolumes(options.segments);
    validateVoicePitch(options.segments);
    validateVoiceFilter(options.segments);
    validateVideoBackground(options.segments);
    validateNoiseReduction(options.segments);
    validateMotionBlur(options.segments);
    validateReverse(options.segments);
    validateFlip(options.segments);
    return NativeMixer.exportVideo(videoUri, options);
  },
} satisfies NativeAudioMixer;
