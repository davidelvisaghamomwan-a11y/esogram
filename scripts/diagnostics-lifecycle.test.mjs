/**
 * Automated lifecycle + memory-pressure simulation for the diagnostics logger.
 *
 * Runs 20 background/foreground cycles for feed, editor and camera contexts and
 * checks the 5-second watchdog. This is a Node simulation of the timing rules
 * and static checks of the lifecycle hooks; it is not an on-device test.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const read = (path) => fs.readFileSync(path, 'utf8');
const transpile = (source) => ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;

function loadHelper(path) {
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', transpile(read(path)))(mod, mod.exports, () => { throw new Error('unexpected import'); });
  return mod.exports;
}

const { evaluateHeartbeat, appendBreadcrumb } = loadHelper('lib/diagnosticsPure.ts');
const THRESHOLD = 5000;

test('20 background/foreground cycles: no false freeze on normal resume', () => {
  let now = 1_000_000;
  let lastBeat = now;
  let freezeCount = 0;
  const screens = ['feed', 'editor', 'camera'];
  const crumbs = [];
  for (let cycle = 0; cycle < 20; cycle += 1) {
    const screen = screens[cycle % screens.length];
    // Background: 5 to 90 seconds away. Watchdog ticks while inactive reset the clock.
    const away = 5000 + (cycle * 4500);
    now += away;
    let verdict = evaluateHeartbeat({ now, active: false, lastBeat, resumeAt: 0, thresholdMs: THRESHOLD });
    assert.equal(verdict.freeze, null);
    lastBeat = verdict.lastBeat;
    // Foreground: first heartbeat arrives 350 ms after resume (normal).
    now += 50;
    let resumeAt = now;
    crumbs.push(appendBreadcrumb(crumbs, { action: 'app_foreground', screen }, 50));
    now += 300;
    verdict = evaluateHeartbeat({ now, active: true, lastBeat, resumeAt, thresholdMs: THRESHOLD });
    lastBeat = verdict.lastBeat;
    resumeAt = verdict.resumeAt;
    if (verdict.freeze) freezeCount += 1;
    assert.equal(verdict.freeze, null, `cycle ${cycle} on ${screen} must not report a freeze`);
    assert.equal(resumeAt, 0);
    // Normal 1 s ticks for 5 seconds.
    for (let i = 0; i < 5; i += 1) {
      now += 1000;
      verdict = evaluateHeartbeat({ now, active: true, lastBeat, resumeAt, thresholdMs: THRESHOLD });
      lastBeat = verdict.lastBeat;
      resumeAt = verdict.resumeAt;
      if (verdict.freeze) freezeCount += 1;
    }
  }
  assert.equal(freezeCount, 0);
  assert.equal(crumbs.length, 20);
});

test('a blocked return from background is detected once with its duration', () => {
  let now = 2_000_000;
  let lastBeat = now - 1000;
  // Background for 40 seconds, then foreground with the JS thread blocked 6.4 s.
  now += 40000;
  let verdict = evaluateHeartbeat({ now, active: false, lastBeat, resumeAt: 0, thresholdMs: THRESHOLD });
  lastBeat = verdict.lastBeat;
  now += 50;
  const resumeAt = now;
  now += 6400;
  verdict = evaluateHeartbeat({ now, active: true, lastBeat, resumeAt, thresholdMs: THRESHOLD });
  assert.ok(verdict.freeze);
  assert.equal(verdict.freeze.source, 'return_from_background');
  assert.ok(verdict.freeze.durationMs > THRESHOLD);
  assert.equal(verdict.resumeAt, 0);
  // Next tick is healthy: no duplicate report.
  now += 1000;
  verdict = evaluateHeartbeat({ now, active: true, lastBeat: verdict.lastBeat, resumeAt: verdict.resumeAt, thresholdMs: THRESHOLD });
  assert.equal(verdict.freeze, null);
});

test('an in-use heartbeat gap over 5 s is detected', () => {
  const now = 3_000_000;
  const verdict = evaluateHeartbeat({ now, active: true, lastBeat: now - 5100, resumeAt: 0, thresholdMs: THRESHOLD });
  assert.ok(verdict.freeze);
  assert.equal(verdict.freeze.source, 'heartbeat_gap');
  assert.equal(verdict.freeze.durationMs, 5100);
});

test('breadcrumb ring keeps the last 50 actions', () => {
  let ring = [];
  for (let i = 0; i < 120; i += 1) ring = appendBreadcrumb(ring, { index: i, at: new Date(1700000000000 + i * 1000).toISOString() }, 50);
  assert.equal(ring.length, 50);
  assert.equal(ring[0].index, 70);
  assert.equal(ring[49].index, 119);
});

test('memory pressure: heap reading is clamped to a readable breadcrumb string', () => {
  // Emulate performance.memory under pressure and apply the same formatter rule.
  const format = (used, limit) => `${Math.round(used / 1048576)}MB / ${Math.round(limit / 1048576)}MB`;
  const low = format(80 * 1048576, 512 * 1048576);
  const high = format(470 * 1048576, 512 * 1048576);
  assert.equal(low, '80MB / 512MB');
  assert.equal(high, '470MB / 512MB');
  // Simulated pressure run: the ring stays bounded whatever memory does.
  let ring = [];
  for (let i = 0; i < 200; i += 1) ring = appendBreadcrumb(ring, { action: 'memory_level', memory: i > 150 ? high : low }, 50);
  assert.equal(ring.length, 50);
  assert.equal(ring.at(-1).memory, high);
});

test('lifecycle hooks: background pauses media/camera and resume is deferred', () => {
  const editor = read('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx');
  assert.match(editor, /AppState\.addEventListener\('change'/);
  assert.match(editor, /void videoRef\.current\?\.pauseAsync\(\)/);
  assert.match(editor, /wasPlayingBeforeBackground\.current = playingRef\.current/);
  assert.match(editor, /setTimeout\(\(\) => \{\s*resumeTimer = null;[\s\S]*?playAsync/);
  assert.match(editor, /track\('editor_opened'\)/);
  assert.match(editor, /track\('save_tapped'/);

  const camera = read('src/screens/CameraScreen.tsx');
  assert.match(camera, /active=\{appActive\}/);
  assert.match(camera, /cameraRef\.current\?\.stopRecording\(\)/);
  assert.match(camera, /setAppActive\(false\)/);
  assert.match(camera, /setTimeout\(\(\) => \{[\s\S]*?setAppActive\(true\);\s*\}, 200\)/);

  const postPicker = read('src/screens/PostPicker.tsx');
  assert.match(postPicker, /away < 30000/);
  assert.ok(!/if \(state === 'active'\) setReloadKey\(\(key\) => key \+ 1\);/.test(postPicker),
    'PostPicker no longer reloads the whole gallery on every resume');

  const picker = read('components/media-picker/MediaPickerScreen.tsx');
  assert.match(picker, /away < 30000/);
  assert.ok(!/if \(state === 'active'\) refreshAccess\(\);/.test(picker),
    'MediaPicker no longer reloads the gallery on every resume');

  const home = read('app/(tabs)/home.jsx');
  assert.match(home, /refreshHomeOnResume\.current = \(\) => refreshHomeSections\(false\);/);
  assert.match(home, /if \(state === previous && now - lastSwitchAt < 400\) return;/);
});

test('diagnostics wiring: logger, backend route, help screen and banner exist', () => {
  const layout = read('app/_layout.tsx');
  assert.match(layout, /initDiagnostics\(\)/);
  assert.match(layout, /setDiagnosticScreen\(pathname\)/);
  assert.match(layout, /<DiagnosticsToast \/>/);
  const boundary = read('components/AppErrorBoundary.tsx');
  assert.match(boundary, /recordCrash\(error, 'error_boundary'\)/);
  const help = read('app/settings/help.tsx');
  assert.match(help, /Send diagnostics/);
  assert.match(help, /\/help\/diagnostics/);
  const worker = read('worker/src/index.js');
  assert.match(worker, /CREATE TABLE IF NOT EXISTS app_diagnostics/);
  assert.match(worker, /\['POST', \/\^\\\/api\\\/diagnostics\$\/, diagnosticsUpload\]/);
  const screen = read('app/help/diagnostics.tsx');
  assert.match(screen, /Send diagnostics/);
  assert.match(screen, /Copy log/);
  assert.match(screen, /Share log/);
  assert.match(screen, /Report ID/);
});
