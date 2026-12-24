const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const js = ts.transpileModule(fs.readFileSync('components/posts/ModerationDeleteDialog.tsx', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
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
const moduleMock = { exports: {} };
new Function('require', 'module', 'exports', js)((id) => {
  if (id === 'react') return react;
  if (id === 'react/jsx-runtime') return { jsx: node, jsxs: node };
  if (id === 'react-native') return { ActivityIndicator: 'ActivityIndicator', KeyboardAvoidingView: 'KeyboardAvoidingView', Modal: 'Modal', Platform: { OS: 'web' }, StyleSheet: { create: x => x, hairlineWidth: 1 }, Text: 'Text', TextInput: 'TextInput', View: 'View' };
  if (id === '@/components/SmartPressable') return { SmartPressable: 'Pressable' };
  if (id === '@/lib/theme') return { useTheme: () => ({ scrim: '#000', elevated: '#fff', border: '#ccc', text: '#111', textMuted: '#777', danger: '#f00' }) };
  throw new Error(`Unexpected import ${id}`);
}, moduleMock, moduleMock.exports);
function find(n, fn) {
  if (Array.isArray(n)) return n.map(v => find(v, fn)).find(Boolean);
  if (!n || typeof n !== 'object') return null;
  return fn(n) ? n : find(n.props?.children, fn);
}
let submitted = [], closed = 0, succeed = false;
const props = { visible: true, username: 'author', kind: 'post', onClose: () => { closed++; }, onDelete: async reason => { submitted.push(reason); return succeed; } };
function render() {
  cursor = 0; effects = [];
  const tree = moduleMock.exports.ModerationDeleteDialog(props);
  effects.forEach(effect => effect());
  return tree;
}
(async () => {
  let tree = render();
  assert.equal(find(tree, n => n.props?.accessibilityLabel === 'Delete post').props.disabled, true);
  find(tree, n => n.type === 'TextInput').props.onChangeText('  Community rules  ');
  tree = render();
  const button = find(tree, n => n.props?.accessibilityLabel === 'Delete post');
  assert.equal(button.props.disabled, false);
  button.props.onPress();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(submitted, ['Community rules']);
  assert.equal(closed, 0, 'failure keeps the reason dialog open');
  tree = render();
  assert.ok(find(tree, n => n.props?.accessibilityRole === 'alert'));
  succeed = true;
  find(tree, n => n.props?.accessibilityLabel === 'Delete post').props.onPress();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(closed, 1, 'a confirmed deletion closes the dialog');
  console.log('Moderator dialog requires a reason and retains it after failures');
})().catch(error => { console.error(error); process.exitCode = 1; });
