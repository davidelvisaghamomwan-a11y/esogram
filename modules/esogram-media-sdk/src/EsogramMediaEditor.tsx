import React, { useMemo, useState, useCallback, useRef, useEffect } from 'react';
import {
  ActivityIndicator, Alert, PanResponder, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import { BlendMode, Canvas, ColorMatrix, Image as SkiaImage, Path as SkiaPath, Skia, useImage } from '@shopify/react-native-skia';
import { exportPhoto } from './photo-export';
import { applyVideoSpeedRamp, reconcileClipTransitions, splitVideoSegment } from './video-timeline';
import { createPhotoColorMatrix } from './photo-renderer';
import { evaluateAnimatedLayers, normalizeLayerKeyframes } from './keyframes';
import { mapOutputTimeToSourceTime, mapSourceTimeToOutputTime } from './video-timeline';
import type { LayerKeyframe } from './layers';
import { esogramMediaTheme as theme } from './theme';
import {
  addPhotoLayer, appendDrawingStroke, createDefaultTransform, removePhotoLayer, updatePhotoLayer,
  type PhotoLayer, type TextLayer, type StickerLayer, type DrawingPoint, type DrawingStroke,
} from './layers';
import {
  createDefaultRecipe, type EsogramMediaAsset, type EsogramMediaMode,
  type MediaEditRecipe, type MediaFilter, type MediaTool, type CropPreset, type MediaMusicTrack,
} from './types';

export type MediaStickerResult = {
  id: string; title: string; previewUri: string; uri: string;
  width?: number; height?: number; isAnimated?: boolean;
};
type Props = {
  asset: EsogramMediaAsset;
  mode: EsogramMediaMode;
  onClose?: () => void;
  onRecipeChange?: (recipe: MediaEditRecipe) => void;
  onRequestExport?: (asset: EsogramMediaAsset, recipe: MediaEditRecipe, exportedUri?: string) => void | Promise<void>;
  /** Connect this to Esogram's existing Worker-backed searchGifs(query, true). */
  searchStickers?: (query: string) => Promise<MediaStickerResult[]>;
  onStickerUsed?: (id: string) => void;
  /** Host adapter opens Esogram's real music picker and returns a selected track. */
  onRequestMusic?: () => Promise<MediaMusicTrack | null>;
  /** Search the host app's real licensed/catalogue-backed music service. */
  searchMusic?: (query: string) => Promise<MediaMusicTrack[]>;
};

const filters: { id: MediaFilter; label: string }[] = [
  { id: 'original', label: 'Original' }, { id: 'vivid', label: 'Vivid' },
  { id: 'warm', label: 'Warm' }, { id: 'cool', label: 'Cool' },
  { id: 'cinema', label: 'Cinema' }, { id: 'mono', label: 'B&W' },
];
const photoTools: { id: MediaTool; label: string; glyph: string }[] = [
  { id: 'filters', label: 'Filters', glyph: '◉' }, { id: 'adjust', label: 'Adjust', glyph: '☷' },
  { id: 'crop', label: 'Crop', glyph: '⌗' }, { id: 'text', label: 'Text', glyph: 'T' },
  { id: 'stickers', label: 'Stickers', glyph: '☺' }, { id: 'draw', label: 'Draw', glyph: '✎' },
];
const videoTools: { id: MediaTool; label: string; glyph: string }[] = [
  { id: 'trim', label: 'Trim', glyph: '✂' },
  { id: 'speed', label: 'Speed', glyph: '◷' }, { id: 'music', label: 'Music', glyph: '♫' },
];
const colors = ['#FFFFFF', '#111111', '#FF4D6D', '#FFB703', '#80ED99', '#55C1FF', '#C69AFF'];
const fonts = ['System', 'serif', 'monospace'];

export function EsogramMediaEditor({
  asset, mode, onClose, onRecipeChange, onRequestExport, searchStickers, onStickerUsed, onRequestMusic, searchMusic,
}: Props) {
  const [recipe, setRecipe] = useState(() => createDefaultRecipe(asset, mode));
  const previewImage = useImage(asset.kind === 'photo' ? asset.uri : null);
  const [previewSize, setPreviewSize] = useState({ width: 0, height: 0 });
  const previewMatrix = useMemo(() => createPhotoColorMatrix(recipe), [recipe]);
  const videoPlayer = useVideoPlayer(asset.kind === 'video' ? asset.uri : null, player => {
    player.loop = true; player.muted = true; player.play();
  });
  const previewSegmentIndexRef = useRef(-1);
  useEffect(() => {
    if (asset.kind !== 'video') return;
    videoPlayer.muted = recipe.muted;
  }, [asset.kind, recipe.muted, videoPlayer]);
  useEffect(() => {
    if (asset.kind !== 'video') return;
    const segments = recipe.videoSegments?.length
      ? recipe.videoSegments
      : [{ id: 'segment-1', startMs: recipe.trimStartMs, endMs: recipe.trimEndMs, speed: recipe.speed }];
    previewSegmentIndexRef.current = -1;
    const timer = setInterval(() => {
      const sourceTimeMs = videoPlayer.currentTime * 1000;
      let segmentIndex = segments.findIndex(segment =>
        sourceTimeMs >= segment.startMs && sourceTimeMs < segment.endMs
      );
      if (segmentIndex < 0) {
        // Skip trimmed/deleted gaps and loop to the first retained clip at the end.
        segmentIndex = segments.findIndex(segment => segment.startMs >= sourceTimeMs);
        if (segmentIndex < 0) segmentIndex = 0;
        const nextSegment = segments[segmentIndex];
        if (nextSegment) {
          videoPlayer.currentTime = nextSegment.startMs / 1000;
          videoPlayer.play();
        }
      }
      const activeSegment = segments[segmentIndex];
      if (activeSegment) {
        if (previewSegmentIndexRef.current !== segmentIndex) {
          videoPlayer.playbackRate = activeSegment.speed;
          previewSegmentIndexRef.current = segmentIndex;
        }
        setPlayheadMs(mapSourceTimeToOutputTime(segments, activeSegment.startMs <= sourceTimeMs && sourceTimeMs < activeSegment.endMs
          ? sourceTimeMs : activeSegment.startMs));
      }
    }, 80);
    return () => clearInterval(timer);
  }, [asset.kind, videoPlayer, recipe.trimStartMs, recipe.trimEndMs, recipe.speed, recipe.videoSegments, asset.durationMs]);
  const [activeTool, setActiveTool] = useState<MediaTool>(asset.kind === 'photo' ? 'filters' : 'trim');
  const [selectedFilter, setSelectedFilter] = useState<MediaFilter>('original');
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(null);
  const [playheadMs, setPlayheadMs] = useState(0);
  const [keyframeTrackWidth, setKeyframeTrackWidth] = useState(280);
  const [selectedKeyframeId, setSelectedKeyframeId] = useState<string | null>(null);
  const activeLayerDragRef = useRef<{ layerId: string; keyframeId: string; initialFrame: LayerKeyframe } | null>(null);
  const [textValue, setTextValue] = useState('');
  const [textColor, setTextColor] = useState('#FFFFFF');
  const [fontFamily, setFontFamily] = useState('System');
  const [fontSize, setFontSize] = useState(34);
  const [stickerQuery, setStickerQuery] = useState('');
  const [drawingColor, setDrawingColor] = useState('#FFFFFF');
  const [brushWidth, setBrushWidth] = useState(8);
  const [drawingTool, setDrawingTool] = useState<DrawingStroke['tool']>('pen');
  const drawingPoints = useRef<DrawingPoint[]>([]);
  const [liveDrawingPoints, setLiveDrawingPoints] = useState<DrawingPoint[]>([]);
  const [stickers, setStickers] = useState<MediaStickerResult[]>([]);
  const [musicQuery, setMusicQuery] = useState('');
  const [selectedSegmentId, setSelectedSegmentId] = useState('segment-1');
  const [musicResults, setMusicResults] = useState<MediaMusicTrack[]>([]);
  const [musicLoading, setMusicLoading] = useState(false);
  const [stickerLoading, setStickerLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const tools = asset.kind === 'photo' ? photoTools : videoTools;
  const cropPreview = useMemo(() => {
    if (!previewSize.width || !previewSize.height) {
      return { imageWidth: 0, imageHeight: 0, width: 0, height: 0, left: 0, top: 0 };
    }
    const rawRatio = (asset.width ?? 1) / (asset.height ?? 1);
    const imageRatio = recipe.rotation === 90 || recipe.rotation === 270 ? 1 / rawRatio : rawRatio;
    const availableRatio = previewSize.width / previewSize.height;
    const imageWidth = availableRatio > imageRatio ? previewSize.height * imageRatio : previewSize.width;
    const imageHeight = availableRatio > imageRatio ? previewSize.height : previewSize.width / imageRatio;
    const cropRatio = recipe.cropPreset === 'square' ? 1
      : recipe.cropPreset === 'portrait' ? 4 / 5
      : recipe.cropPreset === 'story' ? 9 / 16 : imageRatio;
    const imageFrameRatio = imageWidth / imageHeight;
    const width = imageFrameRatio > cropRatio ? imageHeight * cropRatio : imageWidth;
    const height = imageFrameRatio > cropRatio ? imageHeight : imageWidth / cropRatio;
    return {
      imageWidth, imageHeight, width, height,
      left: (previewSize.width - width) / 2,
      top: (previewSize.height - height) / 2,
    };
  }, [previewSize, asset.width, asset.height, recipe.cropPreset, recipe.rotation]);
  const durationLabel = useMemo(() => {
    const seconds = Math.max(0, Math.round((asset.durationMs ?? 0) / 1000));
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  }, [asset.durationMs]);

  const update = (patch: Partial<MediaEditRecipe>) => {
    setRecipe(current => {
      const next = { ...current, ...patch };
      onRecipeChange?.(next);
      return next;
    });
  };
  const changeLayers = (layers: PhotoLayer[]) => update({ layers });
  const addText = () => {
    const value = textValue.trim();
    if (!value) return;
    const id = `text-${Date.now()}`;
    const layer: TextLayer = {
      ...createDefaultTransform(), id, type: 'text', text: value, fontFamily,
      fontSize, color: textColor, alignment: 'center',
    };
    changeLayers(addPhotoLayer(recipe.layers, layer));
    setSelectedLayerId(id); setSelectedKeyframeId(null); setTextValue('');
  };
  const search = useCallback(async (query: string) => {
    if (!searchStickers) return;
    setStickerLoading(true);
    try { setStickers(await searchStickers(query)); }
    catch { setExportError('Could not load stickers. Check the connection and try again.'); }
    finally { setStickerLoading(false); }
  }, [searchStickers]);
  const addSticker = (item: MediaStickerResult) => {
    const layer: StickerLayer = {
      ...createDefaultTransform(), id: `sticker-${item.id}-${Date.now()}`, type: 'sticker',
      source: 'giphy', uri: item.uri, previewUri: item.previewUri, title: item.title,
      isAnimated: Boolean(item.isAnimated), width: item.width ?? 240, height: item.height ?? 240,
    };
    changeLayers(addPhotoLayer(recipe.layers, layer));
    setSelectedLayerId(layer.id); setSelectedKeyframeId(null); onStickerUsed?.(item.id);
  };
  const patchSelected = (patch: Partial<PhotoLayer>) => {
    if (!selectedLayerId) return;
    changeLayers(updatePhotoLayer(recipe.layers, selectedLayerId, patch));
  };
  const runExport = async () => {
    if (exporting) return;
    setExporting(true); setExportError(null);
    try {
      if (asset.kind === 'photo') {
        const output = await exportPhoto(asset, recipe);
        await onRequestExport?.(asset, recipe, output.uri);
      } else await onRequestExport?.(asset, recipe);
    } catch (error) {
      setExportError(error instanceof Error ? error.message : 'Export failed. Please try again.');
    } finally { setExporting(false); }
  };
  const resetEdits = () => {
    Alert.alert('Reset all edits?', 'This will remove your current filters, trims, soundtrack and creative layers.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Reset edits', style: 'destructive', onPress: () => {
        const fresh = createDefaultRecipe(asset, mode);
        setRecipe(fresh);
        onRecipeChange?.(fresh);
        setSelectedFilter('original');
        setSelectedLayerId(null);
        setTextValue('');
        setExportError(null);
      } },
    ]);
  };
  const chooseCrop = (cropPreset: CropPreset) => update({ cropPreset });
  const searchMusicTracks = async (query: string) => {
    if (!searchMusic) {
      setExportError("Connect Esogram's music catalogue to search for tracks.");
      return;
    }
    setMusicLoading(true);
    try {
      setMusicResults(await searchMusic(query));
    } catch (error) {
      setExportError(error instanceof Error ? error.message : 'Could not search Esogram music.');
    } finally {
      setMusicLoading(false);
    }
  };
  const chooseMusicTrack = (track: MediaMusicTrack) => update({
    musicTrack: track,
    musicStartMs: 0,
    musicEndMs: track.durationMs,
    musicVolume: 1,
  });
  const addVoiceoverTrack = (track: MediaMusicTrack) => {
    const current = recipe.audioTracks ?? [];
    if (current.some(item => item.id === `voice-${track.id}`)) {
      setExportError('This audio track is already in your timeline.');
      return;
    }
    update({ audioTracks: [...current, {
      id: `voice-${track.id}`, uri: track.uri, startAtMs: 0,
      sourceStartMs: 0, sourceEndMs: track.durationMs, volume: 0.8, loop: false,
    }] });
    setExportError(null);
  };
  const updateVoiceover = (id: string, patch: { startAtMs?: number; sourceStartMs?: number; sourceEndMs?: number; volume?: number }) => {
    update({ audioTracks: (recipe.audioTracks ?? []).map(item => item.id === id ? { ...item, ...patch } : item) });
  };
  const adjustVoiceoverTrim = (id: string, edge: 'start' | 'end', deltaMs: number) => {
    const track = (recipe.audioTracks ?? []).find(item => item.id === id);
    if (!track) return;
    const sourceEndMs = track.sourceEndMs ?? track.sourceStartMs + 1000;
    if (edge === 'start') {
      updateVoiceover(id, { sourceStartMs: Math.max(0, Math.min(sourceEndMs - 250, track.sourceStartMs + deltaMs)) });
    } else {
      updateVoiceover(id, { sourceEndMs: Math.max(track.sourceStartMs + 250, sourceEndMs + deltaMs) });
    }
  };

  const adjustMusicTrim = (edge: 'start' | 'end', deltaMs: number) => {
    if (!recipe.musicTrack) return;
    const duration = Math.max(0, recipe.musicTrack.durationMs);
    const currentEnd = recipe.musicEndMs > recipe.musicStartMs ? recipe.musicEndMs : duration;
    if (edge === 'start') {
      update({ musicStartMs: Math.max(0, Math.min(currentEnd - 500, recipe.musicStartMs + deltaMs)) });
    } else {
      update({ musicEndMs: Math.max(recipe.musicStartMs + 500, Math.min(duration, currentEnd + deltaMs)) });
    }
  };
  const chooseMusic = async () => {
    if (!onRequestMusic) {
      setExportError("Connect Esogram's music picker to add a licensed soundtrack.");
      return;
    }
    try {
      const track = await onRequestMusic();
      if (track) chooseMusicTrack(track);
    } catch (error) {
      setExportError(error instanceof Error ? error.message : 'Could not open Esogram music.');
    }
  };
  const adjustTrim = (edge: 'start' | 'end', deltaMs: number) => {
    const duration = Math.max(0, asset.durationMs ?? 0);
    if (edge === 'start') update({ trimStartMs: Math.max(0, Math.min(recipe.trimEndMs - 500, recipe.trimStartMs + deltaMs)) });
    else update({ trimEndMs: Math.max(recipe.trimStartMs + 500, Math.min(duration, recipe.trimEndMs + deltaMs)) });
  };
  const chooseFilter = (filter: MediaFilter) => { setSelectedFilter(filter); update({ filter }); };
  const selectedLayer = recipe.layers.find(layer => layer.id === selectedLayerId);
  const animatedLayers = useMemo(() => evaluateAnimatedLayers(recipe.layers, playheadMs), [recipe.layers, playheadMs]);
  const animatedSelectedLayer = animatedLayers.find(layer => layer.id === selectedLayerId) ?? selectedLayer;
  const selectedKeyframe = selectedLayer?.keyframes?.find(frame => frame.id === selectedKeyframeId) ?? null;
  const playbackSegments = recipe.videoSegments?.length ? recipe.videoSegments : [{ startMs: recipe.trimStartMs, endMs: recipe.trimEndMs, speed: recipe.speed }];
  const animationDurationMs = Math.max(1000, playbackSegments.reduce((sum, segment) => sum + (segment.endMs - segment.startMs) / segment.speed, 0) || asset.durationMs || 1000);
  const transitionPreviewOpacity = useMemo(() => {
    let outputCursor = 0;
    for (let index = 0; index < playbackSegments.length - 1; index += 1) {
      const segment = playbackSegments[index];
      const duration = (segment.endMs - segment.startMs) / segment.speed;
      const transition = (recipe.clipTransitions ?? []).find(item => item.afterSegmentId === (recipe.videoSegments?.[index]?.id ?? 'segment-1'));
      if (transition) {
        const half = transition.durationMs / 2;
        const progress = (playheadMs - (outputCursor + duration - half)) / Math.max(1, transition.durationMs);
        if (progress >= 0 && progress <= 1) return progress <= 0.5 ? progress * 2 : (1 - progress) * 2;
      }
      outputCursor += duration;
    }
    return 0;
  }, [playbackSegments, recipe.clipTransitions, recipe.videoSegments, playheadMs]);
  const seekToOutputTime = (timeMs: number) => { videoPlayer.currentTime = mapOutputTimeToSourceTime(playbackSegments, timeMs) / 1000; };
  const addLayerKeyframe = () => {
    if (!selectedLayer) { setExportError('Select a text or sticker layer before adding a keyframe.'); return; }
    const timeMs = Math.max(0, Math.min(animationDurationMs, playheadMs));
    const current = animatedSelectedLayer ?? selectedLayer;
    const frame: LayerKeyframe = { id: `kf-${Date.now()}`, timeMs, x: current.x, y: current.y,
      scale: current.scale, rotation: current.rotation, opacity: current.opacity, easing: 'ease-in-out' };
    const frames = normalizeLayerKeyframes([...(selectedLayer.keyframes ?? []), frame]);
    patchSelected({ keyframes: frames } as Partial<PhotoLayer>);
    setSelectedKeyframeId(frame.id);
    setExportError(null);
  };
  const patchSelectedKeyframe = (patch: Partial<LayerKeyframe>) => {
    if (!selectedLayer) return;
    // Property controls must work immediately after selecting a layer. If the
    // user has not created a keyframe yet, seed one at the current playhead
    // from the layer's live transform and apply the requested edit atomically.
    if (!selectedKeyframeId) {
      const timeMs = Math.max(0, Math.min(animationDurationMs, playheadMs));
      const frame: LayerKeyframe = {
        id: `kf-${Date.now()}`, timeMs, x: (animatedSelectedLayer ?? selectedLayer).x, y: (animatedSelectedLayer ?? selectedLayer).y,
        scale: (animatedSelectedLayer ?? selectedLayer).scale, rotation: (animatedSelectedLayer ?? selectedLayer).rotation,
        opacity: (animatedSelectedLayer ?? selectedLayer).opacity, easing: 'ease-in-out', ...patch,
      };
      patchSelected({ keyframes: normalizeLayerKeyframes([...(selectedLayer.keyframes ?? []), frame]) } as Partial<PhotoLayer>);
      setSelectedKeyframeId(frame.id);
      setExportError(null);
      return;
    }
    const frames = (selectedLayer.keyframes ?? []).map(frame => frame.id === selectedKeyframeId ? { ...frame, ...patch } : frame);
    patchSelected({ keyframes: normalizeLayerKeyframes(frames) } as Partial<PhotoLayer>);
  };
  const beginAnimatedLayerDrag = (layerId: string) => {
    const source = recipe.layers.find(layer => layer.id === layerId);
    const current = animatedLayers.find(layer => layer.id === layerId);
    if (!source || !current) return;
    const timeMs = Math.max(0, Math.min(animationDurationMs, playheadMs));
    const existing = source.keyframes?.find(frame => Math.abs(frame.timeMs - timeMs) < 1);
    const frame: LayerKeyframe = existing ?? {
      id: `kf-${Date.now()}`, timeMs, x: current.x, y: current.y,
      scale: current.scale, rotation: current.rotation, opacity: current.opacity, easing: 'ease-in-out',
    };
    activeLayerDragRef.current = { layerId, keyframeId: frame.id, initialFrame: frame };
    setSelectedLayerId(layerId);
    setSelectedKeyframeId(frame.id);
    if (!existing) {
      changeLayers(updatePhotoLayer(recipe.layers, layerId, {
        keyframes: normalizeLayerKeyframes([...(source.keyframes ?? []), frame]),
      }));
    }
  };
  const moveAnimatedLayerDrag = (layerId: string, x: number, y: number) => {
    const drag = activeLayerDragRef.current;
    const source = recipe.layers.find(layer => layer.id === layerId);
    if (!source || !drag || drag.layerId !== layerId) return;
    const frames = source.keyframes ?? [];
    const currentFrame = frames.find(frame => frame.id === drag.keyframeId) ?? drag.initialFrame;
    const nextFrame = { ...currentFrame, x, y };
    changeLayers(updatePhotoLayer(recipe.layers, layerId, {
      keyframes: normalizeLayerKeyframes([...frames.filter(frame => frame.id !== drag.keyframeId), nextFrame]),
    }));
    setSelectedKeyframeId(drag.keyframeId);
  };
  const moveKeyframeTime = (frameId: string, deltaX: number) => {
    if (!selectedLayer) return;
    const current = (selectedLayer.keyframes ?? []).find(frame => frame.id === frameId);
    if (!current) return;
    const nextTime = Math.max(0, Math.min(animationDurationMs, current.timeMs + deltaX / Math.max(1, keyframeTrackWidth) * animationDurationMs));
    const frames = (selectedLayer.keyframes ?? []).map(frame => frame.id === frameId ? { ...frame, timeMs: nextTime } : frame);
    patchSelected({ keyframes: normalizeLayerKeyframes(frames) } as Partial<PhotoLayer>);
    if (selectedKeyframeId === frameId) {
      setPlayheadMs(nextTime);
      seekToOutputTime(nextTime);
    }
  };
  const createKeyframeDragResponder = (frame: LayerKeyframe) => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: () => {
      setSelectedKeyframeId(frame.id);
      setPlayheadMs(frame.timeMs);
      seekToOutputTime(frame.timeMs);
    },
    onPanResponderRelease: (_, gesture) => moveKeyframeTime(frame.id, gesture.dx),
  });
  // Drawing coordinates are normalized to the actual contained photo, not
  // the larger preview viewport (which can include letterboxed margins).
  const toPhotoPoint = useCallback((x: number, y: number): DrawingPoint => {
    const imageLeft = (previewSize.width - cropPreview.imageWidth) / 2;
    const imageTop = (previewSize.height - cropPreview.imageHeight) / 2;
    return {
      x: cropPreview.imageWidth > 0
        ? Math.max(0, Math.min(1, (x - imageLeft) / cropPreview.imageWidth)) : 0,
      y: cropPreview.imageHeight > 0
        ? Math.max(0, Math.min(1, (y - imageTop) / cropPreview.imageHeight)) : 0,
    };
  }, [previewSize.width, previewSize.height, cropPreview.imageWidth, cropPreview.imageHeight]);
  const drawingPreview = useMemo(() => {
    if (!cropPreview.imageWidth || !cropPreview.imageHeight) return [];
    const makePath = (points: DrawingPoint[], layerX: number, layerY: number, scale: number, rotation: number) => {
      const path = Skia.Path.Make();
      const radians = rotation * Math.PI / 180;
      const cos = Math.cos(radians);
      const sin = Math.sin(radians);
      points.forEach((point, index) => {
        const dx = (point.x - 0.5) * cropPreview.imageWidth * scale;
        const dy = (point.y - 0.5) * cropPreview.imageHeight * scale;
        const x = layerX * cropPreview.imageWidth + dx * cos - dy * sin
          + (previewSize.width - cropPreview.imageWidth) / 2;
        const y = layerY * cropPreview.imageHeight + dx * sin + dy * cos
          + (previewSize.height - cropPreview.imageHeight) / 2;
        if (index === 0) path.moveTo(x, y); else path.lineTo(x, y);
      });
      return path;
    };
    const entries: Array<{ key: string; path: ReturnType<typeof Skia.Path.Make>; color: string; width: number; opacity: number; tool: DrawingStroke['tool'] }> = [];
    recipe.layers.forEach(layer => {
      if (layer.type !== 'drawing') return;
      layer.strokes.forEach(stroke => {
        if (stroke.points.length < 2) return;
        entries.push({
          key: stroke.id,
          path: makePath(stroke.points, layer.x, layer.y, layer.scale, layer.rotation),
          color: stroke.color,
          width: Math.max(1, stroke.width * Math.max(cropPreview.imageWidth, cropPreview.imageHeight) / 1080),
          opacity: stroke.opacity * layer.opacity,
          tool: stroke.tool,
        });
      });
    });
    if (liveDrawingPoints.length > 1) {
      entries.push({
        key: 'live-drawing-stroke',
        path: makePath(liveDrawingPoints, 0.5, 0.5, 1, 0),
        color: drawingColor,
        width: Math.max(1, brushWidth * Math.max(cropPreview.imageWidth, cropPreview.imageHeight) / 1080),
        opacity: drawingTool === 'marker' ? 0.48 : 1,
        tool: drawingTool,
      });
    }
    return entries;
  }, [recipe.layers, liveDrawingPoints, cropPreview.imageWidth, cropPreview.imageHeight, previewSize.width, previewSize.height, drawingColor, brushWidth, drawingTool]);

  const drawingResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => activeTool === 'draw',
    onMoveShouldSetPanResponder: () => activeTool === 'draw',
    onPanResponderGrant: event => {
      if (!previewSize.width || !previewSize.height || !cropPreview.imageWidth || !cropPreview.imageHeight) return;
      drawingPoints.current = [toPhotoPoint(event.nativeEvent.locationX, event.nativeEvent.locationY)];
      setLiveDrawingPoints([...drawingPoints.current]);
    },
    onPanResponderMove: event => {
      if (!previewSize.width || !previewSize.height || !cropPreview.imageWidth || !cropPreview.imageHeight) return;
      drawingPoints.current.push(toPhotoPoint(event.nativeEvent.locationX, event.nativeEvent.locationY));
      setLiveDrawingPoints([...drawingPoints.current]);
    },
    onPanResponderRelease: () => {
      if (drawingPoints.current.length < 2) { drawingPoints.current = []; setLiveDrawingPoints([]); return; }
      const stroke: DrawingStroke = {
        id: 'stroke-' + Date.now(), points: drawingPoints.current,
        color: drawingColor, width: brushWidth, opacity: 1, tool: drawingTool,
      };
      // Keep a single ordered drawing layer so eraser strokes clear earlier marks.
      const result = appendDrawingStroke(recipe.layers, stroke);
      changeLayers(result.layers);
      setSelectedLayerId(result.layerId);
      drawingPoints.current = [];
      setLiveDrawingPoints([]);
    },
  }), [activeTool, previewSize.width, previewSize.height, cropPreview.imageWidth, cropPreview.imageHeight, toPhotoPoint, drawingColor, brushWidth, recipe.layers]);


  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Pressable accessibilityRole="button" onPress={onClose} hitSlop={12}><Text style={styles.headerAction}>Close</Text></Pressable>
          <Pressable accessibilityRole="button" onPress={resetEdits} hitSlop={10}><Text style={styles.headerAction}>Reset</Text></Pressable>
        </View>
        <View style={styles.brand}><Text style={styles.brandName}>esogram</Text><Text style={styles.brandSub}>MEDIA STUDIO</Text></View>
        <Pressable accessibilityRole="button" style={styles.exportButton} onPress={runExport} disabled={exporting}>
          {exporting ? <ActivityIndicator color="#FFFFFF" size="small" /> : <Text style={styles.exportText}>Export</Text>}
        </Pressable>
      </View>

      <View style={styles.previewWrap} onLayout={({ nativeEvent }) => setPreviewSize({ width: nativeEvent.layout.width, height: nativeEvent.layout.height })}>
        {asset.kind === 'photo' ? (
          <Canvas style={styles.preview}>
            {previewImage && previewSize.width > 0 && previewSize.height > 0 ? (
              <SkiaImage x={0} y={0} width={previewSize.width} height={previewSize.height} image={previewImage} fit="contain">
                <ColorMatrix matrix={previewMatrix} />
              </SkiaImage>
            ) : null}
          </Canvas>
        ) : <VideoView player={videoPlayer} style={styles.preview} contentFit="contain" nativeControls={false} />}
        {asset.kind === 'video' && transitionPreviewOpacity > 0 ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#000000', opacity: transitionPreviewOpacity }]} /> : null}
        {asset.kind === 'photo' && drawingPreview.length > 0 ? (
          <Canvas pointerEvents="none" style={StyleSheet.absoluteFill}>
            {drawingPreview.map(stroke => stroke.tool === 'neon' ? (
              <React.Fragment key={stroke.key}>
                <SkiaPath path={stroke.path} color={stroke.color} style="stroke" strokeWidth={stroke.width * 3.2} strokeCap="round" strokeJoin="round" opacity={stroke.opacity * 0.22} />
                <SkiaPath path={stroke.path} color="#FFFFFF" style="stroke" strokeWidth={Math.max(1, stroke.width * 0.52)} strokeCap="round" strokeJoin="round" opacity={stroke.opacity * 0.92} />
              </React.Fragment>
            ) : (
              <SkiaPath
                key={stroke.key}
                path={stroke.path}
                color={stroke.color}
                style="stroke"
                strokeWidth={stroke.tool === 'eraser' ? stroke.width * 2.5 : stroke.tool === 'marker' ? stroke.width * 2.1 : stroke.width}
                strokeCap="round"
                strokeJoin="round"
                opacity={stroke.opacity}
                blendMode={stroke.tool === 'eraser' ? 'clear' : undefined}
              />
            ))}
          </Canvas>
        ) : null}
        {asset.kind === 'photo' && recipe.cropPreset !== 'original' ? <>
          <View pointerEvents="none" style={[styles.cropMask, { left: 0, right: 0, top: 0, height: cropPreview.top }]} />
          <View pointerEvents="none" style={[styles.cropMask, { left: 0, right: 0, top: cropPreview.top + cropPreview.height, bottom: 0 }]} />
          <View pointerEvents="none" style={[styles.cropMask, { left: 0, top: cropPreview.top, width: cropPreview.left, height: cropPreview.height }]} />
          <View pointerEvents="none" style={[styles.cropMask, { left: cropPreview.left + cropPreview.width, right: 0, top: cropPreview.top, height: cropPreview.height }]} />
          <View pointerEvents="none" style={[styles.cropGuide, { left: cropPreview.left, top: cropPreview.top, width: cropPreview.width, height: cropPreview.height }]} />
        </> : null}
        {asset.kind === 'photo' && activeTool === 'draw' ? <View {...drawingResponder.panHandlers} style={styles.drawingSurface} /> : null}
        {(asset.kind === 'photo' || asset.kind === 'video') && animatedLayers.filter(layer => layer.type !== 'drawing').map(layer => {
          let startX = layer.x;
          let startY = layer.y;
          const pan = PanResponder.create({
            onStartShouldSetPanResponder: () => true,
            onMoveShouldSetPanResponder: () => true,
            onPanResponderGrant: () => {
              startX = layer.x; startY = layer.y;
              setSelectedLayerId(layer.id);
              if (asset.kind === 'video') beginAnimatedLayerDrag(layer.id);
              else setSelectedKeyframeId(null);
            },
            onPanResponderMove: (_, gesture) => {
              if (previewSize.width <= 0 || previewSize.height <= 0) return;
              const x = Math.max(0, Math.min(1, startX + gesture.dx / previewSize.width));
              const y = Math.max(0, Math.min(1, startY + gesture.dy / previewSize.height));
              if (asset.kind === 'video') moveAnimatedLayerDrag(layer.id, x, y);
              else changeLayers(updatePhotoLayer(recipe.layers, layer.id, { x, y }));
            },
            onPanResponderRelease: () => { activeLayerDragRef.current = null; },
            onPanResponderTerminate: () => { activeLayerDragRef.current = null; },
          });
          return (
          <View key={layer.id} {...pan.panHandlers} style={[styles.layerOverlay, {
              left: `${layer.x * 100}%`, top: `${layer.y * 100}%`,
              transform: [{ translateX: -45 }, { translateY: -24 }, { scale: layer.scale }, { rotate: `${layer.rotation}deg` }],
              opacity: layer.opacity,
              borderColor: selectedLayerId === layer.id ? theme.colors.violet : 'transparent',
            }]}>
            {layer.type === 'text' ? (
              <Text style={{ color: layer.color, fontFamily: layer.fontFamily === 'System' ? undefined : layer.fontFamily, fontSize: Math.max(12, layer.fontSize), textAlign: layer.alignment, textShadowColor: '#00000088', textShadowRadius: 4 }}>{layer.text}</Text>
            ) : layer.type === 'sticker' ? (
              <Image source={{ uri: layer.previewUri || layer.uri }} style={{ width: 88, height: 88 }} contentFit="contain" />
            ) : null}
          </View>
        );})}
      </View>

      {asset.kind === 'video' && (
        <View style={styles.timeline}>
          <View style={styles.timelineTop}><Text style={styles.sectionLabel}>TIMELINE · {recipe.videoSegments?.length ?? 1} CLIP{(recipe.videoSegments?.length ?? 1) === 1 ? '' : 'S'}</Text><Text style={styles.duration}>{durationLabel}</Text></View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filmstrip}>
            {(recipe.videoSegments?.length ? recipe.videoSegments : [{ id: 'segment-1', startMs: recipe.trimStartMs, endMs: recipe.trimEndMs, speed: recipe.speed }]).map((segment, index) => (
              <Pressable key={segment.id} onPress={() => setSelectedSegmentId(segment.id)} style={[styles.frame, { minWidth: 76 }, selectedSegmentId === segment.id && styles.frameActive]}>
                <Text style={styles.audioTrackText}>Clip {index + 1}</Text>
                <Text style={styles.infoText}>{((segment.endMs - segment.startMs) / 1000).toFixed(1)}s</Text>
              </Pressable>
            ))}
          </ScrollView>
          <View style={styles.keyframePanel}>
            <View style={styles.keyframeHeader}>
              <Text style={styles.sectionLabel}>ANIMATION · {selectedLayer ? selectedLayer.type.toUpperCase() : 'SELECT A LAYER'}</Text>
              <Pressable accessibilityRole="button" onPress={addLayerKeyframe} style={styles.keyframeAddButton}>
                <Text style={styles.keyframeAddText}>＋ Add Keyframe</Text>
              </Pressable>
            </View>
            <View style={styles.keyframeRuler} onLayout={event => setKeyframeTrackWidth(event.nativeEvent.layout.width)} onTouchStart={event => { const time = Math.max(0, Math.min(1, event.nativeEvent.locationX / Math.max(1, keyframeTrackWidth))) * animationDurationMs; setPlayheadMs(time); seekToOutputTime(time); }} onTouchMove={event => { const time = Math.max(0, Math.min(1, event.nativeEvent.locationX / Math.max(1, keyframeTrackWidth))) * animationDurationMs; setPlayheadMs(time); seekToOutputTime(time); }}>
              <View style={[styles.playheadLine, { left: Math.max(0, Math.min(keyframeTrackWidth, playheadMs / animationDurationMs * keyframeTrackWidth)) }]} />
              {(selectedLayer?.keyframes ?? []).map(frame => {
                const responder = createKeyframeDragResponder(frame);
                return <View key={frame.id} {...responder.panHandlers}
                  style={[styles.keyframeDiamond, { left: Math.max(0, Math.min(keyframeTrackWidth - 12, frame.timeMs / animationDurationMs * keyframeTrackWidth - 6)) },
                    selectedKeyframeId === frame.id && styles.keyframeDiamondActive]}>
                  <Pressable onPress={() => { setSelectedKeyframeId(frame.id); setPlayheadMs(frame.timeMs); if (asset.kind === 'video') seekToOutputTime(frame.timeMs); }}>
                    <Text style={styles.keyframeDiamondGlyph}>◆</Text>
                  </Pressable>
                </View>;
              })}
            </View>
            <View style={styles.keyframeTimeRow}>
              <Text style={styles.infoText}>0:00</Text>
              <Text style={styles.infoText}>Playhead {(playheadMs / 1000).toFixed(2)}s</Text>
              <Text style={styles.infoText}>{(animationDurationMs / 1000).toFixed(1)}s</Text>
            </View>
            {selectedLayer ? <View style={styles.keyframeProperties}>
              <View style={styles.keyframePropertyRow}>
                <Text style={styles.keyframePropertyLabel}>Position X</Text>
                <Pressable onPress={() => patchSelectedKeyframe({ x: Math.max(0, (selectedKeyframe?.x ?? selectedLayer.x) - 0.02) })} style={styles.adjustButton}><Text style={styles.adjustButtonText}>−</Text></Pressable>
                <Text style={styles.keyframeValue}>{((selectedKeyframe?.x ?? selectedLayer.x) * 100).toFixed(0)}%</Text>
                <Pressable onPress={() => patchSelectedKeyframe({ x: Math.min(1, (selectedKeyframe?.x ?? selectedLayer.x) + 0.02) })} style={styles.adjustButton}><Text style={styles.adjustButtonText}>＋</Text></Pressable>
                <Text style={styles.keyframePropertyLabel}>Y</Text>
                <Pressable onPress={() => patchSelectedKeyframe({ y: Math.max(0, (selectedKeyframe?.y ?? selectedLayer.y) - 0.02) })} style={styles.adjustButton}><Text style={styles.adjustButtonText}>−</Text></Pressable>
                <Pressable onPress={() => patchSelectedKeyframe({ y: Math.min(1, (selectedKeyframe?.y ?? selectedLayer.y) + 0.02) })} style={styles.adjustButton}><Text style={styles.adjustButtonText}>＋</Text></Pressable>
              </View>
              <View style={styles.keyframePropertyRow}>
                <Text style={styles.keyframePropertyLabel}>Scale</Text>
                <Pressable onPress={() => patchSelectedKeyframe({ scale: Math.max(0.08, (selectedKeyframe?.scale ?? selectedLayer.scale) - 0.1) })} style={styles.adjustButton}><Text style={styles.adjustButtonText}>−</Text></Pressable>
                <Text style={styles.keyframeValue}>{(selectedKeyframe?.scale ?? selectedLayer.scale).toFixed(1)}×</Text>
                <Pressable onPress={() => patchSelectedKeyframe({ scale: Math.min(12, (selectedKeyframe?.scale ?? selectedLayer.scale) + 0.1) })} style={styles.adjustButton}><Text style={styles.adjustButtonText}>＋</Text></Pressable>
                <Text style={styles.keyframePropertyLabel}>Opacity</Text>
                <Pressable onPress={() => patchSelectedKeyframe({ opacity: Math.max(0, (selectedKeyframe?.opacity ?? selectedLayer.opacity) - 0.1) })} style={styles.adjustButton}><Text style={styles.adjustButtonText}>−</Text></Pressable>
                <Text style={styles.keyframeValue}>{Math.round((selectedKeyframe?.opacity ?? selectedLayer.opacity) * 100)}%</Text>
                <Pressable onPress={() => patchSelectedKeyframe({ opacity: Math.min(1, (selectedKeyframe?.opacity ?? selectedLayer.opacity) + 0.1) })} style={styles.adjustButton}><Text style={styles.adjustButtonText}>＋</Text></Pressable>
              </View>
              <View style={styles.keyframePropertyRow}>
                <Text style={styles.keyframePropertyLabel}>Rotation</Text>
                <Pressable onPress={() => patchSelectedKeyframe({ rotation: (selectedKeyframe?.rotation ?? selectedLayer.rotation) - 5 })} style={styles.adjustButton}><Text style={styles.adjustButtonText}>−</Text></Pressable>
                <Text style={styles.keyframeValue}>{Math.round(selectedKeyframe?.rotation ?? selectedLayer.rotation)}°</Text>
                <Pressable onPress={() => patchSelectedKeyframe({ rotation: (selectedKeyframe?.rotation ?? selectedLayer.rotation) + 5 })} style={styles.adjustButton}><Text style={styles.adjustButtonText}>＋</Text></Pressable>
                <Pressable onPress={() => {
                  const frames = (selectedLayer.keyframes ?? []).filter(frame => frame.id !== selectedKeyframeId);
                  changeLayers(updatePhotoLayer(recipe.layers, selectedLayer.id, { keyframes: frames }));
                  setSelectedKeyframeId(null);
                }} disabled={!selectedKeyframeId} style={styles.deleteButton}><Text style={styles.deleteText}>Delete keyframe</Text></Pressable>
              </View>
              <View style={styles.cropRow}>
                {(['linear', 'ease-in', 'ease-out', 'ease-in-out'] as const).map(easing => <Pressable key={easing} onPress={() => patchSelectedKeyframe({ easing })} style={[styles.cropButton, (selectedKeyframe?.easing ?? 'linear') === easing && styles.cropButtonActive]}><Text style={styles.cropButtonText}>{easing}</Text></Pressable>)}
              </View>
            </View> : <Text style={styles.infoText}>Select a text or sticker on the preview, then add keyframes to animate it.</Text>}
          </View>
          <View style={styles.timelineTracks}>
            <Text style={styles.infoText}>VIDEO</Text>
            <View style={styles.timelineActions}>
              <Pressable accessibilityRole="button" onPress={() => {
                const segments = recipe.videoSegments?.length ? recipe.videoSegments : [{ id: 'segment-1', startMs: recipe.trimStartMs, endMs: recipe.trimEndMs || Math.max(0, asset.durationMs ?? 0), speed: recipe.speed }];
                const selectedIndex = Math.max(0, segments.findIndex(item => item.id === selectedSegmentId));
                const selected = segments[selectedIndex];
                if (!selected || segments.length <= 1) {
                  setExportError('Keep at least one clip in your timeline.');
                  return;
                }
                const next = segments.filter(item => item.id !== selected.id);
                update({ videoSegments: next, clipTransitions: reconcileClipTransitions(recipe.clipTransitions, next) });
                setSelectedSegmentId(next[Math.max(0, selectedIndex - 1)].id);
                setExportError(null);
              }} style={styles.timelineAction}><Text style={styles.timelineActionText}>Delete clip</Text></Pressable>
              <Pressable accessibilityRole="button" onPress={() => {
                const segments = recipe.videoSegments?.length ? recipe.videoSegments : [{ id: 'segment-1', startMs: recipe.trimStartMs, endMs: recipe.trimEndMs || Math.max(0, asset.durationMs ?? 0), speed: recipe.speed }];
                const selected = segments.find(item => item.id === selectedSegmentId) ?? segments[0];
                if (!selected) return;
                const duplicate = { ...selected, id: `clip-${Date.now()}` };
                const index = segments.findIndex(item => item.id === selected.id);
                const next = [...segments];
                next.splice(index + 1, 0, duplicate);
                update({ videoSegments: next });
                setSelectedSegmentId(duplicate.id);
                setExportError(null);
              }} style={styles.timelineAction}><Text style={styles.timelineActionText}>Duplicate</Text></Pressable>
              <Pressable accessibilityRole="button" onPress={() => {
                const segments = recipe.videoSegments?.length ? recipe.videoSegments : [{ id: 'segment-1', startMs: recipe.trimStartMs, endMs: recipe.trimEndMs || Math.max(0, asset.durationMs ?? 0), speed: recipe.speed }];
                const selected = segments.find(item => item.id === selectedSegmentId) ?? segments[0];
                if (selected) update({ videoSegments: segments.map(item => item.id === selected.id ? { ...item, speed: Math.min(4, selected.speed * 2) } : item) });
                setExportError(null);
              }} style={styles.timelineAction}><Text style={styles.timelineActionText}>Faster</Text></Pressable>
              <Pressable accessibilityRole="button" onPress={() => {
                const segments = recipe.videoSegments?.length ? recipe.videoSegments : [{ id: 'segment-1', startMs: recipe.trimStartMs, endMs: recipe.trimEndMs || Math.max(0, asset.durationMs ?? 0), speed: recipe.speed }];
                const selected = segments.find(item => item.id === selectedSegmentId) ?? segments[0];
                if (selected) update({ videoSegments: segments.map(item => item.id === selected.id ? { ...item, speed: Math.max(0.25, selected.speed / 2) } : item) });
                setExportError(null);
              }} style={styles.timelineAction}><Text style={styles.timelineActionText}>Slower</Text></Pressable>
              <Pressable accessibilityRole="button" onPress={() => {
                const segments = recipe.videoSegments?.length ? recipe.videoSegments : [{ id: 'segment-1', startMs: recipe.trimStartMs, endMs: recipe.trimEndMs || Math.max(0, asset.durationMs ?? 0), speed: recipe.speed }];
                const index = segments.findIndex(item => item.id === selectedSegmentId);
                if (index <= 0) return;
                const next = [...segments];
                [next[index - 1], next[index]] = [next[index], next[index - 1]];
                update({ videoSegments: next, clipTransitions: reconcileClipTransitions(recipe.clipTransitions, next) });
                setExportError(null);
              }} style={styles.timelineAction} disabled={(recipe.videoSegments?.length ?? 1) < 2}><Text style={styles.timelineActionText}>Move ←</Text></Pressable>
              <Pressable accessibilityRole="button" onPress={() => {
                const segments = recipe.videoSegments?.length ? recipe.videoSegments : [{ id: 'segment-1', startMs: recipe.trimStartMs, endMs: recipe.trimEndMs || Math.max(0, asset.durationMs ?? 0), speed: recipe.speed }];
                const index = segments.findIndex(item => item.id === selectedSegmentId);
                if (index < 0 || index >= segments.length - 1) return;
                const next = [...segments];
                [next[index], next[index + 1]] = [next[index + 1], next[index]];
                update({ videoSegments: next, clipTransitions: reconcileClipTransitions(recipe.clipTransitions, next) });
                setExportError(null);
              }} style={styles.timelineAction} disabled={(recipe.videoSegments?.length ?? 1) < 2}><Text style={styles.timelineActionText}>Move →</Text></Pressable>
            </View>
            <Pressable accessibilityRole="button" onPress={() => {
              const duration = Math.max(0, asset.durationMs ?? 0);
              const segments = recipe.videoSegments?.length ? recipe.videoSegments : [{ id: 'segment-1', startMs: recipe.trimStartMs, endMs: recipe.trimEndMs || duration, speed: recipe.speed }];
              const selected = segments.find(item => item.id === selectedSegmentId) ?? segments[0];
              const splitAt = selected.startMs + (selected.endMs - selected.startMs) / 2;
              if (splitAt - selected.startMs < 250 || selected.endMs - splitAt < 250) {
                setExportError('Select a clip at least 0.5 seconds long to split.');
                return;
              }
              try {
                const timeline = {
                  version: 1 as const, sourceUri: asset.uri, sourceDurationMs: duration,
                  segments: segments.map(item => ({ id: item.id, sourceStartMs: item.startMs, sourceEndMs: item.endMs, speed: item.speed })),
                  audioTracks: [], muted: recipe.muted, transitions: [],
                };
                const result = splitVideoSegment(timeline, selected.id, splitAt);
                const nextSegments = result.segments.map(item => ({ id: item.id, startMs: item.sourceStartMs, endMs: item.sourceEndMs, speed: item.speed }));
                update({ videoSegments: nextSegments, clipTransitions: reconcileClipTransitions(recipe.clipTransitions, nextSegments, { [selected.id]: `${selected.id}-b` }) });
                setSelectedSegmentId(nextSegments.find(item => item.startMs === selected.startMs)?.id ?? nextSegments[0].id);
                setExportError(null);
              } catch (error) {
                setExportError(error instanceof Error ? error.message : 'Could not split this clip.');
              }
            }} style={styles.splitButton}><Text style={styles.primaryActionText}>✂ Split selected clip</Text></Pressable>
          </View>
          <View style={styles.transitionRow}>
            <Text style={styles.infoText}>AFTER SELECTED CLIP</Text>
            {(() => {
              const segments = recipe.videoSegments?.length ? recipe.videoSegments : [{ id: 'segment-1', startMs: recipe.trimStartMs, endMs: recipe.trimEndMs, speed: recipe.speed }];
              const index = segments.findIndex(item => item.id === selectedSegmentId);
              const canTransition = index >= 0 && index < segments.length - 1;
              const currentTransition = (recipe.clipTransitions ?? []).find(item => item.afterSegmentId === selectedSegmentId);
              const active = Boolean(currentTransition);
              const maxTransitionMs = index >= 0 && index < segments.length - 1
                ? Math.min(2000,
                  (segments[index].endMs - segments[index].startMs) / segments[index].speed,
                  (segments[index + 1].endMs - segments[index + 1].startMs) / segments[index + 1].speed)
                : 0;
              return <><Pressable accessibilityRole="button" disabled={!canTransition || (!active && maxTransitionMs < 100)} onPress={() => {
                const current = recipe.clipTransitions ?? [];
                update({ clipTransitions: active
                  ? current.filter(item => item.afterSegmentId !== selectedSegmentId)
                  : [...current, { afterSegmentId: selectedSegmentId, style: 'fade-black' as const, durationMs: Math.max(100, Math.min(500, maxTransitionMs)) }] });
                setExportError(null);
              }} style={[styles.transitionButton, (!canTransition || active) && styles.cropButtonActive]}>
                <Text style={styles.cropButtonText}>{!canTransition ? 'No next clip' : active ? '✓ Fade · 0.5s (tap to remove)' : '＋ Fade through black · 0.5s'}</Text>
              </Pressable>
            {active && currentTransition ? <View style={styles.cropRow}>
              <Text style={styles.infoText}>Fade duration · {(currentTransition.durationMs / 1000).toFixed(2)}s</Text>
              <Pressable accessibilityRole="button" disabled={currentTransition.durationMs <= 100}
                onPress={() => update({ clipTransitions: (recipe.clipTransitions ?? []).map(item => item.afterSegmentId === selectedSegmentId
                  ? { ...item, durationMs: Math.max(100, item.durationMs - 250) } : item) })}
                style={styles.cropButton}><Text style={styles.cropButtonText}>− 0.25s</Text></Pressable>
              <Pressable accessibilityRole="button" disabled={currentTransition.durationMs >= maxTransitionMs}
                onPress={() => update({ clipTransitions: (recipe.clipTransitions ?? []).map(item => item.afterSegmentId === selectedSegmentId
                  ? { ...item, durationMs: Math.min(maxTransitionMs, item.durationMs + 250) } : item) })}
                style={styles.cropButton}><Text style={styles.cropButtonText}>＋ 0.25s</Text></Pressable>
            </View> : null}
            </>;
            })()}
          </View>
          <Pressable accessibilityRole="button" onPress={chooseMusic} style={styles.audioTrack}><Text style={styles.audioTrackText}>♫  {recipe.musicTrack ? recipe.musicTrack.title + ' · ' + recipe.musicTrack.artist : 'Add music from Esogram'}</Text></Pressable>
        </View>
      )}

      <View style={styles.toolPanel}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.toolRow}>
          {tools.map(tool => (
            <Pressable key={tool.id} accessibilityRole="button" accessibilityState={{ selected: activeTool === tool.id }}
              onPress={() => setActiveTool(tool.id)} style={[styles.tool, activeTool === tool.id && styles.toolActive]}>
              <Text style={[styles.toolGlyph, activeTool === tool.id && styles.toolTextActive]}>{tool.glyph}</Text>
              <Text style={[styles.toolLabel, activeTool === tool.id && styles.toolTextActive]}>{tool.label}</Text>
            </Pressable>
          ))}
        </ScrollView>

        {activeTool === 'trim' && <View style={styles.infoPanel}>
          <Text style={styles.infoText}>Trim points · edits are saved in the project recipe.</Text>
          <View style={styles.adjustControl}><Text style={styles.adjustLabel}>Start · {(recipe.trimStartMs / 1000).toFixed(1)}s</Text>
            <Pressable onPress={() => adjustTrim('start', -500)} style={styles.adjustButton}><Text style={styles.adjustButtonText}>−</Text></Pressable>
            <Pressable onPress={() => adjustTrim('start', 500)} style={styles.adjustButton}><Text style={styles.adjustButtonText}>＋</Text></Pressable>
          </View>
          <View style={styles.adjustControl}><Text style={styles.adjustLabel}>End · {(recipe.trimEndMs / 1000).toFixed(1)}s</Text>
            <Pressable onPress={() => adjustTrim('end', -500)} style={styles.adjustButton}><Text style={styles.adjustButtonText}>−</Text></Pressable>
            <Pressable onPress={() => adjustTrim('end', 500)} style={styles.adjustButton}><Text style={styles.adjustButtonText}>＋</Text></Pressable>
          </View>
          <Text style={styles.infoText}>Selected duration: {Math.max(0, recipe.trimEndMs - recipe.trimStartMs) / 1000}s</Text>
        </View>}
        {activeTool === 'speed' && <View style={styles.infoPanel}>
          <Text style={styles.infoText}>{recipe.videoSegments?.length ? 'Playback speed · selected clip' : 'Playback speed · full clip'}</Text>
          <View style={styles.cropRow}>{[0.25, 0.5, 1, 1.5, 2, 3, 4].map(speed => {
            const segments = recipe.videoSegments;
            const selected = segments?.find(item => item.id === selectedSegmentId);
            const currentSpeed = selected?.speed ?? recipe.speed;
            return <Pressable key={speed} onPress={() => {
              if (segments?.length) {
                update({ videoSegments: segments.map(item => item.id === selectedSegmentId ? { ...item, speed } : item) });
              } else {
                update({ speed });
              }
            }} style={[styles.cropButton, currentSpeed === speed && styles.cropButtonActive]}>
              <Text style={[styles.cropButtonText, currentSpeed === speed && styles.toolTextActive]}>{speed}×</Text>
            </Pressable>;
          })}</View>
          {recipe.videoSegments?.length ? <Text style={styles.infoText}>Choose a clip in the timeline to change its speed. Each clip speed is included in video export.</Text> : null}
          {<View style={styles.cropRow}>
            <Pressable onPress={() => {
              const segments = recipe.videoSegments?.length ? recipe.videoSegments : [{ id: 'segment-1', startMs: recipe.trimStartMs, endMs: recipe.trimEndMs || Math.max(0, asset.durationMs ?? 0), speed: recipe.speed }];
              try {
                const next = applyVideoSpeedRamp(segments, selectedSegmentId, 'in');
                update({ videoSegments: next, clipTransitions: reconcileClipTransitions(recipe.clipTransitions, next, { [selectedSegmentId]: `${selectedSegmentId}-ramp-3` }) });
                setSelectedSegmentId(`${selectedSegmentId}-ramp-1`);
                setExportError(null);
              } catch (error) {
                setExportError(error instanceof Error ? error.message : 'Could not create speed ramp.');
              }
            }} style={styles.cropButton}><Text style={styles.cropButtonText}>Ramp in ↗</Text></Pressable>
            <Pressable onPress={() => {
              const segments = recipe.videoSegments?.length ? recipe.videoSegments : [{ id: 'segment-1', startMs: recipe.trimStartMs, endMs: recipe.trimEndMs || Math.max(0, asset.durationMs ?? 0), speed: recipe.speed }];
              try {
                const next = applyVideoSpeedRamp(segments, selectedSegmentId, 'out');
                update({ videoSegments: next, clipTransitions: reconcileClipTransitions(recipe.clipTransitions, next, { [selectedSegmentId]: `${selectedSegmentId}-ramp-3` }) });
                setSelectedSegmentId(`${selectedSegmentId}-ramp-1`);
                setExportError(null);
              } catch (error) {
                setExportError(error instanceof Error ? error.message : 'Could not create speed ramp.');
              }
            }} style={styles.cropButton}><Text style={styles.cropButtonText}>Ramp out ↘</Text></Pressable>
          </View>}
          <Text style={styles.infoText}>Speed ramps split the selected clip into three exportable stages.</Text>
          <Pressable onPress={() => update({ muted: !recipe.muted })} style={styles.cropButton}><Text style={styles.cropButtonText}>{recipe.muted ? 'Unmute original audio' : 'Mute original audio'}</Text></Pressable>
        </View>}
        {activeTool === 'music' && <View style={styles.infoPanel}>
          <Text style={styles.infoText}>{recipe.musicTrack ? 'Selected: ' + recipe.musicTrack.title + ' · ' + recipe.musicTrack.artist : "Search Esogram's real music catalogue."}</Text>
          <View style={styles.searchRow}>
            <TextInput value={musicQuery} onChangeText={setMusicQuery} placeholder="Search songs or artists" placeholderTextColor={theme.colors.muted} style={[styles.textInput, { flex: 1 }]} returnKeyType="search" onSubmitEditing={() => searchMusicTracks(musicQuery)} />
            <Pressable onPress={() => searchMusicTracks(musicQuery)} style={styles.searchButton}><Text style={styles.primaryActionText}>Search</Text></Pressable>
          </View>
          {musicLoading ? <ActivityIndicator color={theme.colors.violet} /> : <ScrollView style={{ maxHeight: 112 }} keyboardShouldPersistTaps="handled">
            {musicResults.map(track => <View key={track.id} style={[styles.cropRow, { justifyContent: 'space-between', paddingVertical: 6 }]}>
              <Pressable onPress={() => chooseMusicTrack(track)} style={{ flex: 1 }}>
                <Text style={styles.cropButtonText}>{track.title}</Text><Text style={styles.infoText}>{track.artist}</Text>
                <Text style={styles.infoText}>{recipe.musicTrack?.id === track.id ? 'Main soundtrack selected ✓' : 'Tap title to set as soundtrack'}</Text>
              </Pressable>
              <Pressable onPress={() => addVoiceoverTrack(track)} style={styles.cropButton}>
                <Text style={styles.cropButtonText}>＋ Add layer</Text>
              </Pressable>
            </View>)}
          </ScrollView>}
          {recipe.musicTrack ? <>
            <Text style={styles.infoText}>Music trim · {(recipe.musicStartMs / 1000).toFixed(1)}s – {((recipe.musicEndMs > recipe.musicStartMs ? recipe.musicEndMs : recipe.musicTrack.durationMs) / 1000).toFixed(1)}s</Text>
            <View style={styles.adjustControl}><Text style={styles.adjustLabel}>Music start</Text>
              <Pressable onPress={() => adjustMusicTrim('start', -500)} style={styles.adjustButton}><Text style={styles.adjustButtonText}>−</Text></Pressable>
              <Pressable onPress={() => adjustMusicTrim('start', 500)} style={styles.adjustButton}><Text style={styles.adjustButtonText}>＋</Text></Pressable>
            </View>
            <View style={styles.adjustControl}><Text style={styles.adjustLabel}>Music end</Text>
              <Pressable onPress={() => adjustMusicTrim('end', -500)} style={styles.adjustButton}><Text style={styles.adjustButtonText}>−</Text></Pressable>
              <Pressable onPress={() => adjustMusicTrim('end', 500)} style={styles.adjustButton}><Text style={styles.adjustButtonText}>＋</Text></Pressable>
            </View>
            <View style={styles.adjustControl}><Text style={styles.adjustLabel}>Music volume</Text>
              <Pressable onPress={() => update({ musicVolume: Math.max(0, recipe.musicVolume - 0.1) })} style={styles.adjustButton}><Text style={styles.adjustButtonText}>−</Text></Pressable>
              <Text style={styles.adjustValue}>{Math.round(recipe.musicVolume * 100)}%</Text>
              <Pressable onPress={() => update({ musicVolume: Math.min(1, recipe.musicVolume + 0.1) })} style={styles.adjustButton}><Text style={styles.adjustButtonText}>＋</Text></Pressable>
            </View>
            <Pressable onPress={() => update({ musicTrack: null, musicStartMs: 0, musicEndMs: 0, musicVolume: 1 })}><Text style={styles.infoText}>Remove soundtrack</Text></Pressable>
          </> : null}
          {(recipe.audioTracks ?? []).length > 0 ? <>
            <Text style={styles.infoText}>Additional audio layers</Text>
            {(recipe.audioTracks ?? []).map(track => <View key={track.id} style={styles.infoPanel}>
              <Text style={styles.cropButtonText}>{track.id.replace(/^voice-/, 'Voiceover · ')}</Text>
              <View style={styles.adjustControl}>
                <Text style={styles.adjustLabel}>Starts at {(track.startAtMs / 1000).toFixed(1)}s</Text>
                <Pressable onPress={() => updateVoiceover(track.id, { startAtMs: Math.max(0, track.startAtMs - 500) })} style={styles.adjustButton}><Text style={styles.adjustButtonText}>−</Text></Pressable>
                <Pressable onPress={() => updateVoiceover(track.id, { startAtMs: Math.min(Math.max(0, recipe.trimEndMs - recipe.trimStartMs - 500), track.startAtMs + 500) })} style={styles.adjustButton}><Text style={styles.adjustButtonText}>＋</Text></Pressable>
              </View>
              <View style={styles.adjustControl}>
                <Text style={styles.adjustLabel}>Source in · {(track.sourceStartMs / 1000).toFixed(1)}s</Text>
                <Pressable onPress={() => adjustVoiceoverTrim(track.id, 'start', -250)} style={styles.adjustButton}><Text style={styles.adjustButtonText}>−</Text></Pressable>
                <Pressable onPress={() => adjustVoiceoverTrim(track.id, 'start', 250)} style={styles.adjustButton}><Text style={styles.adjustButtonText}>＋</Text></Pressable>
              </View>
              <View style={styles.adjustControl}>
                <Text style={styles.adjustLabel}>Source out · {((track.sourceEndMs ?? track.sourceStartMs + 1000) / 1000).toFixed(1)}s</Text>
                <Pressable onPress={() => adjustVoiceoverTrim(track.id, 'end', -250)} style={styles.adjustButton}><Text style={styles.adjustButtonText}>−</Text></Pressable>
                <Pressable onPress={() => adjustVoiceoverTrim(track.id, 'end', 250)} style={styles.adjustButton}><Text style={styles.adjustButtonText}>＋</Text></Pressable>
              </View>
              <View style={styles.adjustControl}>
                <Text style={styles.adjustLabel}>Volume</Text>
                <Pressable onPress={() => updateVoiceover(track.id, { volume: Math.max(0, track.volume - 0.1) })} style={styles.adjustButton}><Text style={styles.adjustButtonText}>−</Text></Pressable>
                <Text style={styles.adjustValue}>{Math.round(track.volume * 100)}%</Text>
                <Pressable onPress={() => updateVoiceover(track.id, { volume: Math.min(1, track.volume + 0.1) })} style={styles.adjustButton}><Text style={styles.adjustButtonText}>＋</Text></Pressable>
              </View>
              <Pressable onPress={() => update({ audioTracks: (recipe.audioTracks ?? []).filter(item => item.id !== track.id) })}>
                <Text style={styles.infoText}>Remove audio layer</Text>
              </Pressable>
            </View>)}
          </> : null}
          {!searchMusic && onRequestMusic ? <Pressable onPress={chooseMusic} style={styles.primaryAction}><Text style={styles.primaryActionText}>Open Esogram music picker</Text></Pressable> : null}
        </View>}
        {activeTool === 'filters' && <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
            {filters.map(filter => <Pressable key={filter.id} onPress={() => chooseFilter(filter.id)} style={styles.filterChoice}>
              <View style={[styles.filterSwatch, selectedFilter === filter.id && styles.filterSelected]}><View style={styles.filterInner} /></View>
              <Text style={[styles.filterLabel, selectedFilter === filter.id && styles.toolTextActive]}>{filter.label}</Text>
            </Pressable>)}
          </ScrollView>
          <View style={styles.filterIntensity}><Text style={styles.infoText}>Filter intensity</Text>
            <Pressable onPress={() => update({ filterIntensity: Math.max(0, recipe.filterIntensity - 5) })} style={styles.adjustButton}><Text style={styles.adjustButtonText}>−</Text></Pressable>
            <Text style={styles.adjustValue}>{recipe.filterIntensity}%</Text>
            <Pressable onPress={() => update({ filterIntensity: Math.min(100, recipe.filterIntensity + 5) })} style={styles.adjustButton}><Text style={styles.adjustButtonText}>+</Text></Pressable>
          </View>
        </>}
        {activeTool === 'crop' && <View style={styles.infoPanel}>
          <Text style={styles.infoText}>Crop ratio</Text><View style={styles.cropRow}>
            {([['original', 'Original'], ['square', '1:1'], ['portrait', '4:5'], ['story', '9:16']] as [CropPreset, string][]).map(([id, label]) =>
              <Pressable key={id} onPress={() => chooseCrop(id)} style={[styles.cropButton, recipe.cropPreset === id && styles.cropButtonActive]}><Text style={[styles.cropButtonText, recipe.cropPreset === id && styles.toolTextActive]}>{label}</Text></Pressable>)}
          </View><View style={styles.cropRow}>
            <Pressable onPress={() => update({ rotation: ((recipe.rotation + 270) % 360) as 0 | 90 | 180 | 270 })} style={styles.cropButton}><Text style={styles.cropButtonText}>↶ Rotate left</Text></Pressable>
            <Pressable onPress={() => update({ rotation: ((recipe.rotation + 90) % 360) as 0 | 90 | 180 | 270 })} style={styles.cropButton}><Text style={styles.cropButtonText}>↻ Rotate right</Text></Pressable>
          </View></View>}
        {activeTool === 'adjust' && <View style={styles.infoPanel}>
          <Text style={styles.infoText}>Adjustments are rendered into the exported JPEG by Skia.</Text>
          {([['Brightness', 'brightness'], ['Contrast', 'contrast'], ['Saturation', 'saturation']] as const).map(([label, key]) =>
            <View key={key} style={styles.adjustControl}><Text style={styles.adjustLabel}>{label}</Text>
              <Pressable onPress={() => update({ [key]: Math.max(-100, recipe[key] - 5) })} style={styles.adjustButton}><Text style={styles.adjustButtonText}>−</Text></Pressable>
              <Text style={styles.adjustValue}>{recipe[key]}</Text>
              <Pressable onPress={() => update({ [key]: Math.min(100, recipe[key] + 5) })} style={styles.adjustButton}><Text style={styles.adjustButtonText}>+</Text></Pressable>
            </View>)}
        </View>}
        {activeTool === 'text' && <View style={styles.infoPanel}>
          <Text style={styles.infoText}>Write a caption layer, then style it on the canvas.</Text>
          <TextInput value={textValue} onChangeText={setTextValue} placeholder="Type something…" placeholderTextColor={theme.colors.muted} style={styles.textInput} multiline />
          <View style={styles.cropRow}>
            {fonts.map(font => <Pressable key={font} onPress={() => setFontFamily(font)} style={[styles.cropButton, fontFamily === font && styles.cropButtonActive]}><Text style={styles.cropButtonText}>{font}</Text></Pressable>)}
            <Pressable onPress={() => setFontSize(value => Math.min(72, value + 2))} style={styles.adjustButton}><Text style={styles.adjustButtonText}>A+</Text></Pressable>
            <Pressable onPress={() => setFontSize(value => Math.max(12, value - 2))} style={styles.adjustButton}><Text style={styles.adjustButtonText}>A−</Text></Pressable>
          </View>
          <View style={styles.colorRow}>{colors.map(color => <Pressable key={color} onPress={() => setTextColor(color)} style={[styles.colorDot, { backgroundColor: color }, textColor === color && styles.colorSelected]} />)}</View>
          <Pressable onPress={addText} style={styles.primaryAction}><Text style={styles.primaryActionText}>Add text to photo</Text></Pressable>
        </View>}
        {activeTool === 'draw' && <View style={styles.infoPanel}>
          <Text style={styles.infoText}>Draw directly on the image. Strokes remain editable and are included in export.</Text>
          <View style={styles.cropRow}>
            {(['pen', 'marker', 'neon', 'eraser'] as DrawingStroke['tool'][]).map(tool => (
              <Pressable key={tool} onPress={() => setDrawingTool(tool)} style={[styles.cropButton, drawingTool === tool && styles.cropButtonActive]}>
                <Text style={[styles.cropButtonText, drawingTool === tool && styles.toolTextActive]}>{tool[0].toUpperCase() + tool.slice(1)}</Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.colorRow}>{colors.map(color => <Pressable key={color} onPress={() => setDrawingColor(color)} style={[styles.colorDot, { backgroundColor: color }, drawingColor === color && styles.colorSelected]} />)}</View>
          <View style={styles.cropRow}><Pressable onPress={() => setBrushWidth(value => Math.max(2, value - 2))} style={styles.adjustButton}><Text style={styles.adjustButtonText}>−</Text></Pressable><Text style={styles.adjustValue}>Brush {brushWidth}</Text><Pressable onPress={() => setBrushWidth(value => Math.min(40, value + 2))} style={styles.adjustButton}><Text style={styles.adjustButtonText}>＋</Text></Pressable></View>
        </View>}
        {activeTool === 'stickers' && <View style={styles.infoPanel}>
          <Text style={styles.infoText}>Search Esogram's connected GIPHY sticker library.</Text>
          <View style={styles.searchRow}><TextInput value={stickerQuery} onChangeText={setStickerQuery} placeholder="Search stickers" placeholderTextColor={theme.colors.muted} style={[styles.textInput, { flex: 1 }]} returnKeyType="search" onSubmitEditing={() => search(stickerQuery)} />
            <Pressable onPress={() => search(stickerQuery)} style={styles.searchButton}><Text style={styles.primaryActionText}>Search</Text></Pressable>
          </View>
          {stickerLoading ? <ActivityIndicator color={theme.colors.violet} /> : <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.stickerRow}>
            {stickers.map(item => <Pressable key={item.id} onPress={() => addSticker(item)}><Image source={{ uri: item.previewUri || item.uri }} style={styles.stickerThumb} contentFit="contain" /></Pressable>)}
          </ScrollView>}
          {!searchStickers && <Text style={styles.infoText}>Connect the existing GIPHY search adapter to enable live results.</Text>}
        </View>}
        {selectedLayer && <View style={styles.layerActions}>
          <Text style={styles.infoText}>Selected {selectedLayer.type}</Text>
          <Pressable onPress={() => patchSelected({ scale: Math.min(12, selectedLayer.scale + 0.1) })} style={styles.adjustButton}><Text style={styles.adjustButtonText}>＋</Text></Pressable>
          <Pressable onPress={() => patchSelected({ scale: Math.max(0.08, selectedLayer.scale - 0.1) })} style={styles.adjustButton}><Text style={styles.adjustButtonText}>－</Text></Pressable>
          <Pressable onPress={() => patchSelected({ rotation: (selectedLayer.rotation + 15) % 360 })} style={styles.adjustButton}><Text style={styles.adjustButtonText}>↻</Text></Pressable>
          <Pressable onPress={() => { changeLayers(removePhotoLayer(recipe.layers, selectedLayer.id)); setSelectedLayerId(null); }} style={styles.deleteButton}><Text style={styles.deleteText}>Delete</Text></Pressable>
        </View>}
        {activeTool !== 'filters' && activeTool !== 'adjust' && activeTool !== 'crop' && activeTool !== 'text' && activeTool !== 'stickers' && activeTool !== 'trim' && activeTool !== 'speed' && activeTool !== 'music' && <View style={styles.infoPanel}><Text style={styles.infoText}>{toolDescription(activeTool)}</Text></View>}
      </View>
      {exportError ? <Text style={styles.exportError}>{exportError}</Text> : null}
      <View style={styles.footer}><Text style={styles.footerHint}>{mode.toUpperCase()} · {asset.kind.toUpperCase()}</Text><Text style={styles.footerHint}>Edits stay in your draft until exported</Text></View>
    </View>
  );
}

function toolDescription(tool: MediaTool) {
  const descriptions: Record<MediaTool, string> = {
    filters: 'Choose a look for your media.', adjust: 'Fine-tune brightness, contrast and saturation.',
    crop: 'Crop and rotate your photo.', text: 'Add text overlays to your creation.',
    stickers: 'Add stickers and expressive graphics.', draw: 'Draw directly on your photo.', trim: 'Set the in and out points of your clip.',
    split: 'Split a clip into separate timeline segments.', speed: 'Adjust playback speed.',
    music: 'Add a soundtrack and align it to your edit.', effects: 'Add visual effects and transitions.',
  };
  return descriptions[tool];
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.background, paddingTop: 8 },
  header: { height: 58, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  headerAction: { color: theme.colors.text, fontSize: 14 }, brand: { alignItems: 'center' },
  brandName: { color: theme.colors.text, fontSize: 18, fontWeight: '800', letterSpacing: -0.5 },
  brandSub: { color: theme.colors.muted, fontSize: 8, letterSpacing: 2, marginTop: 1 },
  exportButton: { backgroundColor: theme.colors.violet, borderRadius: 18, paddingHorizontal: 17, paddingVertical: 9 },
  exportText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
  previewWrap: { flex: 1, minHeight: 220, marginHorizontal: 12, marginTop: 6, marginBottom: 10, borderRadius: 18, overflow: 'hidden', backgroundColor: '#100D17', alignItems: 'center', justifyContent: 'center' },
  preview: { width: '100%', height: '100%' }, cropGuide: { position: 'absolute', borderWidth: 1.5, borderColor: '#FFFFFFCC', borderRadius: 2, zIndex: 3 }, cropMask: { position: 'absolute', backgroundColor: '#00000088', zIndex: 2 }, drawingSurface: { ...StyleSheet.absoluteFillObject, zIndex: 5 }, layerOverlay: { position: 'absolute', minWidth: 90, minHeight: 48, padding: 5, borderWidth: 1, borderRadius: 5, alignItems: 'center', justifyContent: 'center' },
  duration: { color: theme.colors.muted, fontSize: 11, fontVariant: ['tabular-nums'] },
  timeline: { paddingHorizontal: 16, paddingBottom: 10 },
  keyframePanel: { marginTop: 10, padding: 10, borderRadius: 12, backgroundColor: theme.colors.surface, gap: 7 },
  keyframeHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  keyframeAddButton: { backgroundColor: theme.colors.violet, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7 },
  keyframeAddText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  keyframeRuler: { height: 30, backgroundColor: theme.colors.surfaceRaised, borderRadius: 7, justifyContent: 'center', overflow: 'visible' },
  playheadLine: { position: 'absolute', top: 0, bottom: 0, width: 2, backgroundColor: '#FFFFFF', zIndex: 2 },
  keyframeDiamond: { position: 'absolute', top: 5, width: 18, height: 18, alignItems: 'center', justifyContent: 'center', zIndex: 3 },
  keyframeDiamondActive: { backgroundColor: '#6B4BAA', borderRadius: 4 },
  keyframeDiamondGlyph: { color: '#FFD166', fontSize: 14 },
  keyframeTimeRow: { flexDirection: 'row', justifyContent: 'space-between' },
  keyframeProperties: { gap: 7 }, keyframePropertyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 4 },
  keyframePropertyLabel: { color: theme.colors.muted, fontSize: 10, fontWeight: '700' },
  keyframeValue: { color: theme.colors.text, fontSize: 10, minWidth: 28, textAlign: 'center' },
  timelineTop: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  sectionLabel: { color: theme.colors.muted, fontSize: 10, fontWeight: '700', letterSpacing: 1.4 },
  filmstrip: { flexDirection: 'row', minHeight: 48, borderRadius: 8, overflow: 'hidden', backgroundColor: theme.colors.surfaceRaised, paddingHorizontal: 2 },
  frame: { flex: 1, margin: 2, borderRadius: 4, backgroundColor: '#55445F' }, frameActive: { borderWidth: 2, borderColor: theme.colors.violet, backgroundColor: '#8D5E9F' },
  timelineTracks: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6, gap: 8 },
  splitButton: { backgroundColor: theme.colors.violet, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 7 },
  timelineActions: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  timelineAction: { backgroundColor: theme.colors.surfaceRaised, borderRadius: 7, paddingHorizontal: 8, paddingVertical: 7 },
  timelineActionText: { color: theme.colors.text, fontSize: 10, fontWeight: '600' },
  transitionRow: { marginTop: 8, gap: 6 }, transitionButton: { alignSelf: 'flex-start', borderWidth: 1, borderColor: theme.colors.border, borderRadius: 9, paddingHorizontal: 12, paddingVertical: 8 },
  audioTrack: { marginTop: 6, height: 25, borderRadius: 6, backgroundColor: '#39205B', justifyContent: 'center', paddingHorizontal: 10 },
  audioTrackText: { color: '#D9B9FF', fontSize: 10, fontWeight: '600' },
  toolPanel: { backgroundColor: theme.colors.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingTop: 10, paddingBottom: 8 },
  toolRow: { paddingHorizontal: 10, gap: 8 }, tool: { width: 65, height: 60, borderRadius: 12, alignItems: 'center', justifyContent: 'center', gap: 5 },
  toolActive: { backgroundColor: theme.colors.surfaceRaised }, toolGlyph: { color: theme.colors.text, fontSize: 20, fontWeight: '600' },
  toolLabel: { color: theme.colors.muted, fontSize: 10 }, toolTextActive: { color: '#C69AFF' },
  filterRow: { paddingHorizontal: 14, paddingTop: 12, gap: 14 }, filterChoice: { alignItems: 'center', width: 58, gap: 6 },
  filterSwatch: { width: 48, height: 48, borderRadius: 12, padding: 3, borderWidth: 1, borderColor: theme.colors.border },
  filterSelected: { borderWidth: 2, borderColor: theme.colors.violet }, filterInner: { flex: 1, borderRadius: 8, backgroundColor: '#725B82' },
  filterLabel: { color: theme.colors.muted, fontSize: 10 },
  filterIntensity: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 12, paddingHorizontal: 18, paddingTop: 10 },
  infoPanel: { minHeight: 88, paddingHorizontal: 18, paddingTop: 12, paddingBottom: 8, gap: 8 },
  cropRow: { flexDirection: 'row', gap: 8, marginTop: 4, alignItems: 'center', flexWrap: 'wrap' },
  cropButton: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  cropButtonActive: { borderColor: theme.colors.violet, backgroundColor: theme.colors.surfaceRaised },
  cropButtonText: { color: theme.colors.muted, fontSize: 11, fontWeight: '600' },
  exportError: { color: '#FF8A8A', paddingHorizontal: 18, fontSize: 11 },
  infoText: { color: theme.colors.muted, fontSize: 11 },
  adjustControl: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 34 },
  adjustLabel: { color: theme.colors.text, fontSize: 11, flex: 1 },
  adjustButton: { width: 30, height: 28, borderRadius: 8, backgroundColor: theme.colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  adjustButtonText: { color: theme.colors.text, fontSize: 15, fontWeight: '700' },
  adjustValue: { color: '#C69AFF', fontSize: 11, width: 34, textAlign: 'center', fontVariant: ['tabular-nums'] },
  textInput: { backgroundColor: theme.colors.surfaceRaised, borderRadius: 10, color: theme.colors.text, paddingHorizontal: 12, paddingVertical: 9, minHeight: 40, fontSize: 13 },
  colorRow: { flexDirection: 'row', gap: 12, alignItems: 'center' }, colorDot: { width: 22, height: 22, borderRadius: 11, borderWidth: 1, borderColor: '#777' },
  colorSelected: { borderWidth: 3, borderColor: theme.colors.violet },
  primaryAction: { backgroundColor: theme.colors.violet, borderRadius: 10, paddingVertical: 10, alignItems: 'center' },
  primaryActionText: { color: '#FFFFFF', fontWeight: '700', fontSize: 12 },
  searchRow: { flexDirection: 'row', gap: 8, alignItems: 'center' }, searchButton: { backgroundColor: theme.colors.violet, borderRadius: 10, padding: 12 },
  stickerRow: { gap: 8, paddingVertical: 4 }, stickerThumb: { width: 64, height: 64, borderRadius: 10, backgroundColor: theme.colors.surfaceRaised },
  layerActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 8, paddingHorizontal: 18, paddingVertical: 8 },
  deleteButton: { backgroundColor: '#54252D', paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8 }, deleteText: { color: '#FFB3B9', fontSize: 11 },
  footer: { paddingHorizontal: 18, paddingVertical: 12, flexDirection: 'row', justifyContent: 'space-between' },
  footerHint: { color: theme.colors.muted, fontSize: 9, letterSpacing: 0.3 },
});
