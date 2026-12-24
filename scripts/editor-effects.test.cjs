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
const View = ({ children, style }) => {
  const parts = Array.isArray(style) ? style : [style];
  const combined = Object.assign({}, ...parts.filter(Boolean));
  return React.createElement('div', { 'data-color': combined.backgroundColor, 'data-width': combined.width }, children);
};
const effects = load('src/components/reel/EffectOverlay.tsx', {
  'react-native': { View, StyleSheet: { absoluteFill: {}, create: (styles) => styles } },
  '@expo/vector-icons': { Ionicons: () => React.createElement('i') },
  'expo-linear-gradient': { LinearGradient: () => React.createElement('span', { 'data-gradient': true }) },
  '@/lib/reelEffects': catalogue,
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
      else assert.equal((html.match(/data-color=/g) ?? []).length, 28);
    }
  }
  assert.equal(renderToStaticMarkup(React.createElement(effects, { effect: catalogue.findReelEffect('normal') })), '');
});

test('editor applies effects on selection and leaves the photo exposed', () => {
  const editor = readFileSync('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx', 'utf8');
  const panel = editor.slice(editor.indexOf('const renderEffectsPicker'), editor.indexOf('if (multiTrackOpen && clip.type', editor.indexOf('const renderEffectsPicker')));
  assert.match(panel, /pointerEvents="box-none"/);
  assert.doesNotMatch(panel, /GlassBackdrop|sheetDone|>Done</);
  assert.match(panel, /onPress=\{\(\) => setEffectId\(item\.id\)\}/);
  assert.match(editor, /accessibilityLabel="Close editor sheet"[\s\S]*?onPress=\{onCanvasPress\}/);
  assert.match(editor, /effect=\{activeEffect\}/, 'photo capture uses the selected effect');
});
