const assert = require('node:assert/strict');
const fs = require('node:fs');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const ts = require('typescript');
const js = ts.transpileModule(fs.readFileSync('components/reels/ReelOptionsSheet.tsx', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
const mod = { exports: {} };
new Function('require', 'module', 'exports', js)((id) => {
  if (id === 'react/jsx-runtime') return require(id);
  if (id === '@expo/vector-icons') return { Ionicons: () => null };
  if (id === '@/lib/reels') return { reelTimeAgo: () => '' };
  if (id === './ReelSheet') return {
    ReelSheet: ({ children }) => React.createElement('div', null, children),
    ReelSheetRow: ({ label }) => React.createElement('span', null, label),
  };
  throw new Error(`Unexpected import ${id}`);
}, mod, mod.exports);
const render = (isOwn, canModerate) => renderToStaticMarkup(React.createElement(mod.exports.ReelOptionsSheet, {
  reel: { username: 'author', audio: { name: 'audio' } }, isOwn, canModerate,
}));
const viewer = render(false, false);
assert.doesNotMatch(viewer, /Delete reel/);
assert.match(viewer, /Report/);
const staff = render(false, true);
assert.match(staff, /Delete reel as moderator/);
assert.match(staff, /Report/);
assert.doesNotMatch(staff, /Archive|Privacy settings|>Edit</);
const own = render(true, true);
assert.match(own, />Delete reel</);
assert.doesNotMatch(own, /Delete reel as moderator/);
assert.match(own, /Archive/);
console.log('Reel options respect owner and moderator roles');
