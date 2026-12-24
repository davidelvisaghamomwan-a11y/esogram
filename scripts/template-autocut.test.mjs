import assert from 'node:assert/strict';
import { test } from 'node:test';
import { autoCutPunchStrength, buildAutoCutPlan, buildTemplateAutoCutPlan } from '../lib/media/autoCut.ts';

test('template cuts stay within the selected source range and retain playback speed', () => {
  for (const [start, end, rate] of [[4000, 11000, 0.5], [300, 800, 1], [2000, 62000, 1.5]]) {
    const plan = buildTemplateAutoCutPlan(start, end, rate);
    assert.ok(plan);
    assert.equal(plan.maxDurationMs, end - start);
    assert.equal(plan.segments[0].startMs, start);
    assert.equal(plan.segments.at(-1).endMs, end);
    for (const [index, segment] of plan.segments.entries()) {
      assert.equal(segment.playbackRate, rate);
      assert.ok(segment.endMs > segment.startMs);
      if (index) assert.equal(segment.startMs, plan.segments[index - 1].endMs);
    }
  }
  assert.equal(buildTemplateAutoCutPlan(1000, 1000, 1), null);
  assert.equal(buildTemplateAutoCutPlan(NaN, 1000, 1), null);
});

test('existing manual AutoCut keeps its original budget and rate', () => {
  const plan = buildAutoCutPlan('fast_punch', 60000);
  assert.equal(plan.maxDurationMs, 30000);
  assert.equal(plan.segments[0].startMs, 0);
  assert.equal(plan.segments[0].playbackRate, 1.15);
});

test('punch zoom preview follows cut boundaries at the template playback speed', () => {
  const plan = buildTemplateAutoCutPlan(4000, 11000, 0.5);
  assert.equal(autoCutPunchStrength(plan, 4000, 5000), 1);
  assert.equal(autoCutPunchStrength(plan, 4000, 4920), 0.5);
  assert.equal(autoCutPunchStrength(plan, 4000, 4800), 0);
  assert.equal(autoCutPunchStrength(null, 4000, 5000), 0);
});
