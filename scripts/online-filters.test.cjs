const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const ts = require('typescript');

function loadExports(file, resolve = require) {
  const exports = {};
  const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;
  new Function('require', 'exports', js)(resolve, exports);
  return exports;
}

function cube(identity = true, size = 17) {
  const lines = ['TITLE "test"', `LUT_3D_SIZE ${size}`, 'DOMAIN_MIN 0 0 0', 'DOMAIN_MAX 1 1 1'];
  for (let b = 0; b < size; b += 1) for (let g = 0; g < size; g += 1) for (let r = 0; r < size; r += 1) {
    const values = identity ? [r / (size - 1), g / (size - 1), b / (size - 1)] : [1 - r / (size - 1), g / (size - 1) * 0.5, b / (size - 1)];
    lines.push(values.map((value) => value.toFixed(5)).join(' '));
  }
  return lines.join('\n');
}

const lut = loadExports('src/utils/lut.ts');
const store = new Map();
const storage = {
  getItem: async (key) => (store.has(key) ? store.get(key) : null),
  setItem: async (key, value) => { store.set(key, value); },
  getAllKeys: async () => [...store.keys()],
};
const client = loadExports('lib/onlineFilters.ts', (id) => {
  if (id === '@react-native-async-storage/async-storage') return storage;
  if (id === 'react-native') return { Platform: { OS: 'web' } };
  if (id === './config') return { API_BASE_URL: 'https://api.test', isApiConfigured: true };
  if (id === '@/src/utils/lut') return lut;
  if (id === './api') return { apiRequest: async () => ({ filters: [] }) };
  throw Error(`Unexpected require: ${id}`);
});

const filter = {
  id: 'kodak-portra-400',
  name: 'Kodak Portra 400',
  maker: 'Kodak',
  medium: 'Color negative',
  category: 'Color',
  previewUrl: null,
  variants: 3,
  lutUrl: '/api/online-filters/kodak-portra-400/lut',
  licence: { name: 'CC BY-SA 4.0', redistribution: 'approved', commercialUse: 'allowed', attribution: 'Film Scans' },
};
const page = { filters: [filter], total: 1, page: 1, limit: 24, categories: ['Color'], makers: ['Kodak'] };

test('online catalogue loads from the Worker, caches, and searches offline', async () => {
  const originalFetch = global.fetch;
  let calls = 0;
  global.fetch = async (url) => {
    calls += 1;
    assert.match(String(url), /^https:\/\/api\.test\/api\/online-filters\?page=1&limit=24&search=portra/);
    return new Response(JSON.stringify(page), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const online = await client.fetchOnlineFilters({ search: 'portra', category: 'Color', page: 1, limit: 24 });
  assert.equal(online.filters.length, 1);
  assert.equal(online.filters[0].name, 'Kodak Portra 400');
  assert.equal(online.filters[0].licence.redistribution, 'approved');
  assert.equal(calls, 1);

  global.fetch = async () => { throw new Error('offline'); };
  const offline = await client.fetchOnlineFilters({ search: 'portra', category: 'Color' });
  assert.equal(offline.offline, true);
  assert.equal(offline.filters.length, 1);
  assert.deepEqual(offline.categories, ['Color']);

  const none = await client.fetchOnlineFilters({ search: 'nothing-here' });
  assert.equal(none.filters.length, 0);
  global.fetch = originalFetch;
});

test('online LUT download caches on device and rejects invalid files', async () => {
  const originalFetch = global.fetch;
  let calls = 0;
  global.fetch = async () => {
    calls += 1;
    return new Response(cube(true, 17), { status: 200, headers: { 'content-type': 'text/plain' } });
  };
  const first = await client.downloadOnlineFilterLut(filter);
  assert.equal(first.cached, false);
  assert.equal(first.parsed.size, 17);
  const second = await client.downloadOnlineFilterLut(filter);
  assert.equal(second.cached, true);
  assert.equal(calls, 1);

  const bad = { id: 'bad-one', lutUrl: '/api/online-filters/bad-one/lut' };
  global.fetch = async () => new Response('<html>not a lut</html>', { status: 200 });
  await assert.rejects(client.downloadOnlineFilterLut(bad), /not a valid \.cube LUT/);
  assert.equal(await client.getCachedOnlineFilterLut('bad-one'), null);
  global.fetch = originalFetch;
});

test('cube filter maps to a fixed 90% preview look and export matrix', () => {
  const parsed = lut.parseCubeLut(cube(true, 17));
  assert.ok(parsed);
  const full = client.cubeToOnlineLook(parsed, 100);
  const oldDraft = client.cubeToOnlineLook(parsed, 0);
  assert.deepEqual(oldDraft, full, 'saved intensity values are ignored');
  assert.equal(full.look.contrast, 1);
  assert.equal(full.look.brightness, 1);
  assert.equal(full.look.saturation, 1);
  assert.ok(full.swatch.length === 3);
  const strong = lut.parseCubeLut(cube(false, 17));
  assert.ok(strong);
  const matrix = client.cubeToColorMatrix(strong, 0);
  assert.deepEqual(matrix, client.cubeToColorMatrix(strong, 90));
  assert.notDeepEqual(matrix.map((value) => Math.round(value * 1000) / 1000), [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  assert.deepEqual(client.cubeToOnlineLook(strong, 0), client.cubeToOnlineLook(strong, 100));
  assert.equal(client.isValidOnlineLutText(cube(false, 17)), true);
  assert.equal(client.isValidOnlineLutText('<html></html>'), false);
});

test('Worker classifies licences, validates .cube files and hides preset ids', () => {
  const source = fs.readFileSync('worker/src/index.js', 'utf8');
  const start = source.indexOf('const PHOTDEV_BASE =');
  const end = source.indexOf('async function photdevLutResponse');
  assert.ok(start > 0 && end > start);
  const api = new Function('OPEN_LUT_SOURCES', `${source.slice(start, end)}; return { photdevCategory, photdevId, photdevLicence, validatePhotDevLut, photdevPublicRow, PHOTDEV_BASE };`)([]);
  assert.equal(api.PHOTDEV_BASE, 'https://api.phot.dev');
  assert.equal(api.photdevCategory('B&W'), 'Black & White');
  assert.equal(api.photdevCategory('Color negative'), 'Film');
  assert.equal(api.photdevCategory('Slide'), 'Film');
  assert.equal(api.photdevCategory('Portrait film'), 'Portrait');
  assert.equal(api.photdevId('Kodak Portra 400'), api.photdevId('Kodak Portra 400'));
  assert.notEqual(api.photdevId('Kodak Portra 400'), api.photdevId('Fuji Pro 400H'));
  assert.equal(api.photdevLicence('scans/Agfa Scala').redistribution, 'approved');
  assert.equal(api.photdevLicence('Film 01 LR4 Standard/S - Kodak Portra 400_.lrtemplate').redistribution, 'review_required');
  assert.ok(api.validatePhotDevLut(cube(true, 33)));
  assert.ok(api.validatePhotDevLut(cube(true, 17)));
  assert.ok(api.validatePhotDevLut(cube(true, 16)));
  assert.equal(api.validatePhotDevLut('<html>challenge</html>'), null);
  assert.equal(api.validatePhotDevLut(cube(true, 17).replace(/LUT_3D_SIZE 17/, 'LUT_3D_SIZE 33')), null);
  const row = {
    id: 'x', film: 'Portra', maker: 'Kodak', medium: 'Color negative', preset_id: 'scans/portra', category: 'Color',
    variants: 2, preview_url: null, download_status: 'stored',
  };
  const publicRow = api.photdevPublicRow(row);
  assert.equal(publicRow.preset_id, undefined);
  assert.equal(publicRow.lutUrl, '/api/online-filters/x/lut');
  assert.equal(publicRow.licence.redistribution, 'approved');
  assert.equal(publicRow.previewUrl, null);
});

test('curated open-source manifest has verified sources, categories and checksums', async () => {
  const { OPEN_LUT_SOURCES } = await import('../worker/src/online-lut-sources.js');
  assert.ok(Array.isArray(OPEN_LUT_SOURCES) && OPEN_LUT_SOURCES.length >= 60);
  const sources = new Set(OPEN_LUT_SOURCES.map((entry) => entry.source));
  for (const source of ['stripedpurple', 'slay', 'gtg', 'daedal']) assert.ok(sources.has(source), source);
  const allowed = new Set(['Cinematic', 'Portrait', 'Vintage', 'Film', 'Warm', 'Cool', 'Black & White', 'Landscape', 'Food', 'Retro', 'Natural', 'Creative']);
  const ids = new Set();
  for (const entry of OPEN_LUT_SOURCES) {
    assert.ok(entry.id && !ids.has(entry.id), entry.id);
    ids.add(entry.id);
    assert.ok(allowed.has(entry.category), entry.id + ' ' + entry.category);
    assert.match(entry.sha256, /^[a-f0-9]{64}$/);
    assert.ok(entry.size > 0 && entry.size < 14 * 1024 * 1024);
    assert.ok(entry.licenceUri === undefined ? entry.licence : true);
    assert.ok(entry.licenceUrl && entry.attribution && entry.fileUrl.startsWith('https://'));
    assert.equal(entry.source === 'slay' ? entry.attributionRequired : typeof entry.attributionRequired, entry.source === 'slay' ? true : 'boolean');
  }
  assert.equal(OPEN_LUT_SOURCES.filter((entry) => entry.source === 'stripedpurple').length, 39);
  assert.equal(OPEN_LUT_SOURCES.filter((entry) => entry.source === 'slay').length, 5);
  assert.equal(OPEN_LUT_SOURCES.filter((entry) => entry.source === 'gtg').length, 3);
  assert.equal(OPEN_LUT_SOURCES.filter((entry) => entry.source === 'daedal').length, 16);
});

test('online filters sit in the existing editor and camera filter sheets', () => {
  const editor = fs.readFileSync('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx', 'utf8');
  const cameraPicker = fs.readFileSync('src/screens/CameraFilterPicker.tsx', 'utf8');
  const camera = fs.readFileSync('src/screens/CameraScreen.tsx', 'utf8');
  assert.match(editor, /<OnlineFiltersPanel/);
  assert.match(editor, /initialOnlineFilter/);
  assert.match(cameraPicker, /TikTokPickerSheet/);
  assert.match(cameraPicker, /fetchOnlineFilters/);
  assert.match(cameraPicker, /downloadOnlineFilterLut/);
  assert.match(cameraPicker, /Online Filters/);
  assert.match(camera, /<CameraFilterPicker/);
  assert.match(camera, /initialOnlineFilter/);
  assert.match(camera, /chooseOnlineFilter/);
});
