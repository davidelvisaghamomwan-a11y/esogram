/**
 * Verified banner move checks.
 *
 * The profile page no longer renders the "You're Verified" banner; the
 * Esogram Premium page renders the same banner under its title. Verified users
 * keep the Manage button (same verified management screen); users who are not
 * verified see the "Get Verified" version. The small blue tick beside the
 * username stays in the profile header.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

function load(path, mocks) {
  const js = ts.transpileModule(fs.readFileSync(path, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ESNext,
      esModuleInterop: true,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText;
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', js)((id) => {
    if (!(id in mocks)) throw new Error(`Unexpected import ${id}`);
    return mocks[id];
  }, mod, mod.exports);
  return mod.exports;
}

const visitedPaths = [];
const { VerifiedProfileCard } = load('components/verified/VerifiedProfileCard.tsx', {
  'react/jsx-runtime': {
    jsx: (type, props) => ({ type, props }),
    jsxs: (type, props) => ({ type, props }),
    Fragment: 'Fragment',
  },
  '@expo/vector-icons': { Ionicons: 'Ionicons' },
  'react-native': {
    Pressable: 'Pressable',
    StyleSheet: { create: (styles) => styles },
    Text: 'Text',
    View: 'View',
  },
  '@/components/verified/BlueGradient': { BlueGradient: 'BlueGradient' },
  '@/utils/navigation': { go: (path) => visitedPaths.push(path) },
});

function render(props) {
  const tree = VerifiedProfileCard(props);
  const texts = [];
  const pressables = [];
  const icons = [];
  let gradient = null;
  const walk = (node) => {
    if (node == null || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (node.type === 'Text') texts.push(node.props.children);
    if (node.type === 'Pressable') pressables.push(node);
    if (node.type === 'Ionicons') icons.push(node);
    if (node.type === 'BlueGradient') gradient = node;
    if (node.props && 'children' in node.props) walk(node.props.children);
  };
  walk(tree);
  return { texts, pressables, icons, gradient };
}

// ---- Verified version: the same banner with Manage ------------------------
const verified = render({ username: 'davidelvisaghamomwan', verified: true });
assert.equal(verified.gradient.props.from, '#0095F6');
assert.equal(verified.gradient.props.to, '#7C3AED');
assert.ok(verified.texts.includes("You're Verified"));
assert.ok(
  verified.texts.some((text) => typeof text === 'string' && text.startsWith('@davidelvisaghamomwan · your blue tick shows everywhere your name appears.')),
  'verified banner names the account and the blue tick'
);
assert.equal(verified.icons.length, 1);
assert.equal(verified.icons[0].props.name, 'checkmark-circle');
assert.equal(verified.pressables.length, 1);
assert.equal(verified.pressables[0].props.accessibilityLabel, 'Manage verified subscription');
assert.equal(verified.pressables[0].props.children.props.children, 'Manage');
visitedPaths.length = 0;
verified.pressables[0].props.onPress();
assert.deepEqual(visitedPaths, ['/settings/verified/subscribe'], 'Manage opens the same verified management screen as before');

// ---- Not verified version: the same banner with Get Verified --------------
const unverified = render({ username: 'davidelvisaghamomwan', verified: false });
assert.equal(unverified.gradient.props.from, '#0095F6');
assert.equal(unverified.gradient.props.to, '#7C3AED');
assert.equal(unverified.texts[0], 'Get Verified');
assert.ok(
  unverified.texts.some((text) => typeof text === 'string' && text.startsWith('@davidelvisaghamomwan · get the blue tick that shows everywhere your name appears.')),
  'unverified banner invites the account to get the blue tick'
);
assert.equal(unverified.icons.length, 1);
assert.equal(unverified.icons[0].props.name, 'checkmark-circle');
assert.equal(unverified.pressables.length, 1);
assert.equal(unverified.pressables[0].props.accessibilityLabel, 'Get verified');
assert.equal(unverified.pressables[0].props.children.props.children, 'Get Verified');
visitedPaths.length = 0;
unverified.pressables[0].props.onPress();
assert.deepEqual(visitedPaths, ['/settings/verified'], 'Get Verified opens the verification screen');

// Both versions use the exact same card style (same height, padding and row).
assert.equal(verified.gradient.props.style[0].minHeight, 72);
assert.equal(verified.gradient.props.style[0].padding, 14);
assert.equal(verified.gradient.props.style[0].flexDirection, 'row');
assert.equal(verified.gradient.props.style[0], unverified.gradient.props.style[0], 'both versions share one card style');

// ---- Profile page: banner removed, tick stays ------------------------------
const profile = fs.readFileSync('components/profile/ProfileScreen.tsx', 'utf8');
assert.ok(!profile.includes('VerifiedProfileCard'), 'the profile page no longer imports or renders the verified banner');
assert.ok(!/isMe && verified/.test(profile), 'the profile page has no verified banner condition left');
assert.ok(profile.includes('<ProfileHeader'), 'the profile header stays in place');
assert.ok(!/verified\s*\?\s*<VerifiedProfileCard/.test(profile));

const header = fs.readFileSync('components/ProfileHeader.tsx', 'utf8');
assert.match(header, /showVerified\s*=\s*Boolean\(account\.isVerified\)/, 'the username tick still uses profile verification');
assert.match(header, /<VerifiedBadge[^>]*isVerified=\{showVerified\}/, 'the small blue tick beside the username stays');

for (const file of ['components/profile/ProfileScreen.tsx', 'app/(tabs)/profile.tsx', 'app/profile/[username]/index.tsx']) {
  if (!fs.existsSync(file)) continue;
  assert.ok(!fs.readFileSync(file, 'utf8').includes('VerifiedProfileCard'), `${file} does not show the verified banner`);
}

// ---- Premium page: banner under the title ---------------------------------
const premium = fs.readFileSync('app/settings/subscription.tsx', 'utf8');
const titleAt = premium.indexOf('>Esogram Premium<');
const bannerAt = premium.indexOf('<VerifiedProfileCard');
assert.ok(titleAt > 0, 'Esogram Premium title exists');
assert.ok(bannerAt > titleAt, 'the verified banner sits under the Esogram Premium title');
assert.match(premium, /<VerifiedProfileCard username=\{me\} verified=\{verified\}/);
assert.match(premium, /useProfileStore\(\(state\) => state\.me\)/, 'the banner names the signed-in account');
assert.match(premium, /useVerifiedStore\(\(state\) => state\.isVerified\)/, 'the banner follows the account verification state');
assert.ok(bannerAt < premium.indexOf('Current subscription'), 'the banner is at the top of the page, before the subscription panels');

console.log('Verified banner move checks passed: profile page, Premium page, verified and Get Verified versions.');
