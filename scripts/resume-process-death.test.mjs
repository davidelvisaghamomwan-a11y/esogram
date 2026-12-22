import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';

const read = (path) => readFileSync(path, 'utf8');
const transpile = (source) => ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
}).outputText;

function loadResume(storage) {
  const mod = { exports: {} };
  const source = transpile(read('lib/resumeState.ts'));
  const asyncStorage = {
    getItem: async (key) => storage.get(key) ?? null,
    setItem: async (key, value) => { storage.set(key, value); },
    removeItem: async (key) => { storage.delete(key); },
  };
  new Function('require', 'module', 'exports', source)((name) => {
    if (name === '@react-native-async-storage/async-storage') return { __esModule: true, default: asyncStorage };
    throw new Error(`Unexpected import ${name}`);
  }, mod, mod.exports);
  return mod.exports;
}

function loadRouteHelper() {
  const mod = { exports: {} };
  new Function('module', 'exports', transpile(read('lib/resumeRoute.ts')))(mod, mod.exports);
  return mod.exports;
}

test('resume state rejects inline bitmaps and oversized payloads', () => {
  const storage = new Map();
  const resume = loadResume(storage);
  assert.equal(resume.isResumeValueSafe({ uri: 'data:image/jpeg;base64,AAAA' }), false);
  assert.equal(resume.isResumeValueSafe({ uri: 'file:///photo.jpg' }), true);
  assert.equal(resume.isResumeValueSafe({ text: 'x '.repeat(resume.RESUME_STATE_MAX_CHARS) }), false);
  assert.equal(resume.saveResumeSection('crop', { uri: 'data:image/png;base64,abc' }), false);
  assert.equal(resume.getResumeSection('crop'), undefined);
});

test('resume state survives a process kill with only small JSON', async () => {
  const storage = new Map();
  const first = loadResume(storage);
  await first.hydrateResumeState();
  assert.equal(first.saveResumeSection('feed', { offset: 1840 }), true);
  assert.equal(first.saveResumeSection('route', { path: '/direct/t/thread-7', at: 123 }), true);
  first.saveResumeSection('crop', { uri: 'file:///cache/photo.jpg', shape: '4:5', zoom: 1.8, offsetX: 12, offsetY: -9 });
  first.saveResumeSection('dmDraft', { threadId: 'thread-7', text: 'unsent private draft' });
  first.saveResumeSection('picker', { selected: [{ id: 'photo-1', uri: 'file:///photo-1.jpg', edit: { cropRatio: '1:1' } }] });
  await first.flushResumeState();

  const raw = storage.get(first.RESUME_STATE_KEY);
  assert.ok(raw && raw.length < 20_000, 'stored resume state stays tiny');
  assert.doesNotMatch(raw, /data:image|base64,/);

  const second = loadResume(storage);
  await second.hydrateResumeState();
  assert.equal(second.getResumeSection('feed').offset, 1840);
  assert.equal(second.getResumeSection('route').path, '/direct/t/thread-7');
  assert.equal(second.getResumeSection('crop').zoom, 1.8);
  assert.equal(second.getResumeSection('dmDraft').text, 'unsent private draft');
  assert.equal(second.getResumeSection('picker').selected[0].uri, 'file:///photo-1.jpg');
});

test('pre-hydration screen defaults never erase the saved screen, feed or crop', async () => {
  const storage = new Map();
  const first = loadResume(storage);
  await first.hydrateResumeState();
  first.saveResumeSection('route', { path: '/direct/t/thread-9', at: 50 });
  first.saveResumeSection('feed', { offset: 2200 });
  first.saveResumeSection('crop', { uri: 'file:///photo.jpg', shape: '4:5', zoom: 2 });
  await first.flushResumeState();

  const second = loadResume(storage);
  // First render writes defaults before AsyncStorage finishes loading.
  second.saveResumeSection('route', { path: '/home', at: 99 });
  second.saveResumeSection('feed', { offset: 0 });
  second.saveResumeSection('crop', { uri: 'file:///photo.jpg', shape: 'original', zoom: 1 });
  await second.hydrateResumeState();
  assert.equal(second.getResumeSection('route').path, '/direct/t/thread-9');
  assert.equal(second.getResumeSection('feed').offset, 2200);
  assert.equal(second.getResumeSection('crop').shape, '4:5');

  // Changes after hydration do win.
  second.saveResumeSection('feed', { offset: 300 });
  assert.equal(second.getResumeSection('feed').offset, 300);
});

test('corrupt resume state never crashes startup', async () => {
  const storage = new Map();
  const first = loadResume(storage);
  storage.set(first.RESUME_STATE_KEY, '{bad json');
  await first.hydrateResumeState();
  assert.equal(first.getResumeSection('feed'), undefined);
  assert.equal(first.getResumeSection('route'), undefined);

  const second = loadResume(storage);
  storage.set(second.RESUME_STATE_KEY, JSON.stringify({ route: { path: 'https://evil.test' }, crop: { uri: 'data:image/png;base64,abc' }, feed: { offset: 'NaN' } }));
  await second.hydrateResumeState();
  assert.equal(second.getResumeSection('route'), undefined);
  assert.equal(second.getResumeSection('crop'), undefined);
  assert.equal(second.getResumeSection('feed')?.offset ?? 0, 0);
});

test('resume time buckets cover 30s, 1m, 2m, 5m and 15m returns', () => {
  const resume = loadResume(new Map());
  assert.equal(resume.resumeBackgroundBucket(29_600), '5-30s');
  assert.equal(resume.resumeBackgroundBucket(60_000), '30-60s');
  assert.equal(resume.resumeBackgroundBucket(120_000), '1-5min');
  assert.equal(resume.resumeBackgroundBucket(300_000), '5-15min');
  assert.equal(resume.resumeBackgroundBucket(900_000), '15min+');
  assert.equal(resume.shouldUseLongResume(59_999), false);
  assert.equal(resume.shouldUseLongResume(60_000), true);
});

test('last-screen restore skips auth, malformed links and oversized routes', () => {
  const route = loadRouteHelper();
  assert.equal(route.isRestorablePath('/home'), true);
  assert.equal(route.isRestorablePath('/direct/t/thread-7'), true);
  assert.equal(route.isRestorablePath('/create-flow/editor'), true);
  assert.equal(route.isRestorablePath('/login'), false);
  assert.equal(route.isRestorablePath('/verify-email'), false);
  assert.equal(route.isRestorablePath('/account/suspended'), false);
  assert.equal(route.isRestorablePath('//evil.test'), false);
  assert.equal(route.isRestorablePath('/photo?uri=data:image/png;base64,abc'), false);
  assert.equal(route.compactRoute('/create-flow/crop', { uri: 'data:image/png;base64,abc', createdAt: 1 }), '/create-flow/crop?createdAt=1');
  assert.deepEqual(route.splitRoute('/create-flow/crop?uri=file%3A%2F%2F%2Fphoto.jpg'), {
    pathname: '/create-flow/crop', params: { uri: 'file:///photo.jpg' },
  });
  route.noteExplicitNavigation();
  assert.equal(route.hasRecentExplicitNavigation(), true);
});

test('long background persists screen state, releases audio and restores exact drafts', () => {
  const layout = read('app/_layout.tsx');
  assert.match(layout, /installGlobalErrorHandler\(\)/, 'global JS error capture starts while the module loads');
  assert.match(layout, /hydrateResumeState\(\)\.catch/, 'resume JSON starts loading before screens mount');
  assert.match(layout, /void flushResumeState\(\);/, 'background writes resume JSON immediately');
  assert.match(layout, /trackResumeStarted\(awayMs, bucket\)/, 'resume start is recorded for native crash detection');
  assert.match(layout, /trackResumeFrame\(awayMs, bucket\)/, 'first painted resume frame closes the marker');
  assert.match(layout, /saveResumeSection\('route', \{ path: compactRoute\(pathname\), at: Date\.now\(\) \}\)/, 'current route is saved as a tiny string');
  assert.match(layout, /hasRecentExplicitNavigation\(\)/, 'notification taps and deep links win over route restore');
  assert.match(layout, /const saved = savedRouteRef\.current;/, 'saved route is captured before launch can overwrite it');
  assert.match(layout, /router\.replace\(saved as Href\)/, 'safe saved route reopens after process death');
  assert.match(layout, /if \(pathname !== '\/home' && pathname !== '\/' && pathname !== '\/feed'\) return;/, 'route restore never overrides auth/onboarding pages');

  const home = read('app/(tabs)/home.jsx');
  assert.match(home, /saveResumeSection\('feed', \{ offset: homeScrollOffset\.current \}\)/, 'feed offset saved on background');
  assert.match(home, /const saved = getResumeSection\('feed'\)\?\.offset;/, 'feed offset read after process restart');
  assert.match(home, /onContentSizeChange=\{\(\) => \{[\s\S]*?applyFeedOffset\(offset\);/, 'saved feed offset applies after posts draw');
  assert.match(home, /void flushResumeState\(\);/, 'feed flushes its offset on background');

  const dm = read('store/dmStore.ts');
  assert.match(dm, /const DM_DRAFTS_KEY = 'esogram\.dm\.drafts\.v1';/);
  assert.match(dm, /AsyncStorage\.setItem\(DM_DRAFTS_KEY, JSON\.stringify\(get\(\)\.drafts\)\)/, 'each draft keystroke has its own tiny durable write');
  assert.match(dm, /drafts: \{ \.\.\.\(saved\.drafts \?\? \{\}\), \.\.\.dedicated, \.\.\.state\.drafts \}/, 'hydration merges disk drafts without overwriting live typing');
  const chat = read('app/direct/t/[threadId]/index.tsx');
  assert.match(chat, /draftDirty\.current = true;[\s\S]*?setText\(value\);[\s\S]*?setDraft\(threadId, value\);/, 'chat input marks dirty and writes the draft atomically');
  assert.match(chat, /if \(draftDirty\.current\) return;\s*setText\(\(current\) => \(current === definitions \? current : definitions\)\);/, 'hydration fills an untouched composer only');

  const pickerStore = read('store/mediaPickerStore.ts');
  assert.match(pickerStore, /export const MEDIA_PICKER_KEY = 'esogram\.media-picker\.v1';/);
  assert.match(pickerStore, /export function pickerSnapshot\(state: MediaPickerState\)/);
  assert.match(pickerStore, /AsyncStorage\.setItem\(MEDIA_PICKER_KEY, JSON\.stringify\(snapshot\)\)/, 'selection, album, order and edits persist');
  assert.match(pickerStore, /if \(configuredKind && configuredKind !== savedKind\) return;/, 'another picker mode never inherits a stale selection');

  const crop = read('src/screens/PostCrop.tsx');
  assert.match(crop, /saveResumeSection\('crop', \{[\s\S]*?shape,[\s\S]*?zoom: transform\.scale,[\s\S]*?offsetX: transform\.x,/, 'crop shape and pan/zoom persist');
  assert.match(crop, /const saved = getResumeSection\('crop'\);[\s\S]*?saved\.uri !== selectedPhoto\.uri/, 'crop restores only for the same photo');
  const cropSheet = read('components/CropEditor.tsx');
  assert.match(cropSheet, /saveResumeSection\('crop', \{ uri: asset\.uri, shape: chosen \}\)/, 'picker crop ratio persists');
  assert.match(cropSheet, /hydrateResumeState\(\)\.then/, 'picker crop reloads after process death');
  const cropRoute = read('app/create-flow/crop.tsx');
  assert.match(cropRoute, /getResumeSection\('postDraft'\) as \{ selectedPhoto\?: CropPhoto \}/, 'crop route reloads its photo handoff');
  const postFlow = read('src/navigation/PostFlow.tsx');
  assert.match(postFlow, /function persistPostDraft\(\): void \{[\s\S]*?saveResumeSection\('postDraft'/, 'post draft is saved as small JSON');
  assert.match(postFlow, /export async function hydratePostDraft\(\): Promise<void>/, 'post draft reloads after process death');

  const audioPreview = read('components/audio/AudioPreviewPlayer.tsx');
  assert.match(audioPreview, /if \(state === 'background' \|\| state === 'inactive'\) \{[\s\S]*?player\.pause\(\); player\.replace\(null\);/, 'floating music player releases in background');
  assert.match(audioPreview, /if \(!track\?\.url \|\| !appActive\) return;/, 'preview reloads lazily on return');

  const api = read('lib/api.ts');
  assert.match(api, /if \(response\.status === 401 && !forceTokenRefresh && path !== '\/api\/auth\/sessions'\) \{[\s\S]*?return await apiRequest<T>\(path, init, timeoutMs, true, requireAuth\);/, 'expired session refreshes silently and replays once');
});

test('resume crash reporting records screen, app version and Android without private content', () => {
  const diagnostics = read('lib/diagnostics.ts');
  assert.match(diagnostics, /journalFile: 'esogram-diagnostics-journal\.json'/);
  assert.match(diagnostics, /export function installGlobalErrorHandler\(\)/);
  assert.match(diagnostics, /export function trackResumeStarted\(awayMs: number, bucket: string\)/);
  assert.match(diagnostics, /export function trackResumeFrame\(awayMs: number, bucket: string\)/);
  assert.match(diagnostics, /lastSession\?\.action === 'resume_started'/, 'previous session crash during resume is detected next open');
  assert.match(diagnostics, /resume_process_lost: app ended during return from background/, 'report names the resume crash');
  assert.match(diagnostics, /report\.appVersion = typeof data\.appVersion === 'string'/, 'crash report keeps app version');
  assert.match(diagnostics, /report\.androidVersion = typeof data\.androidVersion === 'string'/, 'crash report keeps Android version');
  assert.match(diagnostics, /if \(typeof data\.screen === 'string' && data\.screen\) report\.screen = data\.screen;/, 'crash report keeps the last screen');
  assert.match(diagnostics, /track\(isFatal \? 'fatal_js_error' : 'js_error', \{ appState: state, appVersion: deviceFacts\(\)\.appVersion \}\);/, 'global handler records fatal state safely');
  assert.ok(!diagnostics.includes('message text'), 'diagnostics never store message bodies');
});
