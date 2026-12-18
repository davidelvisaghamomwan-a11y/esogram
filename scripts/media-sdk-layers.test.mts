import assert from 'node:assert/strict';
import { addVideoAudioTrack, applyVideoSpeedRamp, buildVideoTimelinePlan, createVideoTimeline, createVideoTimelineFromRecipe, removeVideoAudioTrack, reconcileClipTransitions, splitVideoSegment } from '../modules/esogram-media-sdk/src/video-timeline.ts';
import { createDefaultRecipe } from '../modules/esogram-media-sdk/src/types.ts';
import {
  addPhotoLayer, appendDrawingStroke, createDefaultTransform, moveLayerBy, normalizeDegrees,
  removePhotoLayer, reorderPhotoLayer, rotateLayerBy, scaleLayerBy, updatePhotoLayer,
  type DrawingStroke, type TextLayer,
} from '../modules/esogram-media-sdk/src/layers.ts';

let checks = 0;
const equal = (actual: unknown, expected: unknown, message: string) => {
  assert.deepEqual(actual, expected, message);
  checks += 1;
};
const ok = (value: unknown, message: string) => {
  assert.ok(value, message);
  checks += 1;
};
const layer = (id: string, x = 0.5): TextLayer => ({
  id, type: 'text', text: id, fontFamily: 'sans-serif', fontSize: 32,
  color: '#FFFFFF', alignment: 'center', ...createDefaultTransform(), x,
});

const initial = addPhotoLayer([], layer('one'));
const updated = updatePhotoLayer(initial, 'one', { text: 'Updated' });
equal(initial[0].text, 'one', 'updates do not mutate the source array');
equal(updated[0].text, 'Updated', 'updates change the selected layer');
equal(removePhotoLayer(updated, 'one'), [], 'remove deletes the requested layer');

const ordered = reorderPhotoLayer([layer('a'), layer('b'), layer('c')], 'a', 2);
equal(ordered.map(item => item.id), ['b', 'c', 'a'], 'reorder preserves layer order');
const moved = moveLayerBy(createDefaultTransform(), 100, -50, 200, 100);
equal([moved.x, moved.y], [1, 0], 'drag positions are normalized and clamped');
equal(scaleLayerBy(createDefaultTransform(), 2).scale, 2, 'pinch scale is applied');
equal(scaleLayerBy(createDefaultTransform(), 0).scale, 0.08, 'scale has a safe minimum');
equal(rotateLayerBy(createDefaultTransform(), -90).rotation, 270, 'rotation wraps into positive degrees');
equal(normalizeDegrees(810), 90, 'degree normalization handles multiple turns');

const stroke = (id: string, tool: DrawingStroke['tool']): DrawingStroke => ({
  id, points: [{ x: 0.1, y: 0.2 }, { x: 0.3, y: 0.4 }],
  color: '#FFFFFF', width: 8, opacity: 1, tool,
});
const firstDrawing = appendDrawingStroke([], stroke('ink-1', 'pen'));
const secondDrawing = appendDrawingStroke(firstDrawing.layers, stroke('erase-1', 'eraser'));
equal(secondDrawing.layers.length, 1, 'strokes share one drawing layer');
equal(secondDrawing.layers[0].type, 'drawing', 'drawing layer is created on first stroke');
if (secondDrawing.layers[0].type === 'drawing') {
  equal(secondDrawing.layers[0].strokes.map(item => item.tool), ['pen', 'eraser'], 'eraser order is preserved after ink');
}
equal(secondDrawing.layerId, firstDrawing.layerId, 'appending a stroke keeps the shared layer identity');
ok(true, 'creative layer helpers loaded');


let timeline = createVideoTimeline('file:///clip.mp4', 12000);
timeline = splitVideoSegment(timeline, 'segment-1', 5000);
equal(timeline.segments.map(segment => [segment.sourceStartMs, segment.sourceEndMs]), [[0, 5000], [5000, 12000]], 'split keeps adjacent source ranges without gaps');
timeline = { ...timeline, segments: timeline.segments.map((segment, index) => ({ ...segment, speed: index === 0 ? 2 : 1 })) };
const rampIn = applyVideoSpeedRamp([{ id: 'ramp-source', startMs: 0, endMs: 9000, speed: 1 }], 'ramp-source', 'in');
equal(rampIn.map(item => [item.startMs, item.endMs, item.speed]), [[0, 3000, 0.5], [3000, 6000, 1], [6000, 9000, 2]], 'ramp-in creates three contiguous accelerating stages');
const rampOut = applyVideoSpeedRamp([{ id: 'ramp-source', startMs: 0, endMs: 9000, speed: 1 }], 'ramp-source', 'out');
equal(rampOut.map(item => item.speed), [2, 1, 0.5], 'ramp-out creates three contiguous decelerating stages');
let rejectedShortRamp = false;
try { applyVideoSpeedRamp([{ id: 'short', startMs: 0, endMs: 700, speed: 1 }], 'short', 'in'); } catch { rejectedShortRamp = true; }
ok(rejectedShortRamp, 'speed ramps reject clips that are too short');
const transitionAnchors = [{ afterSegmentId: 'clip-a', style: 'fade-black' as const, durationMs: 500 }];
const splitSegments = [
  { id: 'clip-a-a', startMs: 0, endMs: 2500, speed: 1 },
  { id: 'clip-a-b', startMs: 2500, endMs: 5000, speed: 1 },
  { id: 'clip-b', startMs: 5000, endMs: 9000, speed: 1 },
];
equal(reconcileClipTransitions(transitionAnchors, splitSegments, { 'clip-a': 'clip-a-b' }).map(item => item.afterSegmentId),
  ['clip-a-b'], 'splitting a clip moves its outgoing transition to the right-hand piece');
const rampSegments = applyVideoSpeedRamp([{ id: 'clip-a', startMs: 0, endMs: 3000, speed: 1 },
  { id: 'clip-b', startMs: 3000, endMs: 6000, speed: 1 }], 'clip-a', 'in');
equal(reconcileClipTransitions(transitionAnchors, rampSegments, { 'clip-a': 'clip-a-ramp-3' }).map(item => item.afterSegmentId),
  ['clip-a-ramp-3'], 'speed ramp moves the outgoing transition to its final stage');
equal(reconcileClipTransitions(transitionAnchors, [{ id: 'clip-b', startMs: 0, endMs: 4000, speed: 1 }]), [],
  'deleting the transition anchor removes the orphan transition');
equal(reconcileClipTransitions([{ ...transitionAnchors[0], afterSegmentId: 'clip-b' }],
  [{ id: 'clip-a', startMs: 0, endMs: 2000, speed: 1 }, { id: 'clip-b', startMs: 2000, endMs: 4000, speed: 1 }]), [],
  'moving the transition anchor to the final clip removes the invalid transition');
const videoAsset = { uri: 'file:///camera.mp4', kind: 'video' as const, durationMs: 12000 };
const transitionRecipe = {
  ...createDefaultRecipe(videoAsset, 'reel'),
  trimStartMs: 0, trimEndMs: 12000,
  videoSegments: [
    { id: 'transition-a', startMs: 0, endMs: 5000, speed: 1 },
    { id: 'transition-b', startMs: 5000, endMs: 12000, speed: 1 },
  ],
  clipTransitions: [{ afterSegmentId: 'transition-a', style: 'fade-black' as const, durationMs: 500 }],
};
const transitionPlan = buildVideoTimelinePlan(createVideoTimelineFromRecipe(videoAsset, transitionRecipe));
equal(transitionPlan.transitions, [{ atMs: 5000, durationMs: 500, style: 'fade-black' }], 'fade transition is placed at the edited clip boundary');
let rejectedLastClipTransition = false;
try {
  buildVideoTimelinePlan(createVideoTimelineFromRecipe(videoAsset, { ...transitionRecipe,
    clipTransitions: [{ afterSegmentId: 'transition-b', style: 'fade-black', durationMs: 500 }] }));
} catch { rejectedLastClipTransition = true; }
ok(rejectedLastClipTransition, 'transitions cannot be attached after the final clip');
let rejectedLongTransition = false;
try {
  buildVideoTimelinePlan(createVideoTimelineFromRecipe(videoAsset, { ...transitionRecipe,
    clipTransitions: [{ afterSegmentId: 'transition-a', style: 'fade-black', durationMs: 6000 }] }));
} catch { rejectedLongTransition = true; }
ok(rejectedLongTransition, 'transition duration cannot exceed either adjacent clip');
const plan = buildVideoTimelinePlan(timeline);
equal(plan.outputDurationMs, 9500, 'timeline output duration accounts for per-segment speed');
equal(plan.sourceUri, 'file:///clip.mp4', 'render plan retains the original source URI');
const repeatedSplit = splitVideoSegment(timeline, 'segment-1-a', 2500);
ok(new Set(repeatedSplit.segments.map(item => item.id)).size === repeatedSplit.segments.length, 'repeated splits keep segment IDs unique');
const recipe = { ...createDefaultRecipe(videoAsset, 'reel'), trimStartMs: 1000, trimEndMs: 9000, speed: 2, muted: true,
  musicStartMs: 3000, musicEndMs: 11000, musicVolume: 0.65,
  musicTrack: { id: 'licensed-track-1', title: 'Track', artist: 'Artist', uri: 'file:///music.m4a', durationMs: 30000 } };
const recipeWithVoiceover = {
  ...recipe,
  audioTracks: [{ id: 'voiceover-1', uri: 'file:///voice.m4a', startAtMs: 1250,
    sourceStartMs: 500, sourceEndMs: 6500, volume: 0.8, loop: false }],
};
const multiTrackTimeline = createVideoTimelineFromRecipe(videoAsset, recipeWithVoiceover);
const multiTrackPlan = buildVideoTimelinePlan(multiTrackTimeline);
equal(multiTrackPlan.audioTracks.length, 2, 'recipe converts soundtrack and voiceover into independent tracks');
equal([multiTrackPlan.audioTracks[1].startAtMs, multiTrackPlan.audioTracks[1].sourceStartMs,
  multiTrackPlan.audioTracks[1].sourceEndMs, multiTrackPlan.audioTracks[1].volume],
  [1250, 500, 6500, 0.8], 'voiceover placement, source trim and volume are retained');
let rejectedInvalidTrackPlacement = false;
try {
  createVideoTimelineFromRecipe(videoAsset, { ...recipe, audioTracks: [{
    id: 'late-track', uri: 'file:///late.m4a', startAtMs: -1,
    sourceStartMs: 0, sourceEndMs: 1000, volume: 1, loop: false,
  }] });
} catch { rejectedInvalidTrackPlacement = true; }
ok(rejectedInvalidTrackPlacement, 'negative audio track placement is rejected');
const recipeTimeline = createVideoTimelineFromRecipe(videoAsset, recipe);
const recipePlan = buildVideoTimelinePlan(recipeTimeline);
equal(recipePlan.outputDurationMs, 4000, 'recipe trim and speed produce the expected output duration');
equal(recipePlan.muted, true, 'recipe preserves original audio mute setting');
equal(recipePlan.audioTracks[0].uri, 'file:///music.m4a', 'selected soundtrack becomes a timeline audio track');
equal([recipePlan.audioTracks[0].sourceStartMs, recipePlan.audioTracks[0].sourceEndMs, recipePlan.audioTracks[0].volume], [3000, 11000, 0.65], 'music trim and volume are retained in the timeline plan');
let rejectedInvalidMusicTrim = false;
try {
  createVideoTimelineFromRecipe(videoAsset, { ...recipe, musicEndMs: 31000 });
} catch { rejectedInvalidMusicTrim = true; }
ok(rejectedInvalidMusicTrim, 'music trim cannot extend beyond the selected audio file');
let rejectedInvalidMusicVolume = false;
try {
  createVideoTimelineFromRecipe(videoAsset, { ...recipe, musicVolume: 1.5 });
} catch { rejectedInvalidMusicVolume = true; }
ok(rejectedInvalidMusicVolume, 'music volume outside the supported range is rejected');

const withVoice = addVideoAudioTrack(recipeTimeline, { id: 'voice', uri: 'file:///voice.m4a', startAtMs: 500, sourceStartMs: 0, volume: 0.8, loop: false });
equal(withVoice.audioTracks.length, 2, 'timeline supports multiple separately mixed audio tracks');
equal(removeVideoAudioTrack(withVoice, 'voice').audioTracks.length, 1, 'timeline can remove a selected audio track');
let rejectedDuplicateAudioId = false;
try {
  buildVideoTimelinePlan({ ...withVoice, audioTracks: [...withVoice.audioTracks, { ...withVoice.audioTracks[0] }] });
} catch { rejectedDuplicateAudioId = true; }
ok(rejectedDuplicateAudioId, 'duplicate audio track IDs are rejected before export');
let rejectedInvalidTrim = false;
try {
  buildVideoTimelinePlan({ ...timeline, segments: [{ id: 'bad', sourceStartMs: -1, sourceEndMs: 2000, speed: 1 }] });
} catch { rejectedInvalidTrim = true; }
ok(rejectedInvalidTrim, 'invalid source trim boundaries are rejected');
let rejectedInvalidSpeed = false;
try {
  buildVideoTimelinePlan({ ...timeline, segments: [{ id: 'bad-speed', sourceStartMs: 0, sourceEndMs: 1000, speed: 8 }] });
} catch { rejectedInvalidSpeed = true; }
ok(rejectedInvalidSpeed, 'unsupported playback speeds are rejected');

console.log(`Esogram Media SDK checks passed: ${checks}`);
