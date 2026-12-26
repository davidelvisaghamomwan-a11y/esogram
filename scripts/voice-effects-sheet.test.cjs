const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const ts = require('typescript');

function fixture(platform, nativePreview = false) {
  const slots = [];
  let cursor = 0, playerProps, nativeProps, previewProps, closed = 0;
  const recorded = [];
  const contextInstances = [];
  const player = { currentTime: 0, paused: true, play: async () => { player.paused = false; playerProps.onPlay(); },
    pause: () => { player.paused = true; playerProps.onPause(); } };
  const nativePlayer = { positions: [], pauses: 0, status: [],
    async setPositionAsync(position) { this.positions.push(position); },
    async setStatusAsync(status) { this.status.push(status); }, async pauseAsync() { this.pauses++; } };
  const react = {
    useState(initial) { const index = cursor++; if (!(index in slots)) slots[index] = initial;
      return [slots[index], (value) => { slots[index] = typeof value === 'function' ? value(slots[index]) : value; }]; },
    useRef(initial) { const index = cursor++; return slots[index] ??= { current: initial }; },
    useEffect() {},
    createElement(type, props) { if (type === 'video') { playerProps = props; props.ref.current = player; } return { type, props }; },
  };
  const jsx = (type, props) => { if (type === 'Video') { nativeProps = props; props.ref.current = nativePlayer; }
    if (type === 'NativePreview') previewProps = props;
    return { type, props }; };
  const colors = new Proxy({}, { get: () => '#111111' });
  const imports = {
    '@expo/vector-icons': { Ionicons: 'Ionicons' }, 'expo-av': { Video: 'Video', ResizeMode: { CONTAIN: 'contain' } },
    '@esogram/audio-mixer': { getVoiceFilterPreviewView: () => nativePreview ? 'NativePreview' : null },
    react, 'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': { Modal: 'Modal', Platform: { OS: platform }, ScrollView: 'ScrollView', Text: 'Text', View: 'View',
      useWindowDimensions: () => ({ height: 800 }), StyleSheet: { create: (value) => value, absoluteFill: {}, absoluteFillObject: {} } },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
    '@/components/SmartPressable': { SmartPressable: 'Pressable' }, '@/components/create/editor/CustomSlider': { CustomSlider: 'Slider' },
    '@/lib/layout': { TOUCH_TARGET: 48 }, '@/lib/theme': { editorChromeColors: colors, editorEffectColors: colors },
    './voiceEffectAudition': { connectVoiceEffect: () => () => {} },
  };
  function AudioContext() { contextInstances.push(this); this.createMediaElementSource = () => ({}); this.resume = async () => {}; this.close = async () => {}; }
  const code = ts.transpileModule(fs.readFileSync('src/screens/TikTokStyleEditor/VoiceEffectsSheet.tsx', 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', 'AudioContext', 'window', code)(
    (name) => { if (!(name in imports)) throw Error(name); return imports[name]; }, module, module.exports, AudioContext,
    { location: { href: 'https://example.test/editor', origin: 'https://example.test' } });
  const clip = { id: 'a', uri: platform === 'web' ? 'https://example.test/a.mp4' : 'file:///a.mp4', type: 'video', start: 2, end: 6, sourceDuration: 10 };
  function render() { cursor = 0; return module.exports.VoiceEffectsSheet({ clip, onClose: () => closed++, onRecord: (position) => recorded.push(position), onSave: () => true }); }
  function find(tree, match) {
    if (!tree || typeof tree !== 'object') return undefined;
    if (match(tree)) return tree;
    const children = tree.props?.children;
    for (const child of Array.isArray(children) ? children.flat(Infinity) : [children]) {
      const result = find(child, match); if (result) return result;
    }
  }
  return { render, player, nativePlayer, contexts: contextInstances, getNativeProps: () => nativeProps, getPlayerProps: () => playerProps, getPreviewProps: () => previewProps,
    button: (tree, label) => { const node = find(tree, (item) => item.props?.accessibilityLabel === label); assert.ok(node, label); return node; },
    slider: (tree) => { const node = find(tree, (item) => item.type === 'Slider'); assert.ok(node); return node; },
    get closed() { return closed; }, recorded };
}
const flush = () => new Promise((resolve) => setImmediate(resolve));

test('preview plays and pauses, and seeking stays inside the trimmed clip', async () => {
  const f = fixture('web'); let tree = f.render();
  f.getPlayerProps().onLoadedMetadata(); assert.equal(f.player.currentTime, 2);
  f.button(tree, 'Play preview').props.onPress(); await flush(); tree = f.render();
  assert.equal(f.player.paused, false);
  f.button(tree, 'Pause preview').props.onPress(); await flush(); tree = f.render();
  assert.equal(f.player.paused, true);
  f.slider(tree).props.onChangeEnd(8); await flush(); assert.equal(f.player.currentTime, 6);
  f.slider(tree).props.onChangeEnd(-2); await flush(); assert.equal(f.player.currentTime, 2);
  f.button(tree, 'Cancel voice effects').props.onPress(); assert.equal(f.closed, 1);
});

test('an audition can be saved, but a voiceover cannot be recorded until cleared', async () => {
  const f = fixture('web'); let tree = f.render();
  f.button(tree, 'Echo').props.onPress(); await flush(); tree = f.render();
  assert.equal(f.button(tree, 'Echo').props.accessibilityState.selected, true);
  assert.equal(f.button(tree, 'Save voice effects').props.disabled, false);
  assert.equal(f.button(tree, 'Record voiceover').props.disabled, true);
  f.button(tree, 'Clear voice effect').props.onPress(); await flush(); tree = f.render();
  assert.equal(f.button(tree, 'Save voice effects').props.disabled, false);
  assert.equal(f.button(tree, 'Record voiceover').props.disabled, false);
  f.slider(tree).props.onChangeEnd(4.5); await flush(); tree = f.render();
  f.button(tree, 'Record voiceover').props.onPress(); assert.deepEqual(f.recorded, [4.5]);
  f.button(tree, 'Save voice effects').props.onPress(); assert.equal(f.closed, 1);
});

test('Vibrato can be auditioned, saved, and cleared in the video editor', async () => {
  const f = fixture('web'); let tree = f.render();
  assert.equal(f.button(tree, 'Vibrato').props.disabled, false);
  f.button(tree, 'Vibrato').props.onPress(); await flush(); tree = f.render();
  assert.equal(f.button(tree, 'Vibrato').props.accessibilityState.selected, true);
  assert.equal(f.button(tree, 'Save voice effects').props.disabled, false);
  f.button(tree, 'Clear voice effect').props.onPress(); await flush(); tree = f.render();
  assert.equal(f.button(tree, 'Save voice effects').props.disabled, false);
});

test('switching or clearing an effect keeps the current frame and restarts only at the end', async () => {
  const f = fixture('web'); let tree = f.render();
  f.getPlayerProps().onLoadedMetadata();
  f.slider(tree).props.onChangeEnd(4.5); await flush(); tree = f.render();
  f.button(tree, 'Vibrato').props.onPress(); await flush(); tree = f.render();
  assert.equal(f.player.currentTime, 4.5);
  f.player.currentTime = 5;
  f.button(tree, 'Clear voice effect').props.onPress(); await flush(); tree = f.render();
  assert.equal(f.player.currentTime, 5);
  f.player.currentTime = 6;
  f.button(tree, 'Echo').props.onPress(); await flush();
  assert.equal(f.player.currentTime, 2);
});

test('pause wins over a pending effect preview', async () => {
  const f = fixture('web'); let tree = f.render();
  f.button(tree, 'Echo').props.onPress(); await flush(); tree = f.render();
  assert.equal(f.player.paused, false);
  let resume;
  f.contexts[0].resume = () => new Promise((resolve) => { resume = resolve; });
  f.button(tree, 'Robot').props.onPress();
  tree = f.render(); f.button(tree, 'Pause preview').props.onPress(); await flush();
  assert.equal(f.player.paused, true);
  resume(); await flush();
  assert.equal(f.player.paused, true);
});

test('a second tap cancels Play while the audio context is starting', async () => {
  const f = fixture('web'); let tree = f.render();
  f.button(tree, 'Echo').props.onPress(); await flush(); tree = f.render();
  f.button(tree, 'Pause preview').props.onPress(); await flush(); tree = f.render();
  let resume;
  f.contexts[0].resume = () => new Promise((resolve) => { resume = resolve; });
  f.button(tree, 'Play preview').props.onPress(); tree = f.render();
  f.button(tree, 'Pause preview').props.onPress(); await flush();
  resume(); await flush(); tree = f.render();
  assert.equal(f.player.paused, true);
  assert.ok(f.button(tree, 'Play preview'));
});

test('a pending effect selection can be stopped before playback starts', async () => {
  const f = fixture('web'); let tree = f.render();
  f.button(tree, 'Echo').props.onPress(); await flush(); tree = f.render();
  f.button(tree, 'Pause preview').props.onPress(); await flush(); tree = f.render();
  let resume;
  f.contexts[0].resume = () => new Promise((resolve) => { resume = resolve; });
  f.button(tree, 'Vibrato').props.onPress(); tree = f.render();
  f.button(tree, 'Pause preview').props.onPress(); await flush();
  resume(); await flush(); tree = f.render();
  assert.equal(f.player.paused, true);
  assert.ok(f.button(tree, 'Play preview'));
});

test('seeking cancels a pending audition and later play resumes the audio context', async () => {
  const f = fixture('web'); let tree = f.render();
  f.button(tree, 'Echo').props.onPress(); await flush(); tree = f.render();
  f.button(tree, 'Pause preview').props.onPress(); await flush(); tree = f.render();
  let resume;
  f.contexts[0].resume = () => new Promise((resolve) => { resume = resolve; });
  f.button(tree, 'Robot').props.onPress();
  tree = f.render(); f.slider(tree).props.onChangeEnd(4.5); await flush();
  resume(); await flush();
  assert.equal(f.player.currentTime, 4.5);
  assert.equal(f.player.paused, true);
  let resumes = 0;
  f.contexts[0].resume = async () => { resumes++; };
  tree = f.render(); f.button(tree, 'Play preview').props.onPress(); await flush();
  assert.equal(resumes, 1);
  assert.equal(f.player.paused, false);
  assert.equal(f.player.currentTime, 4.5);
});

test('native preview keeps unsupported filters disabled and stops at the trim end', async () => {
  const f = fixture('android'); const tree = f.render();
  assert.equal(f.button(tree, 'Echo').props.disabled, true);
  assert.equal(f.button(tree, 'Record voiceover').props.disabled, false);
  f.button(tree, 'Record voiceover').props.onPress(); assert.deepEqual(f.recorded, [2]);
  assert.equal(f.getNativeProps().positionMillis, undefined, 'rendering must not repeatedly seek the player');
  f.getNativeProps().onLoad(); await flush();
  assert.deepEqual(f.nativePlayer.positions, [2000]);
  f.getNativeProps().onPlaybackStatusUpdate({ isLoaded: true, isPlaying: true, positionMillis: 6000 });
  await flush(); assert.equal(f.nativePlayer.pauses, 1);
  f.slider(tree).props.onChangeEnd(4.5); await flush(); assert.deepEqual(f.nativePlayer.positions, [2000, 4500]);
});

test('clearing on older Android keeps the current source position', async () => {
  const f = fixture('android'); let tree = f.render();
  f.getNativeProps().onPlaybackStatusUpdate({ isLoaded: true, isPlaying: false, positionMillis: 4500 });
  tree = f.render(); f.button(tree, 'Clear voice effect').props.onPress(); await flush();
  assert.deepEqual(f.nativePlayer.status.at(-1), { positionMillis: 4500, shouldPlay: true });
});

test('a supported Android preview sends effect, seek and playback commands and ignores old status', async () => {
  const f = fixture('android', true); let tree = f.render();
  assert.equal(f.button(tree, 'Echo').props.disabled, false);
  f.button(tree, 'Echo').props.onPress(); await flush(); tree = f.render();
  let props = f.getPreviewProps();
  assert.equal(props.effect, 'echo');
  assert.equal(props.playing, true);
  assert.equal(props.seekMs, 2000);
  assert.equal(props.seekToken, 1);
  assert.equal(f.button(tree, 'Save voice effects').props.disabled, false);
  assert.equal(f.button(tree, 'Vibrato').props.disabled, false);
  const firstRevision = props.revision;
  f.slider(tree).props.onChangeEnd(4.5); await flush(); tree = f.render();
  props = f.getPreviewProps();
  assert.equal(props.seekMs, 4500);
  assert.equal(props.seekToken, 2);
  props.onStatus({ nativeEvent: { revision: firstRevision, positionMs: 6000, playing: false, ended: true, error: false, suspended: false } });
  tree = f.render(); assert.equal(f.button(tree, 'Pause preview').props.accessibilityLabel, 'Pause preview');
  props.onStatus({ nativeEvent: { revision: props.revision, positionMs: 6000, playing: false, ended: true, error: false, suspended: false } });
  tree = f.render(); assert.equal(f.button(tree, 'Play preview').props.accessibilityLabel, 'Play preview');
  f.button(tree, 'Play preview').props.onPress(); await flush(); tree = f.render();
  assert.equal(f.getPreviewProps().seekMs, 2000);
  assert.equal(f.getPreviewProps().playing, true);
  props = f.getPreviewProps();
  props.onStatus({ nativeEvent: { revision: props.revision, positionMs: 3000, playing: false, ended: false, error: false, suspended: true } });
  tree = f.render(); assert.equal(f.button(tree, 'Play preview').props.accessibilityLabel, 'Play preview');
  f.button(tree, 'Clear voice effect').props.onPress(); await flush(); tree = f.render();
  props = f.getPreviewProps();
  assert.equal(props.effect, 'original');
  assert.equal(props.seekMs, 3000);
  assert.equal(props.playing, true);
  assert.equal(f.button(tree, 'Save voice effects').props.disabled, false);
  props.onStatus({ nativeEvent: { revision: props.revision, positionMs: 2000, playing: false, ended: false, error: true, suspended: false } });
  tree = f.render(); assert.equal(f.button(tree, 'Play preview').props.accessibilityLabel, 'Play preview');
});

test('Android effect switches preserve the current source position and restart at the end', async () => {
  const f = fixture('android', true); let tree = f.render();
  let props = f.getPreviewProps();
  props.onStatus({ nativeEvent: { revision: props.revision, positionMs: 4500, playing: false, ended: false, error: false, suspended: false } });
  tree = f.render(); f.button(tree, 'Vibrato').props.onPress(); await flush(); tree = f.render();
  props = f.getPreviewProps();
  assert.equal(props.effect, 'vibrato');
  assert.equal(props.seekMs, 4500);
  props.onStatus({ nativeEvent: { revision: props.revision, positionMs: 6000, playing: false, ended: true, error: false, suspended: false } });
  tree = f.render(); f.button(tree, 'Echo').props.onPress(); await flush(); tree = f.render();
  assert.equal(f.getPreviewProps().seekMs, 2000);
});

test('Record from the effects sheet is connected to the timeline voiceover flow', () => {
  const multi = fs.readFileSync('src/screens/TikTokStyleEditor/MultiTrackEditor.tsx', 'utf8');
  assert.match(multi, /onRecord=\{\(sourceSeconds\) => \{ setVoiceClipId\(null\); onSeek\(timelineAtSource\(clips, currentClip, sourceSeconds, speed\)\); onTool\('voiceover'\); \}\}/);
  const editor = fs.readFileSync('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx', 'utf8');
  assert.match(editor, /if \(tool === 'voiceover'\) \{[\s\S]*?leaveMultiTrack\(false\);\s*openVoiceover\(true\)/);
});
