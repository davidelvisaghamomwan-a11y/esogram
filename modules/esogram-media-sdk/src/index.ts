export { EsogramMediaEditor } from './EsogramMediaEditor';
export { esogramMediaTheme } from './theme';
export {
  createDefaultRecipe,
  type EsogramMediaAsset,
  type EsogramMediaKind,
  type EsogramMediaMode,
  type MediaEditRecipe,
  type MediaMusicTrack,
  type MediaFilter,
  type MediaTool,
} from './types';

export { exportPhoto, type PhotoExportResult } from './photo-export';
export { renderPhoto, renderVideoOverlay, createPhotoColorMatrix, type PhotoRenderResult } from './photo-renderer';
export { exportVideo, type VideoExportResult } from './video-export';
export { buildAnimationFrameSamples, type AnimationFrameSample } from './animation-export';

export {
  addPhotoLayer,
  appendDrawingStroke,
  createDefaultTransform,
  createPhotoCanvasRecipe,
  moveLayerBy,
  normalizeDegrees,
  removePhotoLayer,
  reorderPhotoLayer,
  rotateLayerBy,
  scaleLayerBy,
  updatePhotoLayer,
  type DrawingLayer,
  type DrawingPoint,
  type DrawingStroke,
  type NormalizedTransform,
  type LayerKeyframe,
  type PhotoCanvasRecipe,
  type PhotoLayer,
  type PhotoLayerType,
  type StickerLayer,
  type TextLayer,
} from './layers';

export {
  normalizeGiphyResponse,
  type GiphySearch,
  type GiphySearchPage,
  type GiphySticker,
} from './giphy';

export { evaluateAnimatedLayers, evaluateLayerTransform, normalizeLayerKeyframes, type AnimatedLayer } from './keyframes';

export { mapOutputTimeToSourceTime, mapSourceTimeToOutputTime } from './video-timeline';

export { addVideoAudioTrack, buildVideoTimelinePlan, createVideoTimeline, createVideoTimelineFromRecipe, removeVideoAudioTrack, splitVideoSegment, type VideoTimeline, type VideoTimelinePlan, type VideoSegment, type VideoAudioTrack } from './video-timeline';
