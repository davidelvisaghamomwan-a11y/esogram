const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const ts = require('typescript');

const path = 'src/screens/TikTokStyleEditor/textEditorConfig.ts';
const code = ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const config = {};
new Function('require', 'exports', code)((asset) => asset.replace('@/', ''), config);

test('ordered editor faces are bundled and each public template retains its font and styling', async () => {
  const { parseReusableEditorTemplate } = await import('../lib/media/reusableEditorTemplate.js');
  const fonts = config.EDITOR_TEXT_FONTS;
  assert.deepEqual(fonts.map((f) => f.name), [
    'Classic', 'Elegance', 'Neon', 'Retro', 'Signature', 'Printer',
    'Typewriter', 'Lyrical', 'Ice Cube', 'Verve', 'Oxygen',
    'Comic Sans', 'TALLHAUS', 'Vintage', 'Bomb',
  ]);
  assert.ok(fonts.every((f) => f.asset), 'every editor font has a bundled asset');
  const supported = fonts.filter((f) => f.asset);
  assert.equal(new Set(supported.map((f) => f.asset)).size, 15);
  for (const font of supported) {
    assert.equal(readFileSync(font.asset).readUInt32BE(0), 65536, font.name + ' must be a real TrueType font');
    const result = parseReusableEditorTemplate({
      version: 1,
      slots: [{ kind: 'photo' }],
      texts: [{ font: font.id, color: '#A8E6F0', backgroundStyle: 'outline', align: 'right', scale: 2.5, rotation: 0.25 }],
    }).texts[0];
    assert.deepEqual([result.font, result.color, result.backgroundStyle, result.align, result.scale, result.rotation],
      [font.id, '#A8E6F0', 'outline', 'right', 2.5, 0.25]);
  }
  assert.equal(config.editorFontStyle('Classic').fontFamily, 'Editor-TikTokSans');
  assert.match(readFileSync('assets/fonts/editor/OFL-tiktok-sans.txt', 'utf8'), /SIL Open Font License/);
});

test('the palette contains exactly the specified colors, with dark grey last', () => {
  assert.equal(config.EDITOR_TEXT_COLORS.length, 28);
  assert.deepEqual(config.EDITOR_TEXT_COLORS.slice(0, 3).map((color) => color.hex), ['#FFFFFF', '#000000', '#F44336']);
  assert.deepEqual(config.EDITOR_TEXT_COLORS.slice(-3).map((color) => color.hex), ['#F7E8A0', '#A8A8A8', '#333333']);
  assert.equal(config.clampTextSize(4), 12);
  assert.equal(config.clampTextSize(90), 72);
});
