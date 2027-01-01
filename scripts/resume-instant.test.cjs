const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const ts = require('typescript');

const read = (path) => fs.readFileSync(path, 'utf8');
const transpile = (source) => ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;

function loadHelper(path, extra = {}) {
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', transpile(read(path)))(
    mod, mod.exports, (name) => {
      if (name in extra) return extra[name];
      throw new Error(name);
    }
  );
  return mod.exports;
}

test('resume rules defer refresh and rate-limit background work', () => {
  const { RESUME_DEFER_MS, RESUME_MIN_REFRESH_GAP_MS, RESUME_PUSH_REREGISTER_MS, shouldRunResumeWork } =
    loadHelper('lib/resumeOptimizer.ts');
  assert.ok(RESUME_DEFER_MS >= 500, 'resume work waits for the first frame');
  assert.equal(shouldRunResumeWork(0, 1000, RESUME_MIN_REFRESH_GAP_MS), true);
  assert.equal(shouldRunResumeWork(1000, 1000 + RESUME_MIN_REFRESH_GAP_MS - 1, RESUME_MIN_REFRESH_GAP_MS), false);
  assert.equal(shouldRunResumeWork(1000, 1000 + RESUME_MIN_REFRESH_GAP_MS, RESUME_MIN_REFRESH_GAP_MS), true);
  assert.equal(shouldRunResumeWork(1000, 1000 + 60_000, RESUME_PUSH_REREGISTER_MS), false);
  assert.equal(shouldRunResumeWork(1000, 1000 + RESUME_PUSH_REREGISTER_MS, RESUME_PUSH_REREGISTER_MS), true);
});

test('root layout stops background sync on resume and never restarts the splash', () => {
  const layout = read('app/_layout.tsx');
  assert.ok(!layout.includes("if (state === 'background') {\n        void import('@/lib/backgroundContentSync').then(({ syncBackgroundContent }) => syncBackgroundContent())"),
    'going to background no longer starts a foreground JS sync');
  assert.match(layout, /inFlightResumeRef\.current = true;[\s\S]*?markResumeActive\(\);\s*cancelBackgroundSync\(\);/,
    'resume cancels running background sync before any refresh');
  assert.match(layout, /requestAnimationFrame\(\(\) => \{\s*frame = requestAnimationFrame\(\(\) => \{[\s\S]*?markResumeFrame\(\);/,
    'first painted frame is measured after resume');
  assert.match(layout, /if \(AppState\.currentState !== 'background'\) return;/,
    'only a true background reconnect can start media sync');
  assert.match(layout, /if \(AppState\.currentState !== 'background'\) return;[\s\S]*?\}, 400\);/,
    'background media sync waits and re-checks that the app is still in the background');
  assert.ok(!/AppState[\s\S]{0,300}setSplashVisible/.test(layout), 'resume never shows the splash again');
});

test('background media sync aborts on resume and cleans up downloads', () => {
  const sync = read('lib/backgroundContentSync.ts');
  assert.match(sync, /export function cancelBackgroundSync\(\)/);
  assert.match(sync, /const controller = new AbortController\(\);/);
  assert.match(sync, /const cancelled = \(\) => controller\.signal\.aborted;/);
  assert.match(sync, /download\(url, token, limit, isVideo, owner, controller\.signal\)/);
  assert.match(sync, /externalSignal\?\.addEventListener\('abort', abortFromCaller, \{ once: true \}\)/);
  assert.match(sync, /if \(controller\.signal\.aborted\) return null;/);
  assert.match(sync, /if \(cancelled\(\)\) return;/);
  assert.ok(sync.includes('} finally {\n    if (activeController === controller) activeController = null;'),
    'the sync controller is cleared after it stops');
  assert.ok(!sync.includes('clearMemoryCache'), 'resume never clears the image cache');
});

test('push refresh, DM sync and FCM registration wait after resume and coalesce', () => {
  const push = read('hooks/usePushLifecycle.ts');
  const state = push.slice(push.indexOf("const state = AppState.addEventListener('change'"), push.indexOf('return () => {\n      active = false;'));
  assert.ok(!/if \(next !== 'active'\) return;\s*refresh\(\);/m.test(state), 'resume no longer refreshes before the first frame');
  assert.match(state, /resumeTimer = setTimeout\(\(\) => \{/, 'resume work is deferred with a timer');
  assert.match(state, /\}, RESUME_DEFER_MS\);/);
  assert.match(state, /shouldRunResumeWork\(lastRefreshAt, now, RESUME_MIN_REFRESH_GAP_MS\)/);
  assert.match(state, /shouldRunResumeWork\(lastRegisterAt, now, RESUME_PUSH_REREGISTER_MS\)/);
  assert.match(state, /if \(next === 'background'\) \{\s*clearResumeTimer\(\);/);
  assert.match(push, /clearResumeTimer\(\);\s*registerOnEntry\.current = null;/, 'timer is cleared on unmount');
});

test('home keeps the loaded feed and scroll while a long pause refreshes silently', () => {
  const home = read('app/(tabs)/home.jsx');
  const refresh = home.slice(home.indexOf('const refreshHomeSections = useCallback'), home.indexOf('refreshHomeOnResume.current'));
  assert.match(refresh, /if \(forceLatest\) scrollHomeToTop\(\);/);
  assert.match(refresh, /void loadFirstPage\(forceLatest \? \{ forceLatest: true \} : undefined\);/);
  assert.ok(!/const refreshHomeSections = useCallback\(\(includeAi\) => \{\s*scrollHomeToTop\(\);/.test(home),
    'resume refresh does not jump to the top');
  const state = home.slice(home.indexOf('const subscription = AppState.addEventListener'), home.indexOf('// Android uses the scheduled refresh'));
  assert.match(state, /resumeRefreshTimer\.current = setTimeout\(\(\) => \{[\s\S]*?InteractionManager\.runAfterInteractions[\s\S]*?AppState\.currentState !== 'active'[\s\S]*?refreshHomeOnResume\.current\(controller\.signal\)/,
    'home refresh waits until the app is active and painted');
  assert.match(state, /\}, RESUME_DEFER_MS\);/);
  assert.ok(!/if \(homeFocused\.current && feedViewReadyRef\.current\) refreshHomeOnResume\.current\(controller\.signal\)/.test(home),
    'home does not refresh synchronously on the active event');
});

test('profile retries only failed queries after the screen paints', () => {
  const profile = read('components/profile/ProfileScreen.tsx');
  const effect = profile.slice(profile.indexOf("const subscription = AppState.addEventListener('change'"), profile.indexOf('useFocusEffect(', profile.indexOf("const subscription = AppState.addEventListener('change'")));
  assert.match(effect, /if \(state !== 'active'\) return;/);
  assert.match(effect, /timer = setTimeout\(\(\) => \{[\s\S]*?AppState\.currentState === 'active'[\s\S]*?retryFailedProfile\(\);[\s\S]*?\}, RESUME_DEFER_MS\);/);
  assert.ok(!/if \(state === 'active'\) retryFailedProfile\(\);/.test(profile));
});

test('video players resume the active card only and never re-create the player', () => {
  const feedVideo = read('components/posts/PostVideoPlayer.tsx');
  const appState = feedVideo.slice(feedVideo.indexOf('let resumeTimer: ReturnType'), feedVideo.indexOf('// Stop the outgoing media'));
  assert.match(appState, /let resumeTimer: ReturnType<typeof setTimeout> \| null = null;/, 'resume uses a deferral timer');
  assert.match(appState, /if \(resumeTimer\) \{ clearTimeout\(resumeTimer\); resumeTimer = null; \}\s*setAppActive\(false\);/, 'going to background cancels a pending resume');
  assert.match(appState, /if \(state === 'active'\) \{[\s\S]*?resumeTimer = setTimeout\(\(\) => \{[\s\S]*?setAppActive\(true\);[\s\S]*?\}, 250\);/, 'resume waits 250 ms for the first painted frame');
  assert.match(appState, /setAppActive\(true\);\s*if \(!active \|\| failed \|\| \(!autoplay && !startedByUser\)\) return;/, 'resume checks the card is still active before playing');
  assert.match(appState, /if \(!player\.playing\) player\.play\(\);/);
  assert.match(appState, /if \(resumeTimer\) clearTimeout\(resumeTimer\);\s*subscription\.remove\(\);/, 'unmount clears a pending resume timer');
  assert.ok(!appState.includes('replace'), 'resume does not reload the video source');
  const reel = read('components/reels/ReelVideo.tsx');
  assert.match(reel, /if \(!canPlay\(\)\) \{[\s\S]*?player\.pause\(\);[\s\S]*?player\.play\(\);/);
  assert.match(reel, /if \(canPlay\(\)\) audioPlayer\.play\(\);\s*else audioPlayer\.pause\(\);/);
  const delayedResume = /resumeTimer = setTimeout\(\(\) => \{[\s\S]*?AppState\.currentState === 'active'[\s\S]*?setAppActive\(true\);[\s\S]*?\}, RESUME_MEDIA_DELAY_MS\);/;
  assert.match(reel, delayedResume, 'reel video waits for the first painted frame before playing again');
  const reelFeed = read('components/reels/ReelFeed.tsx');
  assert.match(reelFeed, delayedResume, 'the reel player pool resumes after the first painted frame');
  assert.match(reelFeed, /resumeStagger\.current = true;/, 'background starts a staggered resume');
  assert.match(reelFeed, /const current = poolEntries\.filter\(\(entry\) => entry\.key === currentReel\?\.id\);/,
    'only the reel on screen returns before its neighbours');
  const storyMedia = read('components/story/StoryMedia.tsx');
  assert.match(storyMedia, delayedResume, 'story video waits for the first painted frame before reloading');
});

test('the DM socket closes in the background and reconnects after the first frame', () => {
  const realtime = read('lib/dm/realtime.ts');
  const listener = realtime.slice(realtime.indexOf("const appStateSubscription = AppState.addEventListener"), realtime.indexOf('return () => {\n    clearReconnectTimer()'));
  assert.match(listener, /if \(state === 'background' \|\| state === 'inactive'\) \{[\s\S]*?socket\.disconnect\(\);/);
  assert.match(listener, /if \(state !== 'active' \|\| !suspended \|\| socket\.connected\) return;/);
  assert.match(listener, /reconnectTimer = setTimeout\(\(\) => \{[\s\S]*?AppState\.currentState === 'active' && !socket\.connected\) socket\.connect\(\);[\s\S]*?\}, RESUME_DEFER_MS\);/);
  assert.match(realtime, /clearReconnectTimer\(\);\s*appStateSubscription\.remove\(\);/);
});

test('resume handler synchronous work is measured in milliseconds', () => {
  const snapshots = [];
  const originalInfo = console.info;
  console.info = (line) => snapshots.push(line);
  try {
    const timing = loadHelper('lib/resumeTiming.ts');
    const start = performance.now();
    timing.markResumeBackground();
    timing.markResumeActive();
    timing.markResumePhase('deferred-scheduled');
    timing.markResumeFrame();
    const synchronousMs = performance.now() - start;
    const snapshot = timing.getResumeSnapshot();
    assert.equal(typeof snapshot.backgroundMs, 'number');
    assert.equal(typeof snapshot.firstFrameMs, 'number');
    assert.equal(typeof snapshot.phases['deferred-scheduled'], 'number');
    assert.match(snapshots.at(-1), /^\[resume\] background=\d+ms activeToFirstFrame=\d+ms phases=/);
    assert.ok(synchronousMs < 50, `resume timing handler took ${synchronousMs.toFixed(2)} ms`);
    console.log(`Timing: resume timing handler synchronous work = ${synchronousMs.toFixed(3)} ms`);
  } finally {
    console.info = originalInfo;
  }
});
