const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const ts = require('typescript');

const source = fs.readFileSync('lib/aiSchedule.ts', 'utf8');
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
const mod = { exports: {} };
new Function('module', 'exports', js)(mod, mod.exports);
const { localScheduleToIso, defaultLocalSchedule } = mod.exports;

test('valid device-local times become UTC and past or malformed times are rejected', () => {
  const prior = process.env.TZ;
  process.env.TZ = 'Africa/Lagos';
  try {
    assert.equal(localScheduleToIso('2026-12-20', '18:30', Date.parse('2026-12-19T00:00:00Z')), '2026-12-20T17:30:00.000Z');
    assert.equal(localScheduleToIso('2026-12-20', '18:30', Date.parse('2026-12-20T17:30:00Z')), null);
    for (const [date, clock] of [['2026-02-30', '18:30'], ['2026-13-01', '18:30'], ['2026-12-20', '24:00'], ['20/12/2026', '18:30'], ['2026-12-20', '6:30']]) {
      assert.equal(localScheduleToIso(date, clock, 0), null);
    }
    const initial = defaultLocalSchedule(Date.parse('2026-12-20T17:30:00Z'));
    assert.deepEqual(initial, { date: '2026-12-20', time: '19:30' });
  } finally { if (prior === undefined) delete process.env.TZ; else process.env.TZ = prior; }
});

test('rejects a nonexistent daylight-saving time', () => {
  const prior = process.env.TZ;
  process.env.TZ = 'America/New_York';
  try {
    assert.equal(localScheduleToIso('2027-03-14', '02:30', 0), null);
    assert.equal(localScheduleToIso('2027-03-14', '03:30', 0), '2027-03-14T07:30:00.000Z');
  } finally { if (prior === undefined) delete process.env.TZ; else process.env.TZ = prior; }
});
