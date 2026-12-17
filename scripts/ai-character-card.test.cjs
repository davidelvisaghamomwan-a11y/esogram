const assert = require('node:assert/strict');
const fs = require('node:fs');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const ts = require('typescript');

const host = tag => ({ children, accessibilityLabel }) => React.createElement(tag, { 'aria-label': accessibilityLabel }, children);
const native = {
  View: host('div'), Text: host('span'), Pressable: host('button'), ScrollView: host('div'),
  Modal: ({ visible, children }) => visible ? React.createElement('div', null, children) : null,
  Platform: { OS: 'web' }, Share: { share: async () => {} },
  StyleSheet: { create: value => value, hairlineWidth: 1, absoluteFill: {} },
};
const js = ts.transpileModule(fs.readFileSync('components/feed/AiCharacterPostCard.tsx', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020 },
}).outputText;
const mod = { exports: {} };
new Function('require', 'module', 'exports', js)((id) => {
  if (id === 'react' || id === 'react/jsx-runtime') return require(id);
  if (id === 'react-native') return native;
  if (id === '@expo/vector-icons') return { Ionicons: host('i') };
  if (id === 'expo-image') return { Image: host('div') };
  if (id === 'expo-video') return { useVideoPlayer: () => ({}), VideoView: host('div') };
  if (id === 'expo-router') return { useRouter: () => ({ push() {} }) };
  if (id === '@/components/Icon') return { Icon: host('i') };
  if (id === '@/components/comments/CommentText') return { CommentText: ({ text }) => React.createElement('span', null, text) };
  if (id === '@/lib/theme') return { useTheme: () => ({}) };
  if (id === '@/lib/feed') return { setPostLiked: async () => {}, setPostSaved: async () => {} };
  if (id === '@/lib/restrictedActions') return { guardRestrictedAction: () => true };
  if (id === '@/store/feedStore') return { useFeedStore: { getState: () => ({ loadSaved: async () => {} }) } };
  throw new Error(`Unexpected import ${id}`);
}, mod, mod.exports);

const character = { id: 'c', handle: 'nova', name: 'Nova' };
const post = { id: 'p', character_id: 'c', author_name: 'Nova', body: 'A new text update', created_at: '2026-12-17T12:00:00Z', replies: [] };
const html = renderToStaticMarkup(React.createElement(mod.exports.AiCharacterPostCard, { post, author: character }));
assert.match(html, /A new text update/);
assert.match(html, /aria-label="Comments"/);
assert.match(html, /aria-label="Like"/);
assert.match(html, /aria-label="Save"/);
const empty = renderToStaticMarkup(React.createElement(mod.exports.AiCharacterPostCard, { post: { ...post, body: ' ' }, author: character }));
assert.equal(empty, '');
// Exercise the real comment button handler for a text-only post.
const updates = [];
const requests = [];
let failLike = false;
const simulated = { exports: {} };
const fakeJsx = (type, props) => ({ type, props: props ?? {} });
new Function('require', 'module', 'exports', js)((id) => {
  if (id === 'react') return { ...React, useState: initial => [initial, value => updates.push(value)], useRef: initial => ({ current: initial }), useEffect() {} };
  if (id === 'react/jsx-runtime') return { jsx: fakeJsx, jsxs: fakeJsx };
  if (id === 'react-native') return native;
  if (id === '@expo/vector-icons') return { Ionicons: host('i') };
  if (id === 'expo-image') return { Image: host('div') };
  if (id === 'expo-video') return { useVideoPlayer: () => ({}), VideoView: host('div') };
  if (id === 'expo-router') return { useRouter: () => ({ push() { throw Error('Text-only posts use the character reply sheet'); } }) };
  if (id === '@/components/Icon') return { Icon: host('i') };
  if (id === '@/components/comments/CommentText') return { CommentText: host('span') };
  if (id === '@/lib/theme') return { useTheme: () => ({}) };
  if (id === '@/lib/feed') return { setPostLiked: async (...args) => { requests.push(['like', ...args]); if (failLike) throw Error('offline'); }, setPostSaved: async (...args) => requests.push(['save', ...args]) };
  if (id === '@/lib/restrictedActions') return { guardRestrictedAction: () => true };
  if (id === '@/store/feedStore') return { useFeedStore: { getState: () => ({ loadSaved: async () => {} }) } };
  throw new Error(`Unexpected import ${id}`);
}, simulated, simulated.exports);
function find(node, label) {
  if (!node || typeof node !== 'object') return undefined;
  if (node.props?.accessibilityLabel === label) return node;
  const children = node.props?.children;
  for (const child of Array.isArray(children) ? children : [children]) {
    const match = find(child, label);
    if (match) return match;
  }
}
const tree = simulated.exports.AiCharacterPostCard({ post, author: character });
find(tree, 'Comments').props.onPress();
assert.deepEqual(updates, [true], 'existing character replies open in their sheet');
(async () => {
  find(tree, 'Like').props.onPress();
  await new Promise(resolve => setImmediate(resolve));
  find(tree, 'Save').props.onPress();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(requests, [['like', 'p', true], ['save', 'p', true]]);
  updates.length = 0;
  failLike = true;
  find(tree, 'Like').props.onPress();
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(updates.includes(false), 'a failed like restores its original state');
  assert.ok(updates.some(value => typeof value === 'string' && value.includes('Try again')), 'a failed action tells the user');
  console.log('Text-only character card uses persistent like and save actions');
})().catch(error => { console.error(error); process.exitCode = 1; });
