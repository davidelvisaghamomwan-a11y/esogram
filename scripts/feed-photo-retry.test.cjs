const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

const js = ts.transpileModule(fs.readFileSync('components/posts/FeedPhoto.tsx', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
const slots = [];
let cursor = 0;
let pendingEffects = [];
const react = {
  useState(initial) {
    const index = cursor++;
    if (!slots[index]) slots[index] = { value: typeof initial === 'function' ? initial() : initial };
    return [slots[index].value, next => { slots[index].value = typeof next === 'function' ? next(slots[index].value) : next; }];
  },
  useRef(initial) {
    const index = cursor++;
    if (!slots[index]) slots[index] = { current: initial };
    return slots[index];
  },
  useEffect(effect, deps) {
    const index = cursor++;
    if (!slots[index] || deps.some((value, i) => value !== slots[index].deps[i])) {
      const previous = slots[index];
      slots[index] = { deps };
      pendingEffects.push(() => { previous?.cleanup?.(); slots[index].cleanup = effect(); });
    }
  },
};
const element = (type, props) => ({ type, props: props ?? {} });
const animation = () => ({ start() {}, stop() {} });
const native = {
  View: 'View', Text: 'Text',
  Animated: { Value: class {}, View: 'AnimatedView', loop: animation, sequence: animation, timing: animation },
  StyleSheet: { absoluteFill: {}, absoluteFillObject: {}, hairlineWidth: 1, create: styles => styles },
};
const moduleMock = { exports: {} };
new Function('require', 'module', 'exports', js)((id) => {
  if (id === 'react') return react;
  if (id === 'react/jsx-runtime') return { jsx: element, jsxs: element };
  if (id === 'react-native') return native;
  if (id === 'expo-image') return { Image: 'Image' };
  if (id === '@/components/SmartPressable') return { SmartPressable: 'Pressable' };
  if (id === '@expo/vector-icons') return { Ionicons: 'Icon' };
  if (id === '@/lib/feed') return { toImageSource: value => ({ uri: value, headers: { Authorization: 'Bearer fixture' } }) };
  throw new Error(`Unexpected import: ${id}`);
}, moduleMock, moduleMock.exports);
function render(source = 'https://example.test/a.webp', placeholder = 'https://example.test/thumb.jpg', fallback) {
  cursor = 0;
  pendingEffects = [];
  const tree = moduleMock.exports.FeedPhoto({ source, placeholder, fallback });
  for (const effect of pendingEffects) effect();
  return tree;
}
function find(node, predicate) {
  if (Array.isArray(node)) return node.map(child => find(child, predicate)).find(Boolean);
  if (!node || typeof node !== 'object') return null;
  if (predicate(node)) return node;
  return find(node.props?.children, predicate);
}
const originalSetTimeout = global.setTimeout;
const originalClearTimeout = global.clearTimeout;
let timers = [];
global.setTimeout = callback => { const timer = { callback }; timers.push(timer); return timer; };
global.clearTimeout = timer => { timers = timers.filter(item => item !== timer); };
try {
  let tree = render();
  let image = find(tree, node => node.type === 'Image');
  assert.equal(image.props.cachePolicy, 'memory-disk');
  assert.equal(image.props.source.uri, 'https://example.test/a.webp');
  assert.deepEqual(image.props.source.headers, { Authorization: 'Bearer fixture' });
  assert.equal(image.props.placeholder.uri, 'https://example.test/thumb.jpg');
  image.props.onError();
  assert.equal(timers.length, 1);
  timers.shift().callback();
  tree = render();
  image = find(tree, node => node.type === 'Image');
  assert.equal(image.props.cachePolicy, 'none', 'automatic retries bypass the failed image cache');
  image.props.onError();
  timers.shift().callback();
  tree = render();
  find(tree, node => node.type === 'Image').props.onError();
  tree = render();
  image = find(tree, node => node.type === 'Image');
  assert.equal(image.props.source.uri, 'https://example.test/thumb.jpg', 'a failed full photo falls back to the JPEG thumbnail');
  assert.equal(image.props.placeholder, undefined, 'the fallback is not drawn as its own placeholder');
  assert.ok(!find(tree, node => node.props?.accessibilityLabel === 'Retry loading the photo'), 'no error card while the fallback loads');
  image.props.onLoad();
  tree = render();
  assert.ok(!find(tree, node => node.props?.accessibilityLabel === 'Retry loading the photo'), 'the fallback photo stays visible');

  // When both the full file and the thumbnail fail, show Retry and start over
  // from the full file with the cache bypassed.
  tree = render();
  for (let pass = 0; pass < 2; pass += 1) {
    for (let i = 0; i < 3; i += 1) {
      find(tree, node => node.type === 'Image').props.onError();
      if (timers.length) timers.shift().callback();
      tree = render();
    }
  }
  const retry = find(tree, node => node.props?.accessibilityLabel === 'Retry loading the photo');
  assert.ok(retry, 'show Retry after both the full file and fallback attempts fail');
  retry.props.onPress();
  tree = render();
  image = find(tree, node => node.type === 'Image');
  assert.equal(image.props.source.uri, 'https://example.test/a.webp', 'Retry returns to the full photo');
  assert.equal(image.props.cachePolicy, 'none', 'manual retry bypasses the cache');

  // A photo with a 1080 px preview tries the preview before the small thumbnail.
  tree = render('https://example.test/full.webp', 'https://example.test/thumb.jpg', 'https://example.test/preview.jpg');
  for (let i = 0; i < 3; i += 1) {
    find(tree, node => node.type === 'Image').props.onError();
    if (timers.length) timers.shift().callback();
    tree = render('https://example.test/full.webp', 'https://example.test/thumb.jpg', 'https://example.test/preview.jpg');
  }
  image = find(tree, node => node.type === 'Image');
  assert.equal(image.props.source.uri, 'https://example.test/preview.jpg', 'the JPEG preview is tried before the thumbnail');
  assert.equal(image.props.placeholder.uri, 'https://example.test/thumb.jpg');

  tree = render('https://example.test/b.jpg');
  tree = render('https://example.test/b.jpg');
  assert.equal(find(tree, node => node.type === 'Image').props.cachePolicy, 'memory-disk', 'a new image gets normal caching');
  console.log('Feed photos retry, fall back to JPEG, and only then show Retry');
} finally {
  global.setTimeout = originalSetTimeout;
  global.clearTimeout = originalClearTimeout;
}
