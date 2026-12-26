const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const ts = require('typescript');

function transpile(source) {
  return ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
}

test('photo background cleans up the temporary mask on success and failure', async () => {
  const calls = [];
  let fail = false;
  const exports = {};
  new Function('require', 'exports', transpile(fs.readFileSync('lib/media/greenScreenPhoto.ts', 'utf8')))((id) => {
    if (id === '@esogram/audio-mixer') return {
      createPersonMask: async (uri) => { calls.push(['mask', uri]); return { uri: 'file:///mask.png' }; },
      compositePersonPhoto: async (...args) => {
        calls.push(['compose', ...args]);
        if (fail) throw Error('cannot composite');
        return { uri: 'file:///result.jpg', width: 720, height: 1280 };
      },
      compositePersonPhotoWithTransform: async (...args) => {
        calls.push(['compose-adjusted', ...args]);
        if (fail) throw Error('cannot composite');
        return { uri: 'file:///adjusted.jpg', width: 720, height: 1280 };
      },
    };
    if (id === 'expo-file-system/legacy') return { deleteAsync: async (...args) => { calls.push(['delete', ...args]); } };
    throw Error(id);
  }, exports);
  assert.equal((await exports.renderPhotoBackground('file:///person.jpg', 'content://background')).uri, 'file:///result.jpg');
  assert.deepEqual(calls, [
    ['mask', 'file:///person.jpg'],
    ['compose', 'file:///person.jpg', 'content://background', 'file:///mask.png'],
    ['delete', 'file:///mask.png', { idempotent: true }],
  ]);
  calls.length = 0;
  fail = true;
  await assert.rejects(exports.renderPhotoBackground('file:///person.jpg', 'content://background'), /cannot composite/);
  assert.deepEqual(calls.at(-1), ['delete', 'file:///mask.png', { idempotent: true }]);
  calls.length = 0;
  fail = false;
  const transform = { scale: 0.8, x: 0.2, y: -0.1 };
  assert.equal((await exports.renderPhotoBackground('file:///person.jpg', 'content://background', transform)).uri, 'file:///adjusted.jpg');
  assert.deepEqual(calls[1], ['compose-adjusted', 'file:///person.jpg', 'content://background', 'file:///mask.png', transform]);
  assert.deepEqual(calls.at(-1), ['delete', 'file:///mask.png', { idempotent: true }]);
  calls.length = 0;
  fail = true;
  await assert.rejects(exports.renderPhotoBackground('file:///person.jpg', 'content://background', transform), /cannot composite/);
  assert.deepEqual(calls.at(-1), ['delete', 'file:///mask.png', { idempotent: true }]);
});

test('review reuses one mask and safely disposes an in-flight adjustment', async () => {
  const calls = [], deleted = [], exports = {};
  let finish;
  new Function('require', 'exports', transpile(fs.readFileSync('lib/media/greenScreenPhoto.ts', 'utf8')))((id) => {
    if (id === '@esogram/audio-mixer') return {
      createPersonMask: async uri => { calls.push(['mask', uri]); return { uri: 'file:///mask.png' }; },
      compositePersonPhoto: async (...args) => { calls.push(['compose', ...args]); return { uri: 'file:///initial.jpg' }; },
      compositePersonPhotoWithTransform: async (...args) => {
        calls.push(['adjust', ...args]);
        return new Promise(resolve => { finish = resolve; });
      },
    };
    if (id === 'expo-file-system/legacy') return { deleteAsync: async uri => deleted.push(uri) };
    throw Error(id);
  }, exports);
  const session = await exports.createPhotoBackgroundSession('file:///person.jpg', 'content://background');
  assert.equal((await session.render()).uri, 'file:///initial.jpg');
  const pending = session.render({ scale: 0.8, x: 0.1, y: 0 });
  const closed = session.dispose();
  assert.deepEqual(deleted, []);
  finish({ uri: 'file:///late.jpg' });
  await assert.rejects(pending, /closed/);
  await closed;
  await session.dispose();
  await assert.rejects(session.render(), /closed/);
  assert.deepEqual(calls.map(call => call[0]), ['mask', 'compose', 'adjust']);
  assert.deepEqual(deleted, ['file:///late.jpg', 'file:///mask.png']);
});

test('review changes backgrounds without losing the person placement or last successful background', async () => {
  const calls = [], exports = {};
  new Function('require', 'exports', transpile(fs.readFileSync('lib/media/greenScreenPhoto.ts', 'utf8')))((id) => {
    if (id === '@esogram/audio-mixer') return {
      createPersonMask: async () => { calls.push(['mask']); return { uri: 'file:///mask.png' }; },
      compositePersonPhoto: async (...args) => { calls.push(args); return { uri: 'file:///initial.jpg' }; },
      compositePersonPhotoWithTransform: async (...args) => {
        calls.push(args);
        if (args[1] === 'content://broken') throw Error('bad background');
        return { uri: 'file:///result.jpg' };
      },
    };
    if (id === 'expo-file-system/legacy') return { deleteAsync: async () => {} };
    throw Error(id);
  }, exports);
  const session = await exports.createPhotoBackgroundSession('file:///person.jpg', 'content://first');
  const transform = { scale: 0.8, x: 0.2, y: -0.1 };
  await session.render();
  await session.render(transform, 'content://second');
  await assert.rejects(session.render(transform, 'content://broken'), /bad background/);
  await session.render(transform);
  assert.deepEqual(calls[2], ['file:///person.jpg', 'content://second', 'file:///mask.png', transform]);
  assert.deepEqual(calls[4], ['file:///person.jpg', 'content://second', 'file:///mask.png', transform]);
  assert.equal(calls.filter(call => call[0] === 'mask').length, 1);
  await session.dispose();
});

test('camera reviews the composed photo, discards stale results, and sends ordinary photos to the editor', async () => {
  const file = ts.createSourceFile('CameraScreen.tsx', fs.readFileSync('src/screens/CameraScreen.tsx', 'utf8'),
    ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let body;
  function visit(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(file) === 'takePhoto') body = node.initializer.getText(file);
    ts.forEachChild(node, visit);
  }
  visit(file);
  assert.ok(body);
  const compiled = transpile(`module.exports = ${body}`);
  const opened = [], deleted = [], alerts = [], reviews = [];
  const deps = {
    cameraRef: { current: { takePictureAsync: async () => ({ uri: 'file:///original.jpg', width: 1200, height: 1600 }) } },
    busyRef: { current: false }, captureGeneration: { current: 0 }, mountedRef: { current: true },
    photoReviewRef: { current: null }, cameraReadyRef: { current: true }, setPhotoReview: (asset) => reviews.push(asset),
    photoReviewSessionRef: { current: null },
    photoBackground: 'content://background',
    createPhotoBackgroundSession: async () => ({ render: async () => ({ uri: 'file:///composed.jpg', width: 900, height: 1200 }), dispose: async () => {} }),
    deleteAsync: async (uri) => { deleted.push(uri); },
    setPreparingPhoto: () => {}, setGalleryUri: () => {}, setHint: () => {},
    openEditorWithAsset: (asset) => opened.push(asset), Alert: { alert: (...args) => alerts.push(args) },
    Date, captureFilter: undefined, activeEffect: null, retouch: false,
    initialOnlineFilter: { id: 'test-online', name: 'Test', lutText: '', licence: 'CC0', attribution: 'Test' },
  };
  const run = (d) => {
    const mod = { exports: null };
    new Function('module', ...Object.keys(d), compiled)(mod, ...Object.values(d));
    return mod.exports();
  };
  await run(deps);
  assert.equal(opened.length, 0);
  assert.deepEqual([reviews[0].uri, reviews[0].width, reviews[0].height], ['file:///composed.jpg', 900, 1200]);
  assert.equal(reviews[0].initialOnlineFilter?.id, 'test-online', 'camera online filter stays on a composed photo');
  assert.equal(deps.photoReviewRef.current, reviews[0]);
  assert.ok(deps.photoReviewSessionRef.current);
  assert.equal(deps.cameraReadyRef.current, false);
  deps.createPhotoBackgroundSession = async () => ({ render: async () => { deps.captureGeneration.current++; return { uri: 'file:///stale.jpg', width: 900, height: 1200 }; }, dispose: async () => {} });
  await run(deps);
  assert.equal(opened.length, 0);
  assert.deepEqual(deleted, ['file:///stale.jpg']);
  deps.createPhotoBackgroundSession = async () => ({ render: async () => { throw Error('bad image'); }, dispose: async () => {} });
  await run(deps);
  assert.equal(opened.length, 0);
  assert.match(alerts.at(-1)[1], /Could not add the photo background/);
  deps.photoBackground = null;
  await run(deps);
  assert.equal(opened[0].uri, 'file:///original.jpg');
  assert.equal(opened[0].initialOnlineFilter?.id, 'test-online', 'camera online filter travels into the editor for a photo');
  deps.retouch = true;
  await run(deps);
  assert.equal(opened[1].initialRetouch, true, 'camera Retouch travels into the editor');
});

test('retaking a background photo removes only the temporary composite', async () => {
  const file = ts.createSourceFile('CameraScreen.tsx', fs.readFileSync('src/screens/CameraScreen.tsx', 'utf8'),
    ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let body;
  function visit(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(file) === 'discardPhotoReview') body = node.initializer.getText(file);
    ts.forEachChild(node, visit);
  }
  visit(file);
  assert.ok(body);
  const deleted = [], states = [];
  const ref = { current: { uri: 'file:///composed.jpg' } };
  const mod = { exports: null };
  const source = { current: { dispose: async () => {} } };
  new Function('module', 'photoReviewRef', 'photoReviewSessionRef', 'setPhotoReview', 'deleteAsync', transpile(`module.exports = ${body}`))(
    mod, ref, source, (value) => states.push(value), async (...args) => { deleted.push(args); });
  mod.exports();
  assert.equal(ref.current, null);
  assert.equal(source.current, null);
  assert.deepEqual(states, [null]);
  assert.deepEqual(deleted, [['file:///composed.jpg', { idempotent: true }]]);
  mod.exports();
  assert.equal(deleted.length, 1);
});

test('continuing transfers the composite to the editor exactly once', () => {
  const file = ts.createSourceFile('CameraScreen.tsx', fs.readFileSync('src/screens/CameraScreen.tsx', 'utf8'),
    ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let body;
  function visit(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(file) === 'keepPhotoReview') body = node.initializer.getText(file);
    ts.forEachChild(node, visit);
  }
  visit(file);
  assert.ok(body);
  const asset = { uri: 'file:///composed.jpg', initialFilter: 'Warm' };
  const ref = { current: asset }, opened = [], gallery = [], mod = { exports: null };
  const source = { current: { dispose: async () => {} } };
  new Function('module', 'photoReviewRef', 'photoReviewSessionRef', 'setGalleryUri', 'openEditorWithAsset', transpile(`module.exports = ${body}`))(
    mod, ref, source, (uri) => gallery.push(uri), (item) => opened.push(item));
  mod.exports();
  mod.exports();
  assert.equal(ref.current, null);
  assert.equal(source.current, null);
  assert.deepEqual(gallery, [asset.uri]);
  assert.deepEqual(opened, [asset]);
});

test('adjusted review keeps the newest composite and deletes stale output', async () => {
  const file = ts.createSourceFile('CameraScreen.tsx', fs.readFileSync('src/screens/CameraScreen.tsx', 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let body;
  function visit(node) { if (ts.isVariableDeclaration(node) && node.name.getText(file) === 'adjustPhotoReview') body = node.initializer.getText(file); ts.forEachChild(node, visit); }
  visit(file);
  const deleted = [], changed = [], calls = [], mod = { exports: null };
  const review = { current: { uri: 'file:///old.jpg', width: 2, height: 2 } };
  const source = { current: null };
  const mounted = { current: true }, generation = { current: 0 };
  let stale = false;
  const render = async (...args) => { calls.push(args); if (stale) review.current = null; return { uri: stale ? 'file:///stale.jpg' : 'file:///new.jpg', width: 4, height: 4 }; };
  source.current = { render };
  new Function('module', 'photoReviewSessionRef', 'photoReviewRef', 'captureGeneration', 'mountedRef', 'deleteAsync', 'setPhotoReview', transpile(`module.exports = ${body}`))(
    mod, source, review, generation, mounted, async (uri) => deleted.push(uri), asset => changed.push(asset));
  const transform = { scale: 0.8, x: 0.1, y: 0 };
  assert.equal(await mod.exports(transform), true);
  assert.deepEqual(calls[0], [transform]);
  assert.equal(review.current.uri, 'file:///new.jpg');
  assert.equal(changed[0].uri, 'file:///new.jpg');
  assert.deepEqual(deleted, ['file:///old.jpg']);
  stale = true;
  assert.equal(await mod.exports(transform), false);
  assert.equal(changed.length, 1);
  assert.deepEqual(deleted, ['file:///old.jpg', 'file:///stale.jpg']);
});
