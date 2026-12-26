const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

function loadTs(path, extra = {}) {
  const source = fs.readFileSync(path, 'utf8');
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const moduleMock = { exports: {} };
  new Function('require', 'module', 'exports', js)((id) => {
    if (extra[id]) return extra[id];
    throw new Error(`Unexpected import ${id}`);
  }, moduleMock, moduleMock.exports);
  return moduleMock.exports;
}

const reasons = loadTs('lib/moderationReasons.ts');
const list = reasons.MODERATION_REASONS;
assert.deepEqual([...list], [
  'Nudity / sexual content',
  'Violence / graphic content',
  'Hate speech / harassment / bullying',
  'Spam / scam / misleading',
  'Copyright infringement',
  'Misinformation',
  'Self-harm content',
  'Illegal activity / dangerous acts',
  'Privacy violation / impersonation',
  'Other',
]);
assert.equal(reasons.formatModerationNotice('post', list[0]), 'Your post was removed: Nudity / sexual content.');
assert.equal(reasons.formatModerationNotice('post', list[0], 'Shows explicit content'), 'Your post was removed: Nudity / sexual content. Shows explicit content');
assert.equal(reasons.formatModerationNotice('reel', 'Other', 'Not allowed here'), 'Your reel was removed: Other. Not allowed here');
assert.equal(reasons.canSubmitModerationReason(null, ''), false);
assert.equal(reasons.canSubmitModerationReason(list[0], ''), true);
assert.equal(reasons.canSubmitModerationReason('Other', '   '), false);
assert.equal(reasons.canSubmitModerationReason('Other', 'Details'), true);

// Dialog: selecting a reason enables Delete; Other needs a note; note is sent with reason.
const slots = [];
let cursor = 0;
let effects = [];
const react = {
  useState(initial) {
    const i = cursor++;
    if (!slots[i]) slots[i] = { value: initial };
    return [slots[i].value, value => { slots[i].value = value; }];
  },
  useEffect(effect, deps) {
    const i = cursor++;
    if (!slots[i] || deps.some((value, n) => slots[i].deps[n] !== value)) {
      slots[i] = { deps };
      effects.push(effect);
    }
  },
};
const node = (type, props) => ({ type, props: props ?? {} });
const theme = { scrim: '#000', elevated: '#fff', border: '#ccc', text: '#111', textMuted: '#777', danger: '#f00', accent: '#08f' };
const dialog = loadTs('components/posts/ModerationDeleteDialog.tsx', {
  react,
  'react/jsx-runtime': { jsx: node, jsxs: node },
  'react-native': { ActivityIndicator: 'ActivityIndicator', KeyboardAvoidingView: 'KeyboardAvoidingView', Modal: 'Modal', Platform: { OS: 'web' }, ScrollView: 'ScrollView', StyleSheet: { create: x => x, hairlineWidth: 1 }, Text: 'Text', TextInput: 'TextInput', View: 'View' },
  '@/components/SmartPressable': { SmartPressable: 'Pressable' },
  '@/lib/theme': { useTheme: () => theme },
  '@/lib/moderationReasons': reasons,
  '@expo/vector-icons': { Ionicons: 'Ionicons' },
});

function find(n, fn) {
  if (Array.isArray(n)) {
    for (const v of n) { const hit = find(v, fn); if (hit) return hit; }
    return null;
  }
  if (!n || typeof n !== 'object') return null;
  if (fn(n)) return n;
  return find(n.props?.children, fn);
}
function findAll(n, fn, out = []) {
  if (Array.isArray(n)) { n.forEach(v => findAll(v, fn, out)); return out; }
  if (!n || typeof n !== 'object') return out;
  if (fn(n)) out.push(n);
  if (n.props?.children) findAll(n.props.children, fn, out);
  return out;
}
let submitted = [], closed = 0, succeed = false;
const props = { visible: true, username: 'author', kind: 'post', onClose: () => { closed++; }, onDelete: async (reason, note) => { submitted.push({ reason, note }); return succeed; } };
function render() {
  cursor = 0; effects = [];
  const tree = dialog.ModerationDeleteDialog(props);
  effects.forEach(effect => effect());
  return tree;
}
const press = (tree, label) => findAll(tree, n => n.props?.accessibilityLabel === label).find(n => n.type === 'Pressable') ?? find(tree, n => n.props?.accessibilityLabel === label);

(async () => {
  let tree = render();
  assert.equal(press(tree, 'Delete post').props.disabled, true, 'Delete is disabled before a reason is picked');
  assert.equal(findAll(tree, n => n.props?.accessibilityRole === 'radio').length, 10, 'all preset reasons are shown');

  press(tree, list[3]).props.onPress();
  tree = render();
  assert.equal(press(tree, 'Delete post').props.disabled, false, 'picking a preset reason enables Delete');
  press(tree, 'Delete post').props.onPress();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(submitted, [{ reason: list[3], note: undefined }]);
  assert.equal(closed, 0, 'failure keeps the reason dialog open');
  tree = render();
  assert.ok(find(tree, n => n.props?.accessibilityRole === 'alert'));

  press(tree, 'Other').props.onPress();
  tree = render();
  assert.equal(press(tree, 'Delete post').props.disabled, true, 'Other keeps Delete disabled without a note');
  find(tree, n => n.type === 'TextInput').props.onChangeText('Custom reason');
  tree = render();
  assert.equal(press(tree, 'Delete post').props.disabled, false);
  succeed = true;
  press(tree, 'Delete post').props.onPress();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(submitted[1], { reason: 'Other', note: 'Custom reason' });
  assert.equal(closed, 1, 'a confirmed deletion closes the dialog');
  console.log('Moderator dialog uses the preset reason list, requires a note for Other, and closes on success');
})().catch(error => { console.error(error); process.exitCode = 1; });
