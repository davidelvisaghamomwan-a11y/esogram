const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
let captureCalls = 0;
const js = ts.transpileModule(fs.readFileSync('lib/media/captureStory.web.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
const mod = { exports: {} };
new Function('require', 'module', 'exports', js)((name) => {
  if (name === 'html-to-image') return { toJpeg: async () => { captureCalls++; return 'data:image/jpeg;base64,ok'; } };
  throw Error(`Unexpected import ${name}`);
}, mod, mod.exports);
global.HTMLImageElement = class { constructor(src) { this.src = src; this.currentSrc = src; this.background = 'none'; } };
global.getComputedStyle = (element) => ({ backgroundImage: element.background ?? 'none' });
const image = new global.HTMLImageElement('https://photo.test/one.jpg');
const background = { background: 'url("https://stickers.test/one.gif")' };
const canvas = { background: 'none', querySelectorAll: () => [image, background] };
const fetched = [];
global.fetch = async (url) => { fetched.push(url); return { ok: !url.includes('stickers') }; };
(async () => {
  await assert.rejects(() => mod.exports.captureStory(canvas), /could not be loaded/);
  assert.equal(captureCalls, 0, 'a missing sticker must not produce a successful capture');
  assert.deepEqual(fetched.sort(), ['https://photo.test/one.jpg', 'https://stickers.test/one.gif']);
  global.fetch = async () => ({ ok: true });
  assert.equal(await mod.exports.captureStory(canvas), 'data:image/jpeg;base64,ok');
  assert.equal(captureCalls, 1);
  console.log('Story web capture resource checks passed');
})().catch((error) => { console.error(error); process.exitCode = 1; });
