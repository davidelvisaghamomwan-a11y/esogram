import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildMagicPlan, magicFrame, MAGIC_STYLES } from '../src/screens/TikTokStyleEditor/magicStyles.ts';

test('Magic uses one look and removes its entire package at None or zero intensity', () => {
  for (const style of MAGIC_STYLES.slice(1)) {
    assert.ok(buildMagicPlan({ style, intensity: 72 }, 6).active);
    const off = buildMagicPlan({ style, intensity: 0 }, 6);
    assert.equal(off.active, false);
    assert.deepEqual(magicFrame(off, 1, 6), { scale: 1, flash: 0, fade: 0 });
    assert.deepEqual(off.cues, []);
  }
  assert.equal(buildMagicPlan({ style: 'None', intensity: 100 }, 6).active, false);
});

test('rendered zoom and sound use the same beat windows and intensity', () => {
  const look = buildMagicPlan({ style: 'Viral', intensity: 50 }, 5);
  assert.deepEqual(look.zoomCentersMs, [1000, 2000, 3000, 4000]);
  assert.deepEqual(look.cues.map((cue) => cue.startMs), look.zoomCentersMs);
  assert.equal(magicFrame(look, 1, 5).scale, 1.1);
  assert.equal(magicFrame(look, 1.2, 5).flash, 0);
  assert.deepEqual(buildMagicPlan({ style: 'Beat Zoom', intensity: 100 }, 5, [], [0.4, 1.3]).zoomCentersMs, [400, 1300]);
});

test('Glitch schedules at boundaries and Cinematic ramps without changing timestamps', () => {
  const glitch = buildMagicPlan({ style: 'Glitch', intensity: 100 }, 5, [0, 2, 5]);
  assert.deepEqual(glitch.cues.map((cue) => cue.startMs), [2000]);
  assert.ok(magicFrame(glitch, 2, 5).flash > 0);
  const cinematic = buildMagicPlan({ style: 'Cinematic', intensity: 100 }, 5);
  assert.ok(magicFrame(cinematic, 4, 5).scale > magicFrame(cinematic, 2, 5).scale);
  assert.equal(magicFrame(cinematic, 0, 5).fade, 1);
});
