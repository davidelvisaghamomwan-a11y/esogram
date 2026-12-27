const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const ts = require('typescript');

function load(file, imports = {}) {
  const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', js)((id) => imports[id] ?? require(id), module, module.exports);
  return module.exports;
}

const fade = load('lib/media/musicFade.ts');
const unified = load('src/screens/TikTokStyleEditor/unifiedDraft.ts');

test('music fade options normalize and labels stay readable', () => {
  assert.deepEqual([...fade.MUSIC_FADE_OPTIONS], [0, 0.5, 1, 2, 3]);
  assert.equal(fade.normalizeMusicFade(undefined), 0);
  assert.equal(fade.normalizeMusicFade('1'), 0);
  assert.equal(fade.normalizeMusicFade(-2), 0);
  assert.equal(fade.normalizeMusicFade(9), 5);
  assert.equal(fade.normalizeMusicFade(1.24), 1.2);
  assert.equal(fade.musicFadeLabel(0), 'Off');
  assert.equal(fade.musicFadeLabel(0.5), '0.5s');
  assert.equal(fade.musicFadeLabel(3), '3s');
});

test('music fade gain rises at the start, holds in the middle and falls at the end', () => {
  assert.equal(fade.musicFadeGain(0, 10, 2, 2), 0);
  assert.equal(fade.musicFadeGain(1, 10, 2, 2), 0.5);
  assert.equal(fade.musicFadeGain(5, 10, 2, 2), 1);
  assert.equal(fade.musicFadeGain(9, 10, 2, 2), 0.5);
  assert.equal(fade.musicFadeGain(10, 10, 2, 2), 0);
  assert.equal(fade.musicFadeGain(-5, 10, 0, 2), 1);
  assert.equal(fade.musicFadeGain(5, 10, 0, 0), 1);
  // When the fades overlap, the quieter side wins.
  assert.equal(fade.musicFadeGain(2, 4, 4, 4), 0.5);
  assert.equal(fade.musicFadeGain(5, 0, 2, 2), 1);
});

test('editor draft and publish metadata keep music fade values in milliseconds', () => {
  const clip = { id: 'clip-1', type: 'video', uri: 'file:///clip.mp4', sourceDuration: 8, start: 0, end: 8 };
  const draft = unified.buildEditorDraft({
    clip, clips: [clip], currentClip: 0, isMultiClipDrawerOpen: false, rotationDeg: 0, coverTimeMs: 0,
    music: { id: 'track', title: 'Song', artist: 'Artist', startTime: 0 },
    addedVolume: 0.8, originalVolume: 0.5, voiceoverVolume: 0.7,
    musicFadeInMs: 1000, musicFadeOutMs: 2000, duckingEnabled: true, voiceovers: [],
    captionStatus: 'idle', captions: [], texts: [], stickers: [],
    filterId: 'Normal', motionEffectId: 'normal', audience: 'everyone',
    allowComments: true, allowRemix: true, allowDuet: true, saveToDevice: true,
  });
  assert.equal(draft.audio.musicFadeInMs, 1000);
  assert.equal(draft.audio.musicFadeOutMs, 2000);
  const metadata = unified.draftPublishMetadata(draft);
  assert.equal(metadata.audio.music_fade_in_ms, 1000);
  assert.equal(metadata.audio.music_fade_out_ms, 2000);
  const rounded = unified.buildEditorDraft({
    clip, clips: [clip], currentClip: 0, isMultiClipDrawerOpen: false, rotationDeg: 0, coverTimeMs: 0,
    music: null, addedVolume: 0.8, originalVolume: 0.5, voiceoverVolume: 0.7,
    musicFadeInMs: -50, musicFadeOutMs: 1234.6, duckingEnabled: true, voiceovers: [],
    captionStatus: 'idle', captions: [], texts: [], stickers: [],
    filterId: 'Normal', motionEffectId: 'normal', audience: 'everyone',
    allowComments: true, allowRemix: true, allowDuet: true, saveToDevice: true,
  });
  assert.equal(rounded.audio.musicFadeInMs, 0);
  assert.equal(rounded.audio.musicFadeOutMs, 1235);
});

test('editor, draft, export and native mixer wire music fades', () => {
  const editor = fs.readFileSync('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx', 'utf8');
  assert.match(editor, /useState<'list' \| 'volume' \| 'trim' \| 'fade'>\('list'\)/);
  assert.match(editor, /accessibilityLabel="Music fades"/);
  assert.match(editor, /soundView === 'fade' \?/);
  assert.match(editor, /accessibilityLabel=\{`Fade in \$\{musicFadeLabel\(option\)\}`\}/);
  assert.match(editor, /accessibilityLabel=\{`Fade out \$\{musicFadeLabel\(option\)\}`\}/);
  assert.match(editor, /musicFadeGain\(playhead, totalSeconds, musicFadeIn, musicFadeOut\)/);
  assert.match(editor, /musicFadeInMs: Math\.round\(musicFadeIn \* 1000\)/);
  assert.match(editor, /setMusicFadeIn\(normalizeMusicFade\(draft\.musicFadeIn\)\)/);
  const draft = fs.readFileSync('src/screens/TikTokStyleEditor/editorDraft.ts', 'utf8');
  assert.match(draft, /musicFadeIn\?: number/);
  assert.match(draft, /musicFadeOut\?: number/);
  const editorData = fs.readFileSync('src/screens/TikTokStyleEditor/editorData.ts', 'utf8');
  assert.match(editorData, /music_fade_in: state\.musicFadeIn/);
  assert.match(editorData, /music_fade_out: state\.musicFadeOut/);
  const timeline = fs.readFileSync('lib/media/editorTimeline.ts', 'utf8');
  assert.match(timeline, /musicFadeInMs: Math\.round\(timeline\.musicFadeIn \* 1000\)/);
  assert.match(timeline, /musicFadeOutMs: Math\.round\(timeline\.musicFadeOut \* 1000\)/);
  const reel = fs.readFileSync('lib/media/publishReel.ts', 'utf8');
  assert.match(reel, /musicFadeInMs: input\.musicMuted \? 0 : input\.musicFadeInMs/);
  const moduleTs = fs.readFileSync('modules/esogram-audio-mixer/src/index.ts', 'utf8');
  assert.match(moduleTs, /supportsMusicFade/);
  assert.match(moduleTs, /Invalid music fade\./);
  const nativeOptions = fs.readFileSync('modules/esogram-audio-mixer/android/src/main/java/com/esogram/audiomixer/AudioMixOptions.kt', 'utf8');
  assert.match(nativeOptions, /@Field var musicFadeInMs: Double = 0\.0/);
  assert.match(nativeOptions, /@Field var musicFadeOutMs: Double = 0\.0/);
  const native = fs.readFileSync('modules/esogram-audio-mixer/android/src/main/java/com/esogram/audiomixer/AudioMixer.kt', 'utf8');
  assert.match(native, /Invalid music fade/);
  assert.match(native, /audioEffects\(options\.musicVolume, duck, timelineMs, fadeInMs, fadeOutMs, videoDurationMs\)/);
  assert.match(native, /position \/ fadeInMs\.toDouble\(\)/);
  assert.match(native, /\(videoDurationMs - position\) \/ fadeOutMs\.toDouble\(\)/);
  const bridge = fs.readFileSync('modules/esogram-audio-mixer/android/src/main/java/com/esogram/audiomixer/AudioMixerModule.kt', 'utf8');
  assert.match(bridge, /Function\("supportsMusicFade"\) \{ true \}/);
});
