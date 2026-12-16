import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const script = fileURLToPath(new URL('./patch-expo-video-media3.mjs', import.meta.url));
const oldJava = `  public Allocator getAllocator() {\n  public boolean shouldContinuePreloading(\n    Timeline timeline, MediaPeriodId mediaPeriodId, long bufferedDurationUs) {\n`;
const oldGradle = 'def androidxMedia3Version = "1.8.0"\n';

function fixture(t, java = oldJava, gradle = oldGradle) {
  const dir = mkdtempSync(join(tmpdir(), 'esogram-media3-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const javaFile = join(dir, 'node_modules/expo-video/android/src/main/java/expo/modules/video/player/DefaultLoadControl.java');
  const gradleFile = join(dir, 'node_modules/expo-video/android/build.gradle');
  mkdirSync(dirname(javaFile), { recursive: true });
  writeFileSync(javaFile, java);
  writeFileSync(gradleFile, gradle);
  return { dir, javaFile, gradleFile };
}

function run(dir) {
  return spawnSync(process.execPath, [script], { cwd: dir, encoding: 'utf8' });
}

test('patches both Java methods and the compile dependency, and is idempotent', (t) => {
  const { dir, javaFile, gradleFile } = fixture(t);
  assert.equal(run(dir).status, 0);
  const java = readFileSync(javaFile, 'utf8');
  const gradle = readFileSync(gradleFile, 'utf8');
  assert.match(java, /getAllocator\(PlayerId playerId\)/);
  assert.match(java, /PlayerId playerId, Timeline timeline, MediaPeriodId mediaPeriodId/);
  assert.match(gradle, /androidxMedia3Version = "1\.9\.0"/);
  assert.equal(run(dir).status, 0);
  assert.equal(readFileSync(javaFile, 'utf8'), java);
  assert.equal(readFileSync(gradleFile, 'utf8'), gradle);
});

test('rejects incomplete or unknown upstream source without writing either file', (t) => {
  for (const [java, gradle] of [[oldJava.replace('shouldContinuePreloading', 'changed'), oldGradle], [oldJava, 'def androidxMedia3Version = "2.0.0"\n']]) {
    const { dir, javaFile, gradleFile } = fixture(t, java, gradle);
    assert.equal(run(dir).status, 1);
    assert.equal(readFileSync(javaFile, 'utf8'), java);
    assert.equal(readFileSync(gradleFile, 'utf8'), gradle);
  }
});
