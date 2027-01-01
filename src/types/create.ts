/** Shared types for the Create flow: gallery -> camera -> editor -> export. */
import type { VideoAdjustments } from '@/lib/media/videoAdjustments';
import type { TimeEffectId } from '@/lib/effects/timeEffects';
import type { SpeedCurvePoint } from '@/lib/media/speedCurve';
import type { PersonTransform, VideoVoiceFilter } from '@esogram/audio-mixer';

export type MediaKind = 'photo' | 'video';

/** What the Create flow makes. A video goes to the reels editor, a photo to the post editor. */
export type CreateType = 'post' | 'reel';

/** Entry points of the Create sheet on Home. */
export type CreateMode = 'reel' | 'post' | 'story' | 'live' | 'edits-pro';

/** Part of a video picked in the "Trim on Import" popup. Seconds in the source file. */
export type ImportTrim = { start: number; end: number };

/** A downloaded online LUT chosen in the camera before capture. */
export type InitialOnlineFilter = {
  id: string;
  name: string;
  lutText: string;
  licence: string;
  attribution: string;
};

/** One asset picked in the gallery or captured in the camera. */
export type MediaAsset = {
  id: string;
  uri: string;
  type: MediaKind;
  width: number;
  height: number;
  /** Full length in seconds. 0 for a photo. */
  duration: number;
  filename?: string;
  creationTime?: number;
  albumId?: string | null;
  /** Optional context from the media source; the editor does not analyze pixels or audio. */
  dominantMood?: string;
  tags?: string[];
  thumbnail?: string | null;
  /** "Trim on Import": only this source range enters the timeline. */
  trim?: ImportTrim;
  /** Edits applied in the picker before entering the editor. */
  initialPhotoRatio?: 'original' | '1:1' | '4:5' | '9:16';
  initialFilter?: FilterName;
  /** Strength of the chosen filter, 0–100. Missing means full strength. */
  initialFilterIntensity?: number;
  /** Online LUT chosen in the camera before capture. */
  initialOnlineFilter?: InitialOnlineFilter;
  /** Camera effect chosen before recording. */
  initialEffectId?: string;
  /** Online AR effect already drawn into the captured pixels by the camera. */
  initialArEffectId?: string;
  initialArEffectName?: string;
  /** Strength of the camera effect, 0–100. Missing means full strength. */
  initialEffectStrength?: number;
  /** Text composed on a camera text card; edits continue in the shared editor. */
  initialText?: string;
  initialMuted?: boolean;
  initialSpeed?: number;
  /** Local photo chosen as the green-screen background for a recorded video. */
  initialBackgroundImageUri?: string;
  /** Local video chosen as the green-screen background for a recorded video. */
  initialBackgroundVideoUri?: string;
  /** Camera Retouch toggle was on for this photo or video. */
  initialRetouch?: boolean;
  /** Captured with the LOG video mode in the camera. */
  isLog?: boolean;
};

/** An effect's bounds are in the clip's source seconds so split, trim and speed preserve it. */
export type TimedClipEffect = { id: string; strength: number; start: number; end: number };

/** A video layer, positioned on the output timeline. Times are seconds. */
export type VideoOverlay = {
  id: string;
  uri: string;
  /** True when the overlay is a still photo instead of a video. */
  photo?: boolean;
  sourceDuration: number;
  sourceStart: number;
  start: number;
  end: number;
  width: number;
  height: number;
  x: number;
  y: number;
  scale: number;
  rotation: number;
};

/**
 * One clip on the main video track.
 * `start` and `end` are seconds inside the source file.
 */
export type EditorClip = {
  id: string;
  uri: string;
  type: MediaKind;
  /** Full length of the source file in seconds. */
  sourceDuration: number;
  /** Picker chose to mute this video slide. */
  initialMuted?: boolean;
  /** Original-audio level for this clip only, from zero to one. Missing means 1. */
  volume?: number;
  initialSpeed?: number;
  /** Speed adjustment made to this video in the editor; missing means 1x. */
  editSpeed?: number;
  /** Source-relative speed points. Editing remains unavailable until playback and export are verified. */
  speedCurve?: readonly SpeedCurvePoint[];
  /** Original-audio pitch factor; editing is gated until preview and export are verified. */
  voicePitch?: number;
  /** Original-audio filter; editing is gated until preview and export are verified. */
  voiceFilter?: VideoVoiceFilter;
  /** Source clip motion blur strength, between zero and one. */
  motionBlur?: number;
  /** Play this video clip backward. Missing or false means forward playback. */
  reverse?: boolean;
  /** Time effect for this clip (see lib/effects/timeEffects). */
  timeEffect?: TimeEffectId;
  /** Local still image that holds one source frame as a freeze frame clip. */
  freezeFrameUri?: string;
  /** Output hold length for a freeze frame clip, in seconds. */
  freezeDuration?: number;
  /** Mirror the clip left to right in preview and export. */
  mirrorX?: boolean;
  /** Mirror the clip top to bottom in preview and export. */
  mirrorY?: boolean;
  /** Motion animation across this video clip; missing or None means no animation. */
  animation?: ClipAnimation;
  /** Natural size of the source file in pixels, when known. */
  width?: number;
  height?: number;
  start: number;
  end: number;
  /** Undefined inherits the camera effect; null explicitly clears it for this clip. */
  effect?: TimedClipEffect | null;
  /** Source-time effects; an empty list explicitly clears the inherited effect. */
  effects?: TimedClipEffect[];
  /** Per-clip colour adjustments used by the preview and the export. */
  adjustments?: Partial<VideoAdjustments>;
  /** Video quality Enhance switch state for this clip. */
  enhance?: boolean;
  /** Local photo used behind the person in this video clip. */
  backgroundImageUri?: string;
  /** Local video used behind the person in this video clip. */
  backgroundVideoUri?: string;
  /** Person position and size over the green-screen background. */
  backgroundTransform?: PersonTransform;
};

export type TextFont = import('@/src/screens/TikTokStyleEditor/textEditorConfig').EditorTextFont | 'Modern' | 'Bold' | 'Comic';

export type OverlayAnimation = 'None' | 'Fade In' | 'Pop' | 'Slide' | 'Bounce' | 'Fade' | 'Typewriter' | 'Glow';
export type TextAnimation = 'None' | 'Fade' | 'Typewriter' | 'Bounce' | 'Glow';
export type ClipAnimation = 'None' | 'Zoom in' | 'Zoom out' | 'Pulse' | 'Bounce' | 'Shake';
export type TextBackground = 'none' | 'solid' | 'outline' | 'translucent';

/**
 * A text overlay. `x` and `y` are the centre of the box, 0 to 1 of the preview.
 * `start` and `end` are timeline seconds, drawn as a block on the text track.
 */
export type TextOverlay = {
  id: string;
  text: string;
  font: TextFont;
  align?: 'left' | 'center' | 'right';
  appearance?: 'plain' | 'glow' | 'outline';
  color: string;
  background: boolean;
  /** TikTok text background: none, solid colour block or translucent colour block. */
  backgroundStyle?: TextBackground;
  x: number;
  y: number;
  /** Size multiplier from pinch. Optional so drafts saved earlier still load. Default 1. */
  scale?: number;
  /** Rotation in radians from the two-finger twist. Default 0. */
  rotation?: number;
  /** Draw order across texts and stickers. Higher draws on top. Optional so older drafts still load. */
  z?: number;
  start: number;
  end: number;
  animation: OverlayAnimation;
};

export type StickerKind =
  | 'GIF'
  | 'Poll'
  | 'Location'
  | 'Mention'
  | 'Link'
  | 'Hashtag'
  | 'Music'
  | 'Timer'
  | 'Question'
  | 'Weather'
  | 'Emoji';

export type StickerOverlay = {
  id: string;
  kind: StickerKind;
  label: string;
  emoji: string;
  /** True for bundled sticker art images. */
  art?: boolean;
  x: number;
  y: number;
  /** Size multiplier from pinch. Optional so drafts saved earlier still load. Default 1. */
  scale?: number;
  /** Rotation in radians from the two-finger twist. Default 0. */
  rotation?: number;
  /** Draw order across texts and stickers. Higher draws on top. Optional so older drafts still load. */
  z?: number;
  start: number;
  end: number;
  animation: OverlayAnimation;
};

/** A second photo or video drawn over the main clip. Sizes are shares of the preview. */
export type OverlayMedia = {
  uri: string;
  type: MediaKind;
  x: number;
  y: number;
  width: number;
  height: number;
};

export type AudioTrack = {
  id: string;
  title: string;
  artist: string;
  /** Length in seconds. */
  duration: number;
  previewUrl: string;
  /** Cover image from the global catalogue, when there is one. */
  artworkUrl?: string | null;
  /** Real post count from the catalog. */
  postsCount?: number;
};

export type CaptionStyle = 'Classic' | 'Bold' | 'Karaoke' | 'Typewriter';

/** One caption word on the captions track. `text2` is the bilingual line. */
export type CaptionWord = {
  id: string;
  text: string;
  text2: string;
  start: number;
  end: number;
};

export type LogProfile = 'S-Log' | 'V-Log' | 'C-Log';

export type LutState = {
  name: string;
  uri: string;
  /** 0 to 100. */
  intensity: number;
  /** Log footage conversion applied before the LUT. */
  logProfile: LogProfile | null;
  /** Preview tint taken from the LUT values, when the file could be read. */
  tint?: string;
  /** Overlay opacity of `tint` at intensity 100. */
  tintOpacity?: number;
};

export type FilterName =
  | 'Normal'
  | 'Saudade'
  | 'Cafuné'
  | 'Borogodó'
  | 'Paris'
  | 'Los Angeles'
  | 'Oslo'
  | 'Clarendon' | 'Juno' | 'Lark' | 'Moon' | 'Gingham' | 'Valencia'
  | 'Bright' | 'Sunset' | 'Clean' | 'Crush' | 'Vivid' | 'HD' | 'Twilight' | 'Solo'
  | 'Vibrant' | 'Cloudy' | 'Dusk' | 'Midnight' | 'Fog'
  | 'Fresh' | 'Cheese' | 'Sea Salt' | 'Berry'
  | 'Cafes' | 'Mocha' | 'Afternoon' | 'Vintage' | 'Sakura' | 'Cool' | 'Fade' | 'Enhance'
  | 'Vacation' | 'California' | 'Kodak' | 'Cinefilm' | 'Fuji' | '1940s' | 'Stormy' | 'Teal'
  | 'Gothic' | 'Nokia' | 'Steel' | 'Gotham' | 'Exposure' | 'Fisheye'
  | 'Darkroom' | 'Old Movie' | 'Mono';

export type EffectName = 'Normal' | '4K' | '8K' | 'Blur' | 'Zoom' | 'Shake' | 'Glitch';

export type RestylePreset = 'Cinematic' | 'Vintage' | 'Clean' | 'Bold' | 'Soft';

export type ExportResolution = '1080p' | '4K';
export type ExportFrameRate = 30 | 60;

export type ExportSettings = {
  resolution: ExportResolution;
  frameRate: ExportFrameRate;
  quality: 'High';
};

/** A saved edit project, shown in the Drafts sheet. */
export type EditorDraft = {
  id: string;
  name: string;
  savedAt: string;
  clips: EditorClip[];
  texts: TextOverlay[];
  stickers: StickerOverlay[];
  audio: AudioTrack | null;
  voiceoverUri: string | null;
  voiceoverVolume: number;
  soundEffect: string | null;
  beatSync: boolean;
  filter: FilterName;
  filterIntensity: number;
  effect: EffectName;
  lut: LutState | null;
  logSource: boolean;
  logProfile: LogProfile | null;
  speed: number;
  cameraVolume: number;
  musicVolume: number;
  overlay: OverlayMedia | null;
  captions: CaptionWord[];
  captionsEnabled: boolean;
  captionsStyle: CaptionStyle;
  captionsLanguage: string;
  captionsSecondLanguage: string | null;
  exportSettings: ExportSettings;
  /** Non-destructive AutoCut plan chosen in the video editor. */
  autoCutPlan?: import('@/lib/media/autoCut').AutoCutPlan | null;
};

/** The payload the editor sends out with Export. */
export type EditorResultData = {
  videoUri: string;
  trimStart: number;
  trimEnd: number;
  speed: number;
  filter: FilterName;
  filterIntensity: number;
  effect: EffectName;
  lut: LutState | null;
  logProfile: LogProfile | null;
  texts: TextOverlay[];
  stickers: StickerOverlay[];
  audio: AudioTrack | null;
  voiceoverUri: string | null;
  voiceoverVolume: number;
  soundEffect: string | null;
  cameraVolume: number;
  musicVolume: number;
  overlay: OverlayMedia | null;
  captions: CaptionWord[];
  captionsEnabled: boolean;
  captionsStyle: CaptionStyle;
  clips: { uri: string; start: number; end: number }[];
  exportSettings: ExportSettings;
  autoCutPlan?: import('@/lib/media/autoCut').AutoCutPlan | null;
  type: CreateType;
};
