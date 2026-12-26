const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const test = require('node:test');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const ts = require('typescript');

function load(file, imports = {}) {
  const code = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', code)((id) => imports[id] ?? require(id), module, module.exports);
  return module.exports;
}

const catalogue = load('lib/reelEffects.ts');
const strength = load('lib/media/effectStrength.ts');
const View = ({ children, style }) => {
  const parts = Array.isArray(style) ? style : [style];
  const combined = Object.assign({}, ...parts.filter(Boolean));
  return React.createElement('div', { 'data-color': combined.backgroundColor, 'data-width': combined.width, 'data-opacity': combined.opacity }, children);
};
const effects = load('src/components/reel/EffectOverlay.tsx', {
  'react-native': { View, StyleSheet: { absoluteFill: {}, create: (styles) => styles } },
  '@expo/vector-icons': { Ionicons: () => React.createElement('i') },
  'expo-linear-gradient': { LinearGradient: () => React.createElement('span', { 'data-gradient': true }) },
  '@/lib/reelEffects': catalogue,
  '@/lib/media/effectStrength': strength,
  '@/lib/theme': { editorEffectColors: { sunsetGradient: ['orange', 'purple'], auroraGradient: ['green', 'transparent', 'purple'], prismGradient: ['cyan', 'transparent', 'transparent', 'pink'], confettiColors: ['red', 'blue', 'yellow', 'green'] } },
}).default;

test('new effects resolve, search and render distinct overlays at preview and export sizes', async () => {
  for (const id of ['sunset', 'confetti', 'prism', 'aurora']) {
    const item = catalogue.findReelEffect(id);
    assert.equal(item?.id, id);
    assert.ok((await catalogue.fetchReelEffects(id)).some((entry) => entry.id === id));
    for (const width of [360, 1080]) {
      const html = renderToStaticMarkup(React.createElement(effects, { effect: item, frameWidth: width }));
      assert.notEqual(html, '');
      if (id !== 'confetti') assert.match(html, /data-gradient/);
      else assert.equal((html.match(/data-color=/g) ?? []).length, 48);
    }
  }
  assert.equal(renderToStaticMarkup(React.createElement(effects, { effect: catalogue.findReelEffect('normal') })), '');
});

test('photo export keeps the selected effect', () => {
  const editor = readFileSync('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx', 'utf8');
  assert.match(editor, /effect=\{activeEffect\}/, 'photo capture uses the selected effect');
});

test('effect strength defaults to full and scales the same overlay at preview and export sizes', () => {
  assert.equal(strength.normalizeEffectStrength(undefined), 100);
  assert.equal(strength.normalizeEffectStrength(NaN), 100);
  assert.equal(strength.normalizeEffectStrength(-20), 0);
  assert.equal(strength.normalizeEffectStrength(150), 100);
  const effect = catalogue.findReelEffect('sparkle');
  for (const width of [360, 1080]) {
    for (const [value, opacity] of [[0, 0], [35, 0.35], [100, 1]]) {
      const html = renderToStaticMarkup(React.createElement(effects, { effect, frameWidth: width, strength: value }));
      assert.match(html, new RegExp(`data-opacity="${opacity}"`));
    }
  }
});

test('effect strength survives draft metadata', () => {
  const { buildEditorDraft, draftPublishMetadata } = load('src/screens/TikTokStyleEditor/unifiedDraft.ts');
  const draft = buildEditorDraft({
    clip: { type: 'video', id: 'video', uri: 'file://video', sourceDuration: 15, start: 0, end: 15 },
    clips: [{ type: 'video', id: 'video', uri: 'file://video', sourceDuration: 15, start: 0, end: 15, motionBlur: 0.6, effect: { id: 'sparkle', strength: 35, start: 2, end: 8 }, effects: [
      { id: 'sparkle', strength: 35, start: 2, end: 8 }, { id: 'neon', strength: 70, start: 9, end: 12 },
    ] }],
    currentClip: 0, coverTimeMs: 0, texts: [], stickers: [], captions: [], voiceovers: [],
    filterId: 'Normal', motionEffectId: 'sparkle', motionEffectStrength: 35,
  });
  const restored = JSON.parse(JSON.stringify(draftPublishMetadata(draft)));
  assert.equal(restored.effects.motionEffectId, 'sparkle');
  assert.equal(restored.effects.motionEffectStrength, 35);
  assert.equal(restored.timeline.segments[0].motion_blur, 0.6);
  assert.deepEqual(restored.timeline.segments[0].effect, { id: 'sparkle', strength: 35, start_ms: 2000, end_ms: 8000 });
  assert.deepEqual(restored.timeline.segments[0].effects, [
    { id: 'sparkle', strength: 35, start_ms: 2000, end_ms: 8000 },
    { id: 'neon', strength: 70, start_ms: 9000, end_ms: 12000 },
  ]);
});
