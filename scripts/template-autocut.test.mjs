import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { photoPageAtBeat, readPhotoBeatSchedule } from '../lib/media/photoMusic.ts';
import { analyzeAutoCutSong, arrangeAutoCutVideos, photoBeatPreviewBoundaries, autoCutExportClips, autoCutForClip, autoCutPunchCenters, autoCutPunchStrength, buildAutoCutPlan, buildAutoCutPlanForRange, buildTemplateAutoCutPlan, detectAutoCutBeats } from '../lib/media/autoCut.ts';
import { resolvePlaybackSpeed } from '../lib/media/playbackSpeed.ts';

test('beat detection estimates timing from audio energy and rejects unusable input', () => {
  for (const bpm of [90, 120, 150]) {
    const levels = Array(750).fill(0.002);
    const expected = [];
    for (let time = 400; time < 14500; time += 60000 / bpm) {
      const index = Math.round(time / 20);
      levels[index] = 0.8;
      levels[index + 1] = 0.4;
      expected.push(index * 20);
    }
    const grid = detectAutoCutBeats(levels, 20);
    assert.ok(grid, `${bpm} BPM should produce a grid`);
    assert.ok(Math.abs(grid.bpm - bpm) <= 2, `${grid.bpm} should approximate ${bpm} BPM`);
    for (const time of expected) assert.ok(grid.beatsMs.some((beat) => Math.abs(beat - time) <= 80));
  }
  assert.equal(detectAutoCutBeats(Array(500).fill(0), 20), null);
  const irregular = Array(750).fill(0);
  for (const time of [400, 1040, 2140, 3720, 5520, 8260, 9950, 12400, 13800]) irregular[Math.round(time / 20)] = 0.8;
  assert.equal(detectAutoCutBeats(irregular, 20), null);
  const withSilence = Array(750).fill(0);
  for (let time = 2000; time <= 5500; time += 500) withSilence[time / 20] = 0.8;
  for (let time = 8000; time <= 11500; time += 500) withSilence[time / 20] = 0.8;
  const interrupted = detectAutoCutBeats(withSilence, 20);
  assert.ok(interrupted);
  assert.ok(interrupted.beatsMs.some((time) => time >= 2000 && time <= 5500));
  assert.ok(interrupted.beatsMs.some((time) => time >= 8000 && time <= 11500));
  assert.ok(interrupted.beatsMs.every((time) => time >= 1900 && time <= 11600 && (time <= 5600 || time >= 7900)));
  assert.equal(detectAutoCutBeats(Array(10).fill(1), 20), null);
  assert.equal(detectAutoCutBeats(Array(500).fill(1), 100), null);
  assert.equal(detectAutoCutBeats([NaN, ...Array(500).fill(1)], 20), null);
});

test('multiple video boundaries land on song beats without changing sources or clip edits', () => {
  const clips = [
    { id: 'a', type: 'video', start: 1, end: 9, sourceDuration: 12, effect: { id: 'sparkle' } },
    { id: 'b', type: 'video', start: 0, end: 12, sourceDuration: 12, effect: null },
    { id: 'c', type: 'video', start: 2, end: 10, sourceDuration: 10 },
  ];
  const original = structuredClone(clips);
  const beats = Array.from({ length: 29 }, (_, index) => (index + 1) * 500);
  const speeds = [1, 2, 0.5];
  const result = arrangeAutoCutVideos(clips.map((clip, index) => ({ clip, speed: speeds[index] })), beats, 15000);
  assert.deepEqual(clips, original);
  assert.deepEqual(result.map((clip) => clip.id), ['a', 'b', 'c']);
  assert.equal(result[0].effect, clips[0].effect);
  let cursor = 0;
  result.forEach((clip, index) => {
    assert.equal(clip.start, clips[index].start);
    assert.ok(clip.end <= clips[index].end);
    cursor += (clip.end - clip.start) * 1000 / speeds[index];
    assert.ok(beats.some((beat) => Math.abs(beat - cursor) < 0.01));
  });
  const slowClip = { ...clips[0], end: 1.6 };
  const slowResult = arrangeAutoCutVideos([{ clip: slowClip, speed: 0.25 }], beats, 15000);
  assert.ok(slowResult[0].end - slowResult[0].start >= 0.5);
  assert.throws(() => arrangeAutoCutVideos([{ clip: { ...clips[0], end: 1.2 }, speed: 1 }], beats, 15000), /longer videos/);
  assert.throws(() => arrangeAutoCutVideos([{ clip: clips[0], speed: 1 }, { clip: clips[0], speed: 1 }], beats, 15000), /valid videos/);
  assert.throws(() => arrangeAutoCutVideos([{ clip: { ...clips[0], speedCurve: [] }, speed: 1 }], beats, 15000), /speed curves/);
  assert.throws(() => arrangeAutoCutVideos([{ clip: clips[0], speed: 1 }], [1000, 500], 15000), /cannot be synced/);
});

test('song analysis arranges videos using decoded beats and ignores cancelled results', async () => {
  const clips = [
    { id: 'a', type: 'video', start: 0, end: 8, sourceDuration: 8 },
    { id: 'b', type: 'video', start: 1, end: 9, sourceDuration: 10 },
  ];
  const items = clips.map((clip) => ({ clip, speed: 1 }));
  const levels = Array(500).fill(0.002);
  for (let index = 20; index < levels.length; index += 25) levels[index] = 0.8;
  const calls = [];
  const decode = async (...args) => { calls.push(args); return { intervalMs: 20, levels }; };
  const result = await analyzeAutoCutSong(items, 'file:///song', 2300, 10000, decode);
  assert.deepEqual(calls, [['file:///song', 2300, 10000]]);
  assert.equal(clips[0].end, 8);
  let cursor = 0;
  for (const clip of result.clips) {
    cursor += (clip.end - clip.start) * 1000;
    assert.ok(result.grid.beatsMs.some((beat) => Math.abs(beat - cursor) < 0.01));
  }
  await assert.rejects(analyzeAutoCutSong(items, 'file:///song', 0, 10000, async () => ({ intervalMs: 20, levels: Array(500).fill(0) })), /steady beat/);
  const controller = new AbortController();
  await assert.rejects(analyzeAutoCutSong(items, 'file:///song', 0, 10000, async () => {
    controller.abort();
    return { intervalMs: 20, levels };
  }, controller.signal), /cancelled/);
  assert.equal(clips[1].end, 9);
});

test('beat sync applies analyzed clips only after an unchanged timeline is confirmed', async () => {
  const editor = readFileSync('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx', 'utf8');
  const start = editor.indexOf('  const beatSyncAffectsTimedEdits = useCallback(');
  const end = editor.indexOf('  // Adds an interactive pin', start);
  assert.ok(start >= 0 && end > start);
  const js = ts.transpileModule(`${editor.slice(start, end)}\nreturn { previewBeatSync, applyBeatSync };`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const clips = [{ id: 'a', uri: 'file:///a', type: 'video', start: 0, end: 8, sourceDuration: 8 },
    { id: 'b', uri: 'file:///b', type: 'video', start: 0, end: 8, sourceDuration: 8 }];
  const edited = clips.map((item) => ({ ...item, end: 4 }));
  const state = { clips, speed: 1, autoCutPlan: null, currentClip: 0, texts: [], stickers: [] };
  let captured = 0, closed = false, played = false, error = null, lastSeek = null;
  const context = {
    useCallback: fn => fn, Platform: { OS: 'android' }, music: { id: 'song', trackDuration: 30 },
    beatMusicRef: { current: { id: 'song', trackDuration: 30 } },
    beatTimedEdits: { current: { captions: [], soundCues: [], videoOverlays: [], voiceUri: null, voiceStart: 0, voiceDurationSec: 0 } },
    clipOutputDuration: (clip, speed) => (clip.end - clip.start) / speed, TIMELINE_SOUND_EFFECTS: { pop: { durationMs: 160 } },
    musicWindowRef: { current: { startMs: 2000, durationMs: 15000 } },
    useEditorStore: { getState: () => state, setState: patch => Object.assign(state, patch) },
    editorMusicStreamUrl: () => 'https://example.test/audio', timelineDuration: clips => clips.reduce((sum, clip) => sum + clip.end - clip.start, 0),
    effectiveClipSpeed: () => 1, readAudioEnvelope: async () => ({}),
    analyzeAutoCutSong: async (items, _uri, startMs, durationMs) => {
      assert.equal(startMs, 2000);
      if (items.length === 1) {
        assert.equal(durationMs, 8000);
        return { clips: arrangeAutoCutVideos(items, [2000, 4000, 6000, 7500], durationMs) };
      }
      assert.equal(durationMs, 15000); return { clips: edited };
    },
    autoCutRequest: { current: null }, mountedRef: { current: true }, appActiveRef: { current: true },
    beatPostPreview: { current: false }, setNotice() {},
    previewActive: false, previewKey: 0,
    setBeatPreviewActive: value => { context.previewActive = value; },
    setBeatPreviewKey: update => { context.previewKey = update(context.previewKey); },
    musicSound: { current: { pauseAsync: async () => {} } },
    cancelBeatAnalysis: () => { context.beatCandidate = null; }, beatCandidate: null,
    setBeatCandidate: value => { context.beatCandidate = value; }, setAutoCutPreset() {}, setAutoCutPreviewPlan() {},
    setError: value => { error = value; }, setAutoCutAnalyzing() {},
    captureAutoCutHistory: { current: () => { captured++; } }, setTimelineHistoryStarted() {},
    timelineSeekVersion: { current: 0 }, pendingTimelineSeek: { current: null },
    resumePositionRef: { current: null }, resumeWasPlayingRef: { current: false },
    setAutoCutOpen: value => { closed = !value; }, setPlaying: value => { played = value; },
    setPlaybackCycle() {}, videoRef: { current: { pauseAsync: async () => {}, setStatusAsync: async status => { lastSeek = status; } } },
  };
  const callbacks = new Function('context', `with (context) { ${js} }`)(context);
  await callbacks.previewBeatSync();
  assert.equal(state.clips, clips);
  assert.equal(context.beatCandidate.clips, edited);
  assert.equal(context.previewActive, true);
  assert.equal(context.previewKey, 1);
  callbacks.applyBeatSync();
  assert.equal(state.clips, edited);
  assert.equal(context.previewActive, false);
  assert.equal(state.playhead, 0);
  assert.equal(captured, 1);
  assert.equal(closed && played, true);
  assert.equal(error, null);
  state.clips = clips;
  state.createType = 'post';
  await callbacks.previewBeatSync();
  callbacks.applyBeatSync();
  assert.equal(context.beatPostPreview.current, true);
  assert.equal(state.clips, edited);
  assert.equal(captured, 2);
  context.beatPostPreview.current = false;
  state.createType = 'reel';
  state.clips = clips;
  await callbacks.previewBeatSync();
  state.clips = [...clips];
  callbacks.applyBeatSync();
  assert.match(error, /changed/);
  assert.equal(captured, 2);
  state.clips = clips;
  context.beatTimedEdits.current.videoOverlays = [{ end: 17 }];
  await callbacks.previewBeatSync();
  assert.match(error, /timed edits/);
  assert.equal(context.beatCandidate, null);
  context.beatTimedEdits.current.videoOverlays = [];
  state.texts = [{ start: 1, end: 3 }];
  await callbacks.previewBeatSync();
  assert.ok(context.beatCandidate);
  state.texts = [{ start: 5, end: 6 }];
  callbacks.applyBeatSync();
  assert.match(error, /timed edits/);
  assert.equal(state.clips, clips);
  assert.equal(captured, 2);
  state.texts = [];
  state.clips = [clips[0], { ...clips[1], uri: clips[0].uri }];
  state.currentClip = 1;
  await callbacks.previewBeatSync();
  callbacks.applyBeatSync();
  assert.deepEqual(lastSeek, { positionMillis: 0, shouldPlay: true });
  assert.equal(context.resumePositionRef.current, null);

  state.clips = [clips[0]];
  state.createType = 'post';
  await callbacks.previewBeatSync();
  assert.deepEqual(state.clips, [clips[0]], 'preview does not apply the trim');
  callbacks.applyBeatSync();
  assert.deepEqual(state.clips, [{ ...clips[0], end: 7.5 }]);
  assert.equal(context.beatPostPreview.current, false);
  assert.equal(clips[0].end, 8);

  state.clips = clips;
  state.currentClip = 0;
  state.createType = 'reel';
  let finishAnalysis;
  context.analyzeAutoCutSong = () => new Promise(resolve => { finishAnalysis = resolve; });
  const pending = callbacks.previewBeatSync();
  context.beatMusicRef.current = { id: 'different-song', trackDuration: 30 };
  finishAnalysis({ clips: edited });
  await pending;
  assert.match(error, /sound changed/i);
  assert.equal(context.beatCandidate, null);
  assert.equal(state.clips, clips);
  context.beatMusicRef.current = context.music;
  const pendingTrim = callbacks.previewBeatSync();
  context.musicWindowRef.current.durationMs = 12000;
  finishAnalysis({ clips: edited });
  await pendingTrim;
  assert.match(error, /sound changed/i);
  assert.equal(context.beatCandidate, null);
  assert.equal(state.clips, clips);
});

test('before-Apply beat preview handles seeking, buffering and cancellation', async () => {
  const source = readFileSync('src/screens/TikTokStyleEditor/BeatCutPreview.tsx', 'utf8');
  const start = source.indexOf('  useEffect(() => {\n    if (!clip || !audioReady');
  const end = source.indexOf('\n\n  const onStatus =', start);
  assert.ok(start >= 0 && end > start);
  const js = ts.transpileModule(source.slice(start, end), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const calls = [];
  let cleanup;
  const context = {
    useEffect: fn => { cleanup = fn(); }, clip: { start: 1, end: 5 }, index: 1,
    audioReady: true, videoReady: 1, speed: 2, starts: [0, 3], songStartMs: 2000,
    active: { current: true }, runningIndex: { current: -1 }, advancing: { current: true },
    buffering: { current: false }, audioSyncVersion: { current: 0 }, audioSync: { current: Promise.resolve() },
    effectiveClipSpeed: () => 2, errorHandler: { current: () => { throw new Error('unexpected error'); } },
    player: { current: { setStatusAsync: async value => { calls.push(['video', value]); }, playAsync: async () => { calls.push(['video play']); } } },
    sound: { current: { setPositionAsync: async value => { calls.push(['audio', value]); }, playAsync: async () => { calls.push(['audio play']); } } },
  };
  const run = () => new Function('context', `with (context) { ${js} }`)(context);
  run();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls, [['video', { positionMillis: 1000, shouldPlay: false, rate: 2, shouldCorrectPitch: true }], ['audio', 5000], ['video play'], ['audio play']]);
  assert.equal(context.runningIndex.current, 1);
  cleanup();
  assert.equal(context.runningIndex.current, -1);
  calls.length = 0;
  let finishSeek;
  context.player.current.setStatusAsync = () => new Promise(resolve => { finishSeek = resolve; });
  run();
  cleanup();
  finishSeek();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls, [['audio', 5000]]);

  const statusStart = source.indexOf('  const onStatus =');
  const statusEnd = source.indexOf('\n\n  if (!clip)', statusStart);
  assert.ok(statusStart >= 0 && statusEnd > statusStart);
  const statusJs = ts.transpileModule(`${source.slice(statusStart, statusEnd)}\nreturn onStatus;`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  let next = null;
  calls.length = 0;
  Object.assign(context, { clips: [{}, {}], index: 0, clip: { start: 1, end: 4 }, runningIndex: { current: 0 }, advancing: { current: false },
    setIndex: value => { next = value; }, player: { current: { pauseAsync: async () => {} } },
    sound: { current: { pauseAsync: async () => { calls.push(['pause']); }, setPositionAsync: async value => { calls.push(['seek', value]); }, playAsync: async () => { calls.push(['play']); } } } });
  const onStatus = new Function('context', `with (context) { ${statusJs} }`)(context);
  onStatus({ isLoaded: true, isPlaying: false, isBuffering: true, positionMillis: 3000, didJustFinish: false });
  await context.audioSync.current;
  onStatus({ isLoaded: true, isPlaying: true, isBuffering: false, positionMillis: 3000, didJustFinish: false });
  await context.audioSync.current;
  assert.deepEqual(calls, [['pause'], ['seek', 3000], ['play']]);
  calls.length = 0;
  onStatus({ isLoaded: true, isPlaying: false, isBuffering: true, positionMillis: 3000, didJustFinish: false });
  await context.audioSync.current;
  let finishResync;
  context.sound.current.setPositionAsync = value => { calls.push(['seek', value]); return new Promise(resolve => { finishResync = resolve; }); };
  onStatus({ isLoaded: true, isPlaying: true, isBuffering: false, positionMillis: 3000, didJustFinish: false });
  await new Promise(resolve => setImmediate(resolve));
  onStatus({ isLoaded: true, isPlaying: true, positionMillis: 4000, didJustFinish: false });
  finishResync();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(next, 1);
  assert.equal(calls.some(([name]) => name === 'play'), false);
});

test('template cuts stay within the selected source range and retain playback speed', () => {
  for (const [start, end, rate] of [[4000, 11000, 0.5], [300, 800, 1], [2000, 62000, 1.5]]) {
    const plan = buildTemplateAutoCutPlan(start, end, rate);
    assert.ok(plan);
    assert.equal(plan.maxDurationMs, end - start);
    assert.equal(plan.segments[0].startMs, start);
    assert.equal(plan.segments.at(-1).endMs, end);
    for (const [index, segment] of plan.segments.entries()) {
      assert.equal(segment.playbackRate, rate);
      assert.ok(segment.endMs > segment.startMs);
      if (index) assert.equal(segment.startMs, plan.segments[index - 1].endMs);
    }
  }
  assert.equal(buildTemplateAutoCutPlan(1000, 1000, 1), null);
  assert.equal(buildTemplateAutoCutPlan(NaN, 1000, 1), null);
});

test('existing manual AutoCut keeps its original budget and rate', () => {
  const plan = buildAutoCutPlan('fast_punch', 60000);
  assert.equal(plan.maxDurationMs, 30000);
  assert.equal(plan.segments[0].startMs, 0);
  assert.equal(plan.segments[0].playbackRate, 1.15);
});

test('manual AutoCut stays inside the selected trim, including clips shorter than one second', () => {
  for (const [start, end] of [[8000, 13500], [8500, 9000], [12000, 60000]]) {
    for (const preset of ['beat_15s', 'fast_punch', 'slow_cinematic', 'original']) {
      const plan = buildAutoCutPlanForRange(preset, start, end);
      assert.ok(plan);
      assert.equal(plan.segments[0].startMs, start);
      assert.ok(plan.segments.at(-1).endMs <= end);
      assert.ok(plan.maxDurationMs <= end - start);
      for (const segment of plan.segments) assert.ok(segment.endMs > segment.startMs);
    }
  }
  assert.equal(buildAutoCutPlanForRange('beat_15s', 5000, 5000), null);
  assert.equal(buildAutoCutPlanForRange('beat_15s', NaN, 5000), null);
});

test('applying a preset starts the preview inside the trimmed clip', async () => {
  const editor = readFileSync('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx', 'utf8');
  const start = editor.indexOf('  const applyAutoCut = useCallback(');
  const end = editor.indexOf('\n  const resetAutoCut =', start);
  assert.ok(start >= 0 && end > start);
  const js = ts.transpileModule(`${editor.slice(start, end)}\nreturn applyAutoCut;`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const state = { plan: null, position: null, playing: false, error: null, cycle: 0 };
  const ctx = {
    useCallback: fn => fn, clip: { id: 'clip-a', type: 'video', start: 8, end: 10, sourceDuration: 60 }, buildAutoCutPlanForRange,
    setAutoCutPlan: plan => { state.plan = plan; }, setAutoCutPreset() {}, setAutoCutOpen() {},
    setPlaying: value => { state.playing = value; }, setError: value => { state.error = value; },
    setPlaybackCycle: update => { state.cycle = update(state.cycle); },
    videoRef: { current: { setStatusAsync: async value => { state.position = value.positionMillis; } } },
  };
  const apply = new Function('context', `with (context) { ${js} }`)(ctx);
  apply('beat_15s');
  assert.equal(state.position, 8000);
  assert.equal(state.plan.segments[0].startMs, 8000);
  assert.equal(state.plan.clipId, 'clip-a');
  assert.equal(state.plan.segments.at(-1).endMs, 10000);
  assert.equal(state.playing, true);
  assert.equal(state.cycle, 1);
  apply('original');
  assert.equal(state.plan, null);
  assert.equal(state.position, 8000);
  assert.equal(state.cycle, 2);
  assert.equal(state.error, null);
});

test('selecting a preset previews it without changing the saved edit', () => {
  const editor = readFileSync('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx', 'utf8');
  const start = editor.indexOf('  const previewAutoCut = useCallback(');
  const end = editor.indexOf('\n  const applyAutoCut =', start);
  assert.ok(start >= 0 && end > start);
  const js = ts.transpileModule(`${editor.slice(start, end)}\nreturn previewAutoCut;`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const savedPlan = { presetId: 'slow_cinematic' };
  const state = { savedPlan, preview: null, preset: null, position: null, playing: false, error: null, cycle: 0 };
  const clip = { id: 'clip-a', type: 'video', start: 8, end: 14, sourceDuration: 60 };
  const ctx = {
    useCallback: fn => fn, clip, buildAutoCutPlanForRange,
    setAutoCutPreviewPlan: plan => { state.preview = plan; }, setAutoCutPreset: preset => { state.preset = preset; },
    setPlaying: value => { state.playing = value; }, setError: value => { state.error = value; },
    setPlaybackCycle: update => { state.cycle = update(state.cycle); },
    videoRef: { current: { setStatusAsync: async value => { state.position = value.positionMillis; } } },
  };
  const preview = new Function('context', `with (context) { ${js} }`)(ctx);
  preview('fast_punch');
  assert.equal(state.savedPlan, savedPlan);
  assert.equal(state.preview.presetId, 'fast_punch');
  assert.equal(state.preview.clipId, 'clip-a');
  assert.equal(state.position, 8000);
  assert.equal(state.playing, true);
  assert.equal(state.cycle, 1);
  preview('original');
  assert.equal(state.preview, null);
  assert.equal(state.savedPlan, savedPlan);
  assert.equal(state.cycle, 2);
  clip.speedCurve = [{ time: 0 }];
  preview('fast_punch');
  assert.match(state.error, /speed curve/);
  assert.equal(state.preview, null);
  assert.equal(state.cycle, 2);
});

test('restarting the canvas preview seeks the selected song to its trimmed start', async () => {
  const editor = readFileSync('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx', 'utf8');
  const marker = editor.indexOf('// Start, pause and restart the loaded song with the editor preview.');
  const start = editor.indexOf('  useEffect(() => {', marker);
  const endMarker = '  }, [musicLive, multiTrackOpen, playbackCycle]);';
  const end = editor.indexOf(endMarker, start) + endMarker.length;
  assert.ok(marker >= 0 && start >= 0 && end > start);
  const js = ts.transpileModule(editor.slice(start, end), {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const events = [];
  const sound = { setPositionAsync: async value => { events.push(['seek', value]); }, playAsync: async () => { events.push(['play']); } };
  const ctx = { useEffect: fn => fn(), musicSound: { current: sound }, musicLive: true, musicLiveRef: { current: true },
    soundOpenRef: { current: false }, multiTrackOpen: false, playbackCycle: 1,
    musicWindowRef: { current: { startMs: 2400, durationMs: 15000 } }, useEditorStore: { getState: () => ({ playhead: 8 }) } };
  new Function('context', `with (context) { ${js} }`)(ctx);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(events, [['seek', 2400], ['play']]);
});

test('AutoCut stays on the selected source clip and preserves other clips at export', () => {
  const clips = [
    { id: 'a', type: 'video', start: 9, end: 14, sourceDuration: 30, initialSpeed: 2, editSpeed: 0.5 },
    { id: 'b', type: 'video', start: 1, end: 10, sourceDuration: 20, initialSpeed: 0.5, editSpeed: 1.2 },
  ];
  const plan = { ...buildAutoCutPlanForRange('fast_punch', 8000, 15000), clipId: 'a' };
  const result = autoCutExportClips(clips, plan, 1, 1.5);
  assert.deepEqual([result[0].start, result[0].end], [9, 14]);
  assert.equal(resolvePlaybackSpeed(1.5, result[0].initialSpeed, result[0].editSpeed), 1.15);
  assert.equal(result[1], clips[1]);
  assert.equal(autoCutForClip(plan, 'b'), null);
  assert.equal(autoCutForClip(plan, 'a'), plan);
  assert.deepEqual(autoCutPunchCenters(plan, 9000, 14000, 4000), [4000 + 1500 / 1.15, 4000 + 4000 / 1.15]);
  const legacy = { ...plan, clipId: undefined };
  assert.equal(autoCutForClip(legacy, 'b'), legacy);
  assert.equal(autoCutExportClips(clips, legacy, 1, 1)[0], clips[0]);
});

test('AutoCut refuses missing, incompatible or stale source clips', () => {
  const clip = { id: 'a', type: 'video', start: 0, end: 10, sourceDuration: 10 };
  const plan = { ...buildAutoCutPlanForRange('fast_punch', 0, 10000), clipId: 'a' };
  assert.throws(() => autoCutExportClips([], plan, 0, 1), /missing or duplicated/);
  assert.throws(() => autoCutExportClips([clip, clip], plan, 0, 1), /missing or duplicated/);
  assert.throws(() => autoCutExportClips([{ ...clip, start: 10, end: 11 }], plan, 0, 1), /no longer matches/);
  assert.throws(() => autoCutExportClips([{ ...clip, speedCurve: [{ time: 0 }] }], plan, 0, 1), /speed curve/);
  const segments = plan.segments.map((segment, index) => index === 1 ? { ...segment, startMs: segment.startMs + 1 } : segment);
  assert.throws(() => autoCutExportClips([clip], { ...plan, segments }, 0, 1), /invalid/);
  const mixedRate = plan.segments.map((segment, index) => index === 1 ? { ...segment, playbackRate: 2 } : segment);
  assert.throws(() => autoCutExportClips([clip], { ...plan, segments: mixedRate }, 0, 1), /invalid/);
});

test('AutoCut preview respects the trim and advances to the next clip', () => {
  const editor = readFileSync('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx', 'utf8');
  const start = editor.indexOf('  const onPlaybackStatus = useCallback(');
  const end = editor.indexOf('\n  useEffect(', start);
  assert.ok(start >= 0 && end > start);
  const js = ts.transpileModule(`${editor.slice(start, end)}\nreturn onPlaybackStatus;`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const clips = [
    { id: 'a', uri: 'file:///a', type: 'video', start: 9, end: 14, sourceDuration: 30 },
    { id: 'b', uri: 'file:///b', type: 'video', start: 1, end: 10, sourceDuration: 20 },
  ];
  const plan = { ...buildAutoCutPlanForRange('fast_punch', 8000, 15000), clipId: 'a' };
  const state = { clips, currentClip: 0, autoCutPlan: plan, setCurrentClip(index) { this.currentClip = index; } };
  const seeks = [];
  const statuses = [];
  const context = {
    useCallback: fn => fn, useEditorStore: { getState: () => state }, clips, clip: clips[0], currentClip: 0,
    appActiveRef: { current: false }, timelineSeekInFlight: { current: false }, pendingTimelineSeek: { current: false },
    playingRef: { current: true }, storySelected: false, mixedPost: false, multiTrackOpen: false, autoCutOpen: false, autoCutPreviewPlan: null, speed: 1, trimStart: 9, trimEnd: 14,
    beatPostPreview: { current: false }, resumePositionRef: { current: null }, resumeWasPlayingRef: { current: false },
    setPlaying() {}, setPlaybackCycle() {}, setPlayhead() {}, setVideoStatus() {}, playbackKey: 'sample',
    videoRef: { current: { pauseAsync: async () => {}, setStatusAsync: async status => { statuses.push(status); seeks.push(status.positionMillis); },
      setPositionAsync: async position => { seeks.push(position); } } },
    autoCutForClip, timelineAtSource: (_clips, _index, source) => source, timelineStartOf: () => 0,
    setTimeout() {},
  };
  const callback = () => new Function('context', `with (context) { ${js} }`)(context);
  callback()({ isLoaded: true, isPlaying: true, positionMillis: 8500, durationMillis: 30000 });
  assert.equal(seeks.at(-1), 9000);
  callback()({ isLoaded: true, isPlaying: true, positionMillis: 14000, durationMillis: 30000 });
  assert.equal(state.currentClip, 1);
  assert.equal(seeks.at(-1), 9000, 'the old player must not be asked to seek to the new clip');
  assert.equal(context.resumePositionRef.current, 1);
  assert.equal(context.resumeWasPlayingRef.current, true);
  const parsed = ts.createSourceFile('editor.tsx', editor, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let loadHandler;
  function findLoad(node) {
    if (ts.isJsxAttribute(node) && node.name.getText(parsed) === 'onLoad' && node.initializer &&
        node.initializer.getText(parsed).includes('resumePositionRef') && node.initializer.getText(parsed).includes('mountedRef')) {
      loadHandler = node.initializer.expression.getText(parsed);
    }
    ts.forEachChild(node, findLoad);
  }
  findLoad(parsed);
  assert.ok(loadHandler, 'find the real canvas player load handler');
  const loadJs = ts.transpileModule(`const onLoad = ${loadHandler};\nreturn onLoad;`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  Object.assign(context, { syncWebVideoSettings() {}, markMedia() {}, mediaKey: 'b', mountedRef: { current: true },
    soundOpenRef: { current: false }, musicLiveRef: { current: false }, musicSound: { current: null } });
  context.appActiveRef.current = true;
  const onLoad = new Function('context', `with (context) { ${loadJs} }`)(context);
  onLoad();
  assert.equal(seeks.at(-1), 1000, 'the loaded player seeks to the next clip trim');
  assert.equal(context.resumePositionRef.current, null);
  context.appActiveRef.current = false;
  context.clip = clips[1];
  context.currentClip = 1;
  context.trimStart = 1;
  context.trimEnd = 10;
  const previousSeeks = seeks.length;
  callback()({ isLoaded: true, isPlaying: true, positionMillis: 3000, durationMillis: 20000 });
  assert.equal(seeks.length, previousSeeks);
  context.clip = clips[0];
  context.currentClip = 0;
  context.trimStart = 9;
  context.trimEnd = 14;
  state.currentClip = 0;
  state.autoCutPlan = null;
  context.autoCutOpen = true;
  context.autoCutPreviewPlan = plan;
  callback()({ isLoaded: true, isPlaying: true, positionMillis: 8500, durationMillis: 30000 });
  assert.equal(seeks.at(-1), 9000);
  const previewSeeks = seeks.length;
  context.autoCutOpen = false;
  callback()({ isLoaded: true, isPlaying: true, positionMillis: 8500, durationMillis: 30000 });
  assert.equal(seeks.length, previewSeeks);
  // A same-source canvas player is reused, while the timeline player remounts by clip ID.
  const originalUri = clips[1].uri;
  clips[1].uri = clips[0].uri;
  const beforeSame = seeks.length;
  callback()({ isLoaded: true, isPlaying: true, positionMillis: 14000, durationMillis: 30000 });
  assert.equal(state.currentClip, 1);
  assert.equal(seeks.length, beforeSame + 1);
  assert.equal(seeks.at(-1), 1000);
  assert.equal(context.resumePositionRef.current, null);
  state.currentClip = 0;
  context.multiTrackOpen = true;
  const beforeRemount = seeks.length;
  callback()({ isLoaded: true, isPlaying: true, positionMillis: 14000, durationMillis: 30000 });
  assert.equal(seeks.length, beforeRemount, 'a keyed timeline player must wait for its load');
  assert.equal(context.resumePositionRef.current, 1);
  assert.equal(context.resumeWasPlayingRef.current, true);
  // Pausing during a remount must retain the target but keep the next player paused.
  const toggleStart = editor.indexOf('  const togglePlay = useCallback(');
  const toggleEnd = editor.indexOf('\n  const pauseVideo', toggleStart);
  assert.ok(toggleStart >= 0 && toggleEnd > toggleStart);
  const toggleJs = ts.transpileModule(`${editor.slice(toggleStart, toggleEnd)}\nreturn togglePlay;`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  context.playing = true;
  const pendingPlayer = context.videoRef.current;
  context.videoRef.current = null;
  new Function('context', `with (context) { ${toggleJs} }`)(context)();
  assert.equal(context.resumePositionRef.current, 1);
  assert.equal(context.resumeWasPlayingRef.current, false);
  context.videoRef.current = pendingPlayer;
  context.appActiveRef.current = true;
  onLoad();
  assert.equal(statuses.at(-1).positionMillis, 1000);
  assert.equal(statuses.at(-1).shouldPlay, false);
  context.appActiveRef.current = false;
  context.multiTrackOpen = false;
  clips[1].uri = originalUri;
  state.currentClip = 0;
  context.mixedPost = true;
  context.beatPostPreview.current = true;
  callback()({ isLoaded: true, isPlaying: true, positionMillis: 14000, durationMillis: 30000 });
  assert.equal(state.currentClip, 1);
  assert.equal(context.resumePositionRef.current, 1);
  assert.equal(context.resumeWasPlayingRef.current, true);
  context.clip = clips[1]; context.currentClip = 1; context.trimStart = 1; context.trimEnd = 10;
  callback()({ isLoaded: true, isPlaying: true, positionMillis: 10000, durationMillis: 20000 });
  assert.equal(context.beatPostPreview.current, false);
  assert.equal(context.playingRef.current, false);
  context.playingRef.current = true;
  callback()({ isLoaded: true, isPlaying: true, positionMillis: 10000, durationMillis: 20000 });
  assert.equal(state.currentClip, 1);
  assert.equal(seeks.at(-1), 1000);
  const cancelStart = editor.indexOf('  const cancelBeatPostPreview = useCallback(');
  const cancelEnd = editor.indexOf('\n  const latestDraftRef', cancelStart);
  assert.ok(cancelStart >= 0 && cancelEnd > cancelStart);
  const cancelJs = ts.transpileModule(`${editor.slice(cancelStart, cancelEnd)}\nreturn cancelBeatPostPreview;`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const cancel = new Function('context', `with (context) { ${cancelJs} }`)(context);
  context.beatPostPreview.current = true;
  cancel();
  assert.equal(context.beatPostPreview.current, false);
  assert.equal(context.resumePositionRef.current, null);
  assert.equal(context.resumeWasPlayingRef.current, false);
});

test('punch zoom preview follows cut boundaries at the template playback speed', () => {
  const plan = buildTemplateAutoCutPlan(4000, 11000, 0.5);
  assert.equal(autoCutPunchStrength(plan, 4000, 5000), 1);
  assert.equal(autoCutPunchStrength(plan, 4000, 4920), 0.5);
  assert.equal(autoCutPunchStrength(plan, 4000, 4800), 0);
  assert.equal(autoCutPunchStrength(null, 4000, 5000), 0);
});


test('photo beat preview follows detected beats without changing carousel photos', async () => {
  const photos = [
    { id: 'a', uri: 'file:///a.jpg', type: 'photo' },
    { id: 'b', uri: 'file:///b.jpg', type: 'photo' },
    { id: 'c', uri: 'file:///c.jpg', type: 'photo' },
  ];
  const original = structuredClone(photos);
  const selected = photoBeatPreviewBoundaries([500, 1000, 1500, 2000, 2500, 3000, 3500, 4000, 4500, 5000], 3, 6000);
  assert.deepEqual(selected, [2000, 4000]);
  assert.throws(() => photoBeatPreviewBoundaries([500], 3, 6000), /enough beats/);
  assert.throws(() => photoBeatPreviewBoundaries([1500, 1000], 3, 6000), /longer sound/);
  assert.throws(() => photoBeatPreviewBoundaries([500, 1000], 3, 1400), /longer sound/);

  const text = readFileSync('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx', 'utf8');
  const source = ts.createSourceFile('editor.tsx', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let preview, statusStatements;
  function find(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(source) === 'previewPhotoBeat') preview = node.parent.parent.getText(source);
    if (ts.isBlock(node)) {
      const index = node.statements.findIndex(item => ts.isVariableStatement(item) && item.getText(source).startsWith('const photoPreview = photoBeatPreview.current'));
      if (index >= 0) statusStatements = node.statements.slice(index, index + 2).map(item => item.getText(source)).join('\n');
    }
    ts.forEachChild(node, find);
  }
  find(source);
  assert.ok(preview && statusStatements);
  const js = ts.transpileModule(`${preview}\nreturn previewPhotoBeat;`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const statusJs = ts.transpileModule(`return (status) => { ${statusStatements} };`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const levels = Array(500).fill(0.002);
  for (let index = 20; index < levels.length; index += 25) levels[index] = 0.8;
  let active = false, loading = false, error = null, playerStatus;
  const state = { clips: photos, currentClip: 0, setCurrentClip(index) { this.currentClip = index; } };
  const sound = { setStatusAsync: async value => { assert.equal(ctx.photoBeatPreview.current, null, 'preview starts only after the audio seeks'); playerStatus = value; } };
  const ctx = {
    useCallback: fn => fn, Platform: { OS: 'android' }, music: { id: 'song' }, editorMusicStreamUrl: () => 'file:///song.mp3',
    useEditorStore: { getState: () => state }, musicSound: { current: sound }, musicWindowRef: { current: { startMs: 2000, durationMs: 10000 } },
    musicSoundToken: { current: 9 }, photoBeatRequest: { current: null }, photoBeatPreview: { current: null }, mountedRef: { current: true }, appActiveRef: { current: true },
    setPhotoBeatCandidate: value => { ctx.candidate = value; },
    setPhotoBeatActive: value => { active = value; }, setPhotoBeatLoading: value => { loading = value; }, setPhotoBeatError: value => { error = value; },
    readAudioEnvelope: async () => ({ intervalMs: 20, levels }), detectAutoCutBeats, photoBeatPreviewBoundaries,
  };
  ctx.cancelPhotoBeat = () => { ctx.photoBeatRequest.current?.abort(); ctx.photoBeatRequest.current = null; ctx.photoBeatPreview.current = null; active = false; loading = false; };
  const run = new Function('context', `with (context) { ${js} }`)(ctx);
  await run();
  assert.equal(error, null);
  assert.equal(loading, false);
  assert.equal(active, true);
  assert.deepEqual(playerStatus, { positionMillis: 2000, shouldPlay: true });
  assert.deepEqual(photos, original);
  const boundaries = ctx.photoBeatPreview.current.boundaries;
  assert.equal(ctx.candidate.audioId, 'song');
  const published = JSON.parse(JSON.stringify({ photo_beat_ms: ctx.candidate.boundaries }));
  const schedule = readPhotoBeatSchedule(published.photo_beat_ms, photos.length, 10);
  assert.ok(schedule);
  assert.equal(photoPageAtBeat(schedule, boundaries[0] - 1), 0);
  assert.equal(photoPageAtBeat(schedule, boundaries[0]), 1);
  assert.equal(photoPageAtBeat(schedule, boundaries[1]), 2);
  assert.equal(readPhotoBeatSchedule(published.photo_beat_ms, 2, 10), undefined);
  assert.equal(readPhotoBeatSchedule([500, 10000], 3, 10), undefined);
  const update = new Function('context', `with (context) { const token = 9; ${statusJs} }`)(ctx);
  update({ isPlaying: true, positionMillis: 2000 + boundaries[0], didJustFinish: false });
  assert.equal(state.currentClip, 1);
  update({ isPlaying: true, positionMillis: 2000 + boundaries[1], didJustFinish: false });
  assert.equal(state.currentClip, 2);
  update({ isPlaying: false, positionMillis: 12000, didJustFinish: true });
  assert.equal(active, false);
  assert.deepEqual(photos, original);

  let resolve;
  ctx.readAudioEnvelope = () => new Promise(done => { resolve = done; });
  const pending = run();
  ctx.cancelPhotoBeat();
  resolve({ intervalMs: 20, levels });
  await pending;
  assert.equal(ctx.photoBeatPreview.current, null, 'cancelled analysis must not start playback');

  ctx.readAudioEnvelope = () => new Promise(done => { resolve = done; });
  const changed = run();
  ctx.musicSound.current = { setStatusAsync: async () => { throw Error('must not play'); } };
  resolve({ intervalMs: 20, levels });
  await changed;
  assert.match(error, /changed/);
  assert.equal(ctx.photoBeatPreview.current, null);
  ctx.musicSound.current = sound;
  ctx.readAudioEnvelope = async () => ({ intervalMs: 20, levels });
  await run();
  state.clips = photos.map((photo, index) => index === 1 ? { ...photo, uri: 'file:///new.jpg' } : photo);
  update({ isPlaying: true, positionMillis: 2500, didJustFinish: false });
  assert.equal(active, false, 'replacing a photo stops the active preview');

  let option;
  function findOption(node) {
    if (ts.isJsxAttribute(node) && node.name.getText(source) === 'photoBeat') option = node.initializer.expression.getText(source);
    ts.forEachChild(node, findOption);
  }
  findOption(source);
  assert.ok(option);
  const optionJs = ts.transpileModule(`return (${option});`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const choose = new Function('photoMode', 'storySelected', 'clips', 'photoBeatActive', 'photoBeatLoading', 'photoBeatError', 'previewPhotoBeat', 'cancelPhotoBeat', optionJs);
  assert.equal(choose(true, true, photos, false, false, null, run, ctx.cancelPhotoBeat), undefined, 'Story keeps its own photo duration');
  assert.equal(choose(true, false, [photos[0]], false, false, null, run, ctx.cancelPhotoBeat), undefined, 'a single photo has no transitions');
  assert.equal(choose(true, false, photos, false, false, null, run, ctx.cancelPhotoBeat).onPreview, run);
});
