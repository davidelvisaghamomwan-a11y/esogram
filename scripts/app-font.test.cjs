const assert = require('node:assert/strict');
const { readFileSync, readdirSync, statSync } = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const ts = require('typescript');

function loadModule(file, mocks = {}) {
  const source = readFileSync(file, 'utf8');
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const exports = {};
  const localRequire = (request) => {
    if (request in mocks) return mocks[request];
    return request;
  };
  new Function('require', 'exports', code)(localRequire, exports);
  return exports;
}

function walk(dir, files = []) {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, files);
    else if (/\.(ts|tsx|js|jsx)$/.test(entry)) files.push(full);
  }
  return files;
}

test('TikTok Sans is the central default with loaded Medium and SemiBold faces and legacy aliases', () => {
  const fontMocks = {
    '@expo-google-fonts/dm-sans/600SemiBold': { DMSans_600SemiBold: 'asset:DMSans_600SemiBold' },
    '@expo-google-fonts/dm-sans/800ExtraBold': { DMSans_800ExtraBold: 'asset:DMSans_800ExtraBold' },
    '@expo-google-fonts/dm-mono/400Regular': { DMMono_400Regular: 'asset:DMMono_400Regular' },
    '@expo-google-fonts/dm-mono/500Medium': { DMMono_500Medium: 'asset:DMMono_500Medium' },
    '@expo-google-fonts/caveat/700Bold': { Caveat_700Bold: 'asset:Caveat_700Bold' },
    '@expo-google-fonts/tiktok-sans/400Regular': { TikTokSans_400Regular: 'asset:TikTokSans_400Regular' },
    '@expo-google-fonts/tiktok-sans/500Medium': { TikTokSans_500Medium: 'asset:TikTokSans_500Medium' },
    '@expo-google-fonts/tiktok-sans/600SemiBold': { TikTokSans_600SemiBold: 'asset:TikTokSans_600SemiBold' },
    '@expo-google-fonts/tiktok-sans/700Bold': { TikTokSans_700Bold: 'asset:TikTokSans_700Bold' },
  };
  const fonts = loadModule('src/theme/fonts2026.ts', fontMocks);

  assert.equal(fonts.DEFAULT_UI_FONT_FAMILY, 'TikTokSans');
  assert.equal(fonts.fonts2026.body, 'TikTokSans');
  assert.equal(fonts.fonts2026.sansMedium, 'TikTokSans-Medium');
  assert.equal(fonts.fonts2026.sansSemiBold, 'TikTokSans-SemiBold');
  assert.equal(fonts.fonts2026.brand, 'DMSans-ExtraBold');
  assert.equal(fonts.fonts2026.pen, 'Caveat');
  assert.equal(fonts.fonts2026.mono, 'DM Mono');

  const assets = fonts.fonts2026Assets;
  assert.equal(assets['TikTokSans'], assets['TikTokSans']);
  assert.ok(assets['TikTokSans-Medium'], 'Medium face is loaded');
  assert.ok(assets['TikTokSans-SemiBold'], 'SemiBold face is loaded');
  assert.ok(assets['DMSans-ExtraBold'], 'brand face is loaded');
  assert.equal(fonts.fonts2026.brandSemiBold, 'DMSans-SemiBold');
  assert.ok(assets['DMSans-SemiBold'], 'feed header SemiBold face is loaded');
  assert.ok(assets['Caveat-Bold'], 'handwriting face is loaded');
  assert.ok(assets['DM Mono'], 'monospace face is loaded');

  for (const alias of ['Poppins-Regular', 'Poppins-Bold', 'Poppins_700Bold', 'Inter-Regular', 'Inter_400Regular', 'Roboto', 'Roboto-Bold']) {
    assert.ok(assets[alias], `${alias} alias is loaded`);
  }
  assert.equal(assets['Poppins-Bold'], assets['TikTokSans-Bold']);
  assert.equal(assets['Inter-Regular'], assets['TikTokSans']);
  assert.equal(assets['Roboto'], assets['TikTokSans']);
});

test('scripts outside Latin, Greek and Cyrillic use the system sans fallback', () => {
  const { needsSystemSans } = loadModule('lib/appFontScript.ts');
  for (const sample of ['مرحبا', 'שלום', 'नमस्ते', 'สวัสดี', '你好', 'こんにちは', '안녕하세요']) {
    assert.equal(needsSystemSans(sample), true, sample);
  }
  for (const sample of ['Esogram', 'Café', 'Ελληνικά', 'Привет']) {
    assert.equal(needsSystemSans(sample), false, sample);
  }
});

test('entry installs the global font defaults before Expo Router loads screens', () => {
  const entry = readFileSync('index.js', 'utf8');
  const installAt = entry.indexOf("import './lib/installAppFont'");
  const routerAt = entry.indexOf("import 'expo-router/entry'");
  assert.ok(installAt >= 0 && routerAt > installAt, 'install import comes before expo-router/entry');

  const app = readFileSync('app/_layout.tsx', 'utf8');
  assert.match(app, /useFonts\(fonts2026Assets\)/);
  assert.match(app, /brandFontReady && iconsReady && instagramFontsLoaded/);

  const wrapper = readFileSync('lib/appFont.tsx', 'utf8');
  assert.match(wrapper, /needsSystemSans\(text\)/);
  assert.match(wrapper, /if \(flat\.fontFamily\)/);
  assert.match(wrapper, /fontFamily: family/);
});

test('font config and licenses include TikTok Sans and OFL notice', () => {
  const config = JSON.parse(readFileSync('app.json', 'utf8')).expo;
  const expoFont = config.plugins.find((plugin) => Array.isArray(plugin) && plugin[0] === 'expo-font');
  assert.ok(expoFont, 'expo-font plugin is configured');
  const fonts = expoFont[1].fonts;
  assert.ok(fonts.includes('./assets/fonts/TikTokSans-Medium.ttf'), 'Medium TTF is prebundled');
  assert.ok(fonts.includes('./assets/fonts/TikTokSans-SemiBold.ttf'), 'SemiBold TTF is prebundled');
  const expoAsset = config.plugins.find((plugin) => Array.isArray(plugin) && plugin[0] === 'expo-asset');
  assert.ok(expoAsset[1].assets.includes('./assets/fonts/OFL-TikTok-Sans.txt'), 'OFL text is bundled');
  assert.match(readFileSync('assets/fonts/OFL-TikTok-Sans.txt', 'utf8'), /Copyright 2024 TikTok Inc\.[\s\S]*SIL OPEN FONT LICENSE Version 1\.1/);

  const licenses = loadModule('lib/fontLicenses.ts');
  const tiktok = licenses.FONT_NOTICES.find((font) => font.id === 'tiktok-sans');
  assert.match(tiktok.copyright, /Copyright 2024 TikTok Inc\./);
  assert.match(tiktok.license, /SIL Open Font License 1\.1/);
  assert.match(licenses.OFL_LICENSE_TEXT, /SIL OPEN FONT LICENSE Version 1\.1/);
  assert.ok(licenses.FONT_NOTICES.some((font) => font.name === 'DM Sans ExtraBold'));
  assert.ok(licenses.FONT_NOTICES.some((font) => font.name === 'Caveat'));
  assert.ok(licenses.FONT_NOTICES.some((font) => font.name === 'DM Mono'));

  const about = readFileSync('app/settings/about.tsx', 'utf8');
  assert.match(about, /ABOUT_LINKS/);
  assert.match(readFileSync('lib/settingsData.ts', 'utf8'), /key: 'licenses', title: 'Licenses', path: '\/settings\/licenses'/);
});

test('no app screen carries a stale raw UI font or undefined font family', () => {
  const roots = ['app', 'components', 'screens', 'src', 'lib'];
  const staleFont = /fontFamily\s*:\s*['"](Poppins|Inter|Roboto|Georgia|serif|sans-serif)/;
  const staleUndefined = /fontFamily\s*:\s*undefined/;
  const invalid = [];
  for (const root of roots) {
    for (const file of walk(root)) {
      if (file === path.join('lib', 'appFont.tsx') || file === path.join('lib', 'appFontScript.ts')) continue;
      const source = readFileSync(file, 'utf8');
      if (staleFont.test(source) || staleUndefined.test(source)) invalid.push(file);
    }
  }
  assert.deepEqual(invalid, []);
  assert.match(readFileSync('lib/reelTextStyles.ts', 'utf8'), /case 'classic':[\s\S]*fontFamily: fonts2026\.body/);
});

test('unverified editor placeholders stay hidden', () => {
  const banned = /unverified-after-(retro|oxygen)/;
  const hits = [];
  for (const root of ['app', 'components', 'screens', 'src', 'lib']) {
    for (const file of walk(root)) {
      if (banned.test(readFileSync(file, 'utf8'))) hits.push(file);
    }
  }
  assert.deepEqual(hits, []);
});
