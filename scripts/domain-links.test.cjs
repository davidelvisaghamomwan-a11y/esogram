const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
function load(path, modules = {}) {
  const js = ts.transpileModule(fs.readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', js)((id) => {
    if (!(id in modules)) throw new Error(`Unexpected import: ${id}`);
    return modules[id];
  }, mod, mod.exports);
  return mod.exports;
}
const deep = load('utils/deepLink.ts');
const account = load('utils/accountDeepLink.ts', { '@/utils/deepLink': deep });
const live = load('utils/liveDeepLink.ts', { '@/utils/deepLink': deep });
const privacy = load('utils/privateDeepLink.ts');
for (const host of ['esogram.com', 'www.esogram.com', 'esogram.app', 'www.esogram.app']) {
  assert.equal(deep.parseDeepLink(`https://${host}/post/123`)?.path, '/post/123');
  assert.equal(deep.parseDeepLink(`https://${host}/reel/456`)?.path, '/reel/456');
  assert.equal(deep.parseDeepLink(`https://${host}/premium`)?.path, '/premium');
  assert.equal(account.parseAccountLink(`https://${host}/settings/account`)?.path, '/settings/account');
  assert.equal(live.parseLiveLink(`https://${host}/live/123`)?.path, '/live/123');
  assert.equal(privacy.parsePrivateLink(`https://${host}/profile/alice`)?.path, '/profile/alice');
}
for (const host of ['esogram.com.evil.example', 'esogram.app.evil.example', 'evil-esogram.com']) {
  assert.equal(deep.parseDeepLink(`https://${host}/post/123`), null);
  assert.equal(account.parseAccountLink(`https://${host}/settings/account`), null);
  assert.equal(live.parseLiveLink(`https://${host}/live/123`), null);
  assert.equal(privacy.parsePrivateLink(`https://${host}/profile/alice`), null);
}
assert.equal(deep.parseDeepLink('esogram://post/123')?.path, '/post/123');
assert.equal(deep.parseDeepLink('esogram://premium')?.path, '/premium');
assert.equal(deep.parseDeepLink('https://esogram.com/'), null, 'the root uses normal session restoration');
for (const host of ['esogram.com', 'esogram.app']) {
  assert.equal(deep.parseDeepLink(`https://${host}/help/terms`)?.path, '/help/terms', 'Terms of Use keeps its route');
  assert.equal(deep.parseDeepLink(`https://${host}/help/guidelines`)?.path, '/help/guidelines', 'Community Guidelines keeps its route');
  assert.equal(deep.parseDeepLink(`https://${host}/help`)?.path, '/help', 'Help Center keeps its route');
  assert.equal(deep.parseDeepLink(`https://${host}/help/article/reset-password`)?.path, '/help/article/reset-password', 'Help article keeps its route');
  assert.equal(deep.parseDeepLink(`https://${host}/help/diagnostics`)?.path, '/help/diagnostics', 'Help diagnostics keeps its route');
  assert.equal(deep.parseDeepLink(`https://${host}/help/report-problem`)?.path, '/help/report-problem', 'Report a Problem keeps its route');
}
assert.equal(deep.parseDeepLink('esogram://help/terms')?.path, '/help/terms', 'native Help terms link keeps its route');
assert.equal(deep.generateProfileLink('alice'), 'https://esogram.com/profile/alice');
assert.equal(live.shareLiveLink('123'), 'https://esogram.com/live/123');
assert.equal(privacy.shareProfileUrl('alice'), 'https://esogram.com/profile/alice');
const app = JSON.parse(fs.readFileSync('app.json', 'utf8')).expo;
const hosts = app.android.intentFilters.flatMap(filter => filter.data ?? []).filter(data => data.scheme === 'https').map(data => data.host);
for (const host of ['esogram.com', 'www.esogram.com']) assert(hosts.includes(host), `missing Android intent host ${host}`);
assert(!hosts.includes('esogram.app'), 'the unresolved legacy host would prevent Android 11 verification');
const manifest = { manifest: { application: [{ activity: [{ $: { 'android:name': '.MainActivity' }, 'intent-filter': [] }] }] } };
require('@expo/config-plugins').AndroidConfig.IntentFilters.setAndroidIntentFilters(app, manifest);
const generated = manifest.manifest.application[0].activity[0]['intent-filter'];
const verified = generated.find(filter => filter.$?.['android:autoVerify'] === 'true');
assert(verified, 'Expo must generate an auto-verified Android intent filter');
assert.deepEqual(verified.data.map(data => data.$['android:host']).sort(), ['esogram-fa6c6.firebaseapp.com', 'esogram.com', 'www.esogram.com']);
const [association] = JSON.parse(fs.readFileSync('public/.well-known/assetlinks.json', 'utf8'));
assert.equal(association.target.package_name, app.android.package);
assert(association.relation.includes('delegate_permission/common.handle_all_urls'));
assert(association.target.sha256_cert_fingerprints.every(value => /^(?:[0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(value)));
console.log('Domain links: new and legacy URLs, foreign hosts, and Android association passed');
