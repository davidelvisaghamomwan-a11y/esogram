import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hasReusableEdits, parseReusableEditorTemplate } from '../lib/media/reusableEditorTemplate.js';

test('public templates retain timing and styles without exposing private media or text', () => {
  const sample = {
    version: 1, speed: 0.5, transition: 'flash', musicStart: 13,
    clips: [{ uri: 'file:///private/video' }],
    slots: [{ kind: 'video', from: 0.3, to: 0.9, filter: 'Paris', ratio: '4:5', uri: 'file:///private/video' }],
    texts: [{ text: 'personal text', x: 0.4, y: 0.66, start: 0.2, end: 0.7, font: 'Neon', color: '#334455' }],
    stickers: [{ emoji: '✨', x: 0.5, y: 0.25 }, { emoji: 'https://private/sticker' }],
  };
  const layout = parseReusableEditorTemplate(sample);
  const wire = JSON.stringify(layout);
  assert.ok(!/file:|private|personal text/.test(wire));
  assert.deepEqual(layout.slots.map(({ from, to, filter }) => ({ from, to, filter })), [{ from: 0.3, to: 0.9, filter: 'Paris' }]);
  assert.equal(layout.texts[0].font, 'Neon');
  assert.equal(layout.stickers[0].emoji, '✨');
  assert.equal(layout.stickers.length, 1);
  assert.equal(layout.musicStart, 13);
  assert.equal(hasReusableEdits(layout), true);
});

test('rejects unknown versions and mixed media; clamps malformed or excessive edit values', () => {
  assert.equal(parseReusableEditorTemplate({ version: 2, slots: [{ kind: 'photo' }] }), null);
  assert.equal(parseReusableEditorTemplate({ version: 1, slots: [{ kind: 'photo' }, { kind: 'video' }] }), null);
  const invalid = parseReusableEditorTemplate({
    version: 1, speed: -10, slots: [{ kind: 'photo', from: -1, to: 30, crop: { scale: 100, x: -10 } }],
    texts: [{ x: Infinity, y: 100, color: 'url(file:///secret)' }], stickers: {},
  });
  assert.equal(invalid.speed, 0.25);
  assert.equal(invalid.slots[0].from, 0);
  assert.deepEqual(invalid.slots[0].crop, { scale: 5, x: -2, y: 0 });
  assert.equal(invalid.texts[0].color, '#FFFFFF');
  assert.equal(invalid.texts[0].x, 0.5);
  assert.equal(invalid.texts[0].y, 1);
  assert.equal(hasReusableEdits(parseReusableEditorTemplate({ version: 1, slots: [{ kind: 'photo' }] })), false);
});

test('fits a shared trim to a different video without importing or overwriting its media', async () => {
  const { fitTemplateClips } = await import('../lib/media/reusableEditorTemplate.js');
  const structure = parseReusableEditorTemplate({ version: 1, slots: [{ kind: 'video', from: 0.4, to: 0.7 }] });
  const input = [{ id: 'viewer-slide', type: 'video', uri: 'file:///the-viewer-video.mp4', sourceDuration: 10, start: 0, end: 10 }];
  const [result] = fitTemplateClips(input, structure);
  assert.deepEqual(result, { ...input[0], start: 4, end: 7 });
  assert.equal(input[0].start, 0);
});

test('the audio catalogue scopes templates to matching approved public posts and respects blocks', async () => {
  const { readFileSync } = await import('node:fs');
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(':memory:');
  try {
    db.exec(`
      CREATE TABLE posts (id TEXT,user_id TEXT,media_type TEXT,image_key TEXT,poster_key TEXT,thumb_key TEXT,editor_data TEXT,
        audio_track_id TEXT,deleted_at TEXT,moderation_status TEXT,audience TEXT,hide_from_feed INTEGER,created_at TEXT,allow_reuse INTEGER DEFAULT 1);
      CREATE TABLE users (id TEXT,username TEXT,is_private INTEGER,is_ai INTEGER,deactivated_at TEXT,deletion_requested_at TEXT);
      CREATE TABLE user_blocks (blocker_id TEXT, blocked_id TEXT);
      INSERT INTO users VALUES ('a','creator',0,0,NULL,NULL),('b','viewer',0,0,NULL,NULL),('p','private',1,0,NULL,NULL);
    `);
    const data = JSON.stringify({ template_v1: { version: 1, slots: [{ kind: 'video', filter: 'Paris' }], texts: [{ text: 'not public as template' }] } });
    const insert = db.prepare('INSERT INTO posts (id,user_id,media_type,image_key,poster_key,thumb_key,editor_data,audio_track_id,deleted_at,moderation_status,audience,hide_from_feed,created_at) VALUES (?, ?, \'video\', \'source-file\', \'cover\', NULL, ?, ?, ?, ?, ?, 0, \'1\')');
    insert.run('public', 'a', data, 'track-1', null, 'approved', 'EVERYONE');
    insert.run('other-audio', 'a', data, 'track-2', null, 'approved', 'EVERYONE');
    insert.run('close', 'a', data, 'track-1', null, 'approved', 'CLOSE_FRIENDS');
    insert.run('private', 'p', data, 'track-1', null, 'approved', 'EVERYONE');
    insert.run('deleted', 'a', data, 'track-1', 'now', 'approved', 'EVERYONE');
    insert.run('sensitive', 'a', data, 'track-1', null, 'sensitive', 'EVERYONE');
    insert.run('no-reuse', 'a', data, 'track-1', null, 'approved', 'EVERYONE');
    db.exec("UPDATE posts SET allow_reuse=0 WHERE id='no-reuse'");
    const code = readFileSync(new URL('../worker/src/index.js', import.meta.url), 'utf8');
    const source = code.slice(code.indexOf('async function listAudioEditorTemplates('), code.indexOf('async function listAudioReels('));
    const handler = new Function('currentUser', 'all', 'parseEditorData', 'parseReusableEditorTemplate', 'hasReusableEdits', 'mediaUrl', 'json',
      source + '\nreturn listAudioEditorTemplates;')(
      async () => ({ id: 'b' }), async (_env, sql, ...binds) => db.prepare(sql).all(...binds),
      JSON.parse, parseReusableEditorTemplate, hasReusableEdits, (_request, key) => `https://example.test/${key}`,
      (body) => Response.json(body),
    );
    const env = { EDITOR_OFFICIAL_TEMPLATES: [{ name: 'Starter', structure: { version: 1, slots: [{ kind: 'video' }], speed: 0.5 } }] };
    const lookup = (audio, query = '') => handler(new Request('https://example.test/catalogue' + query), env, { id: audio });
    const response = await lookup('track-1');
    const { templates } = await response.json();
    assert.deepEqual(templates.map(({ id }) => id), ['public']);
    assert.equal(templates[0].artwork_url, 'https://example.test/cover');
    assert.equal(templates[0].structure.texts[0].text, undefined);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    db.exec("INSERT INTO user_blocks VALUES ('b','a')");
    assert.deepEqual((await (await lookup('track-1', '?post=public')).json()).templates, []);
    assert.deepEqual((await (await lookup('track-1')).json()).templates.map(({ name }) => name), ['Starter']);
  } finally {
    db.close();
  }
});

test('retry returns the original post only to its owner and reports a blocked post as unpublished', async () => {
  const { readFileSync } = await import('node:fs');
  const code = readFileSync(new URL('../worker/src/index.js', import.meta.url), 'utf8');
  const source = code.slice(code.indexOf('async function replayEditorPublish('), code.indexOf('async function createPost('));
  const rows = {
    approved: { user_id: 'owner', moderation_status: 'approved' },
    blocked: { user_id: 'owner', moderation_status: 'blocked' },
    deleted: { user_id: 'owner', deleted_at: 'now' },
  };
  class HttpError extends Error {
    constructor(status) { super('publish conflict'); this.status = status; }
  }
  const replay = new Function('one', 'postPayload', 'json', 'HttpError', source + '\nreturn replayEditorPublish;')(
    async (_env, _sql, id) => rows[id],
    async (_request, _env, postId) => ({ id: postId }),
    (data, status) => Response.json(data, { status }),
    HttpError,
  );
  assert.equal(await replay(null, {}, 'new', 'owner'), null);
  assert.deepEqual(await (await replay(null, {}, 'approved', 'owner')).json(), { id: 'approved' });
  const blocked = await replay(null, {}, 'blocked', 'owner');
  assert.equal(blocked.status, 202);
  assert.equal((await blocked.json()).post, null);
  await assert.rejects(replay(null, {}, 'deleted', 'owner'), { status: 409 });
  await assert.rejects(replay(null, {}, 'approved', 'another user'), { status: 409 });
});

test('photo template preview allows carousel swipes while keeping editing guards', async () => {
  const { readFileSync } = await import('node:fs');
  const ts = (await import('typescript')).default;
  const source = ts.createSourceFile('editor.tsx', readFileSync('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx', 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let scroll, canvasClose, sheet;
  function visit(node) {
    if (ts.isJsxAttribute(node) && node.name.getText(source) === 'scrollEnabled' && node.getText(source).includes('photoPinching')) scroll = node.initializer.expression.getText(source);
    if (ts.isJsxExpression(node) && node.expression && node.expression.getText(source).includes('Close editor sheet') && node.expression.getText(source).includes('canvasSheetOpen')) canvasClose = node.expression;
    if (ts.isFunctionDeclaration(node) && node.name?.text === 'SwipeSheet') sheet = node.getText(source);
    ts.forEachChild(node, visit);
  }
  visit(source);
  assert.ok(scroll && canvasClose && sheet);
  const evalScroll = new Function('textEditing', 'photoPinching', 'dragging', 'overlayGesture', 'drawing', 'busy', 'clips', `return (${scroll});`);
  assert.equal(evalScroll(false, false, false, false, false, false, [{}, {}]), true);
  assert.equal(evalScroll(false, false, false, false, false, true, [{}, {}]), false);
  assert.equal(evalScroll(false, true, false, false, false, false, [{}, {}]), false);
  assert.equal(evalScroll(false, false, false, false, false, false, [{}]), false);
  assert.match(canvasClose.getText(source), /canvasSheetOpen\s*\|\|\s*templatesOpen/);

  const js = ts.transpileModule(`${sheet}\nreturn SwipeSheet;`, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const make = (type, props) => ({ type, props: props ?? {} });
  const gesture = { activeOffsetY() { return this; }, failOffsetX() { return this; }, runOnJS() { return this; }, onUpdate() { return this; }, onFinalize() { return this; } };
  const context = {
    require: name => { if (name === 'react/jsx-runtime') return { jsx: make, jsxs: make }; throw Error(name); }, exports: {},
    useRef: value => ({ current: value }), useMemo: fn => fn(),
    Animated: { Value: class { setValue() {} }, View: 'AnimatedView' },
    PanResponder: { create: () => ({ panHandlers: {} }) }, Gesture: { Pan: () => gesture }, GestureDetector: 'GestureDetector',
    View: 'View', Pressable: 'Pressable', GlassBackdrop: 'GlassBackdrop', Modal: 'Modal',
  };
  const SwipeSheet = new Function('context', `with (context) { ${js} }`)(context);
  const props = { styles: { inlineSheet: {}, sheetBackdrop: {}, templateSheet: {} }, onClose() {}, bottomInset: 0, closeLabel: 'Close', inline: true, variant: 'templates', children: 'content' };
  const children = node => node?.props?.children ? (Array.isArray(node.props.children) ? node.props.children : [node.props.children]) : [];
  const photo = SwipeSheet({ ...props, allowCanvasSwipe: true });
  const video = SwipeSheet(props);
  assert.equal(children(photo).some(child => child?.type === 'Pressable'), false, 'photo canvas receives swipes');
  const backdrop = children(video).find(child => child?.type === 'Pressable');
  assert.equal(backdrop?.props.accessibilityLabel, 'Close', 'video sheet retains its dismiss backdrop');
});
