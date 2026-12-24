import assert from 'node:assert/strict';
import test from 'node:test';
import { recordEdit, stepEdit } from '../src/screens/TikTokStyleEditor/useEditHistory.ts';

test('keeps 50 undo steps and allows repeated undo and redo', () => {
  let history = { entries: [], index: -1 };
  for (let i = 0; i <= 60; i += 1) history = recordEdit(history, { clips: [{ duration: i }] });
  assert.equal(history.entries.length, 51);
  for (let i = 59; i >= 10; i -= 1) {
    history = stepEdit(history, -1);
    assert.equal(history.entries[history.index].clips[0].duration, i);
  }
  assert.equal(stepEdit(history, -1), history);
  for (let i = 11; i <= 60; i += 1) {
    history = stepEdit(history, 1);
    assert.equal(history.entries[history.index].clips[0].duration, i);
  }
  assert.equal(stepEdit(history, 1), history);
});

test('a semantic no-op preserves redo, and a new edit clears it', () => {
  const initial = { texts: [], music: null };
  let history = recordEdit({ entries: [], index: -1 }, initial);
  history = recordEdit(history, { texts: [{ text: 'First' }], music: null });
  history = stepEdit(history, -1);
  assert.equal(recordEdit(history, { texts: [], music: null }), history);
  history = recordEdit(history, { texts: [], music: { title: 'Another edit' } });
  assert.equal(stepEdit(history, 1), history);
  assert.deepEqual(stepEdit(history, -1).entries[0], initial);
});
